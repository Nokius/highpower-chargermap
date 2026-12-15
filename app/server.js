/**
 * ChargeMap server: serves the static frontend and /api/chargers + /api/status.
 *
 * Data: provider architecture (app/merge.js). Each country has exactly one
 * owner provider so no two providers duplicate a country. Active providers:
 *   - swiss-ocpi    CH  ich-tanke-strom.ch (BFE/swisstopo)
 *   - finland-afir  FI  Digitraffic AFIR national access point
 *   - ndw-ocpi      NL  opendata.ndw.nu (Rijkswaterstaat/NDW)
 *   - be-roadio     BE  transportdata.be (Belgian NAP)
 *   - ie-tii        IE  TII national OCPI service (data.gov.ie)
 *
 * The combined set is cached in memory + on disk (data/cache.json) with a
 * 24 h TTL. Without any live data (and no cache yet) it falls back to
 * sample markers so the UI is always usable.
 *
 * Env:
 *   PORT            default 8080
 *   CACHE_TTL_MS    default 24 h
 *   COUNTRIES       informational; per-provider ownership in merge.js is
 *                   authoritative
 *   NL_NDW_BASE_URL / BE_ROADIO_URLS / IE_TII_URL / FI_AFIR_BASE_URL /
 *   FR_IRVE_STATIC_URL / FR_IRVE_DYNAMIC_URL / PL_EIPA_BASE_URL /
 *   LT_VIALIETUVA_BASE_URL — override a provider's source URL (tests / mirrors)
 */
import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { mergeAll, providerNames } from "./merge.js";

const PORT = Number(process.env.PORT || 8080);
const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS || 24 * 3600 * 1000);

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(__dirname, "..", "public");
const DATA_DIR = join(__dirname, "..", "data");
const CACHE_FILE = join(DATA_DIR, "cache.json");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".map": "application/json",
};

// Fallback so the UI works before any provider has delivered data.
const SAMPLE_CHARGERS = [
  {
    id: "sample-1",
    name: "Sample HPC — Autobahn Rasthof",
    cpo: "Sample CPO",
    address: "A2, Rasthof",
    postal_code: "53474",
    city: "Bad Neuenahr",
    country: "DE",
    lat: 50.3815,
    lon: 7.5175,
    max_kw: 500,
    status: "available",
    connectors: ["ccs2"],
    is_sample: true,
    provider: "sample",
    source: "sample",
  },
];

const state = {
  fetchedAt: 0,
  chargers: null, // last good charger list
  retained: {}, // per-provider retained state (e.g. Swiss status map)
  error: null,
  stats: {},
};

async function loadCacheFile() {
  try {
    const raw = await readFile(CACHE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.chargers)) {
      state.fetchedAt = parsed.fetchedAt || 0;
      state.chargers = parsed.chargers;
      state.retained = parsed.retained || {};
    }
  } catch {
    /* no cache yet */
  }
}

async function saveCacheFile() {
  if (!state.chargers) return;
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(
    CACHE_FILE,
    JSON.stringify({ fetchedAt: state.fetchedAt, chargers: state.chargers, retained: state.retained }),
  );
}

let refreshing = false; // one sync at a time; requests never wait on it

/**
 * Request path — never blocks on a network fetch:
 *   - fresh cache  -> serve it ("cache")
 *   - stale cache  -> serve it while the background sync runs ("stale-cache")
 *   - nothing yet  -> serve sample markers; the background sync replaces it
 * The (at most) daily fetch is scheduled in the background whenever the
 * cache is not fresh; `?refresh=1` just forces that to happen now. A
 * single in-flight sync is guaranteed by the `refreshing` flag.
 */
function scheduleRefresh(force) {
  refreshing = true;
  console.log(`background sync started (${force ? "forced" : "scheduled"})`);
  (async () => {
    try {
      const result = await mergeAll({ retained: state.retained, prevChargers: state.chargers || [] });
      if (result.chargers.length) {
        state.chargers = result.chargers;
        state.retained = result.retained;
        state.fetchedAt = Date.now();
        state.error = null;
        state.stats = result.stats;
        // persist asynchronously — the cache write must never block requests
        saveCacheFile().catch((e) => console.error("cache write failed:", e.message));
        console.log(`synced ${result.chargers.length} chargers from ${providerNames().join(", ")} (${JSON.stringify(result.stats)})`);
      } else {
        state.error = "providers returned no chargers";
        if (!state.chargers) state.chargers = SAMPLE_CHARGERS;
      }
    } catch (err) {
      console.error("refresh failed:", err.message);
      state.error = err.message;
      if (!state.chargers) state.chargers = SAMPLE_CHARGERS;
    } finally {
      refreshing = false;
    }
  })();
}

function isFresh() {
  return Boolean(state.chargers) && Date.now() - state.fetchedAt < CACHE_TTL_MS;
}

function json(res, code, body) {
  res.writeHead(code, { "content-type": MIME[".json"] });
  res.end(JSON.stringify(body));
}

async function serveStatic(req, res) {
  const urlPath = new URL(req.url, "http://localhost").pathname;
  const rel = urlPath === "/" ? "index.html" : urlPath.slice(1);
  const file = normalize(join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end("Forbidden");
  }
  try {
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/api/chargers") {
      const force = url.searchParams.get("refresh") === "1";
      if (!isFresh() && !refreshing) scheduleRefresh(force);
      return json(res, 200, state.chargers || SAMPLE_CHARGERS);
    }
    if (url.pathname === "/api/status") {
      return json(res, 200, {
        mode: state.chargers ? (isFresh() ? "cache" : "stale-cache") : "sample",
        refreshing,
        fetchedAt: state.fetchedAt ? new Date(state.fetchedAt).toISOString() : null,
        count: state.chargers?.length ?? 0,
        stats: state.stats,
        error: state.error,
        providers: providerNames(),
      });
    }
    if (url.pathname.startsWith("/api/")) {
      return json(res, 404, { error: "unknown endpoint" });
    }
    await serveStatic(req, res);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) json(res, 500, { error: "internal error" });
  }
});

await loadCacheFile();
// Kick off the daily sync in the background at boot (and after a TTL lapse
// on first request). Requests are served from cache/sample immediately.
scheduleRefresh(false);
server.listen(PORT, () =>
  console.log(
    `ChargeMap listening on :${PORT} (providers: ${providerNames().join(", ")}; ${
      state.chargers ? `cache ${state.chargers.length} chargers from ${new Date(state.fetchedAt).toLocaleString()}` : "no cache yet"
    })`,
  ),
);
