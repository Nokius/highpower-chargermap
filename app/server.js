
/**
 * ChargeMap server: serves the static frontend and /api/chargers + /api/status.
 * import { once } from 'node:events';
 * import { AppError, ProviderError, RateLimitError } from './errors.js';
 *
 * Data: provider architecture (app/merge.js). Each country has exactly one
 * owner provider so no two providers duplicate a country. Active providers:
 *   - swiss-ocpi    CH  ich-tanke-strom.ch (BFE/swisstopo)
 *   - finland-afir  FI  Digitraffic AFIR national access point
 *   - ndw-ocpi      NL  opendata.ndw.nu (Rijkswaterstaat/NDW)
 *   - be-eco-nap    BE  Eco-Movement Belgian NAP (nap-be.eco-movement.com)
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
 *   AT_LADESTELLEN_API_KEY — credential for the Austrian register export;
 *     read from the environment (.env for local dev — git-ignored), never
 *     hardcoded (AGENTS.md secrets rule). Without it, AT serves its cache.
 */
import "./env.js"; // local .env (git-ignored) — must precede provider imports
import { execSync } from "node:child_process";
import http from "node:http";
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { mergeAll, providerNames } from "./merge.js";
import { makeHdvEntry, upsertHdvDayMap } from "./hdv-history.js";
import { TIERS, SOURCES } from "./source-meta.js";


// Global error handlers - MUST be registered before any async code
process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled Rejection at:', promise);
  console.error('   Reason:', reason);
  // Don't exit - this is likely an operational error
});

process.on('uncaughtException', (err) => {
  console.error('❌ Uncaught Exception:', err);
  console.error('   This is a programmer error - exiting...');
  process.exit(1);
});

// ===== VERSION INFO (ES Modules) =====
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pkg = require('../package.json');

let versionInfo = {
  version: pkg.version || 'unknown',
  commit: 'unknown',
  tag: 'unknown',
  buildDate: new Date().toISOString(),
  dirty: false
};

try {
  versionInfo.commit = execSync('git rev-parse --short HEAD').toString().trim();
  versionInfo.tag = execSync('git describe --tags --always').toString().trim();
  const dirtyOutput = execSync('git status --porcelain').toString().trim();
  versionInfo.dirty = dirtyOutput !== '';
} catch (e) {
  // Not a git repo (production Docker image)
  versionInfo.commit = 'docker-build';
  versionInfo.tag = pkg.version;
}
// =====================================


const PORT = Number(process.env.PORT || 8080);
// Whole-dataset staleness: once the merged set is older than this, a refresh
// is due regardless of per-source tiers. Per-source tiers (source-meta.js)
// can trigger a refresh earlier, on their own cadence: live feeds every 6 h,
// static registers once a day.
const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS || 24 * 3600 * 1000);

const __dirname = dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = join(__dirname, "..", "public");
const DATA_DIR = process.env.CHARGEMAP_DATA_DIR || join(__dirname, "..", "data");
// Overridable so tests can point the server at a scratch cache (hermetic CI)
// without touching a developer's real data/cache.json.
const CACHE_FILE = process.env.CHARGEMAP_CACHE_FILE || join(DATA_DIR, "cache.json");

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
  sourceInfo: {}, // per-source freshness: { name: { country, publisher, …, fetchedAt, publishedAt, error } }
  hdvHistory: {}, // F (issue-095): { CC: [{d, hdv, total}] } — one sample per UTC day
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
      state.sourceInfo = parsed.sourceInfo || {};
      state.hdvHistory =
        parsed.hdvHistory && typeof parsed.hdvHistory === "object" ? parsed.hdvHistory : {};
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
    JSON.stringify({
      fetchedAt: state.fetchedAt,
      chargers: state.chargers,
      retained: state.retained,
      sourceInfo: state.sourceInfo,
      hdvHistory: state.hdvHistory,
    }),
  );
}

let refreshing = false; // one sync at a time; requests never wait on it

/**
 * Request path — never blocks on a network fetch:
 *   - fresh cache  -> serve it ("cache")
 *   - stale cache  -> serve it while the background sync runs ("stale-cache")
 *   - nothing yet  -> serve sample markers; the background sync replaces it
 * The fetch is scheduled in the background whenever the cache is not fresh;
 * per-source tier cadence (live 6 h / daily 24 h) drives when. A single
 * in-flight sync is guaranteed by the `refreshing` flag.
 *
 * There is deliberately NO public "force refresh" query parameter: any
 * visitor could otherwise trigger a full re-fetch of all 16 upstream
 * registers on demand (issue-028 S1). To force a full sync, restart the
 * container — boot always kicks a sync and an empty in-memory state makes
 * every source due.
 */
function scheduleRefresh() {
  refreshing = true;
  console.log(`background sync started (tier-driven)`);
  (async () => {
    try {
      const result = await mergeAll({
        retained: state.retained,
        prevChargers: state.chargers || [],
        prevSourceInfo: state.sourceInfo,
        // Re-fetch only the sources whose tier says it is due (live feeds 6 h,
        // static registers 24 h) and reuse the rest — so the heavy daily feeds
        // are quiet while the live feeds turn over on their own shorter
        // schedule.
        maxAgeMs: null,
      });
      if (result.chargers.length) {
        state.chargers = result.chargers;
        state.retained = result.retained;
        state.fetchedAt = Date.now();
        state.error = null;
        state.stats = result.stats;
        if (result.sourceInfo) state.sourceInfo = result.sourceInfo;
        // F (issue-095): one HDV sample per UTC day per country, from the exact
        // merged set now served (same source of truth as the k8s worker; the
        // file-backed cache stores the series here). A failed refresh appends
        // nothing — the series shows an honest gap, never a fake zero.
        for (const cc of new Set(state.chargers.map((c) => c.country))) {
          state.hdvHistory = upsertHdvDayMap(
            state.hdvHistory, cc,
            makeHdvEntry(state.chargers.filter((c) => c.country === cc)),
          );
        }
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
  const now = Date.now();
  // A refresh is due when the merged set is older than the overall TTL, or
  // when ANY source is older than its own tier's interval (live feeds 6 h,
  // static registers 24 h). Live OCPI/AFIR sources thus refresh 4×/day while
  // the big static feeds pull once a day — the static ones simply ride along
  // on the same single merge pass, so no extra network load for them.
  for (const name of Object.keys(state.sourceInfo || {})) {
    const info = state.sourceInfo[name];
    // A source with no fetchedAt (it failed) keeps the cache stale so the
    // next request retries it — without this a transient failure would hide
    // the country for up to a full TTL.
    if (!info?.fetchedAt || info.error) return false;
    const tier = TIERS[SOURCES[name]?.tier] || TIERS.daily;
    if (now - new Date(info.fetchedAt).getTime() > tier.intervalMs) return false;
  }
  return Boolean(state.chargers) && now - state.fetchedAt < CACHE_TTL_MS;
}

// Responses above this are gzip-compressed when the client accepts it.
// The one big payload in the app is /api/chargers (~6.6 MB raw → ~1.1 MB
// gzipped, −83%); everything else (status, small errors) stays plain, since
// gzipping a 500-byte body is not worth the CPU and the Vary bookkeeping.
const GZIP_MIN_BYTES = 1400;

function json(res, code, body) {
  const text = JSON.stringify(body);
  const useGzip =
    res.getHeader('content-encoding') === undefined &&
    reqAcceptsGzip(res.req) &&
    Buffer.byteLength(text) >= GZIP_MIN_BYTES;
  const headers = { "content-type": MIME[".json"], "cache-control": "no-store", "vary": "Accept-Encoding", ...SECURITY_HEADERS };
  if (useGzip) {
    const gz = gzipSync(Buffer.from(text), { level: 6 });
    headers["content-encoding"] = "gzip";
    headers["content-length"] = gz.length;
    res.writeHead(code, headers);
    return res.end(gz);
  }
  res.writeHead(code, headers);
  res.end(text);
}

function reqAcceptsGzip(req) {
  const ae = req?.headers?.['accept-encoding'] || '';
  return ae.includes('gzip');
}

/**
 * Cache policy — important for deploy visibility:
 *  - index.html: no-cache, so a browser that cached an older version (e.g. with
 *    a broken integrity hash) revalidates and picks up the fix. Without this,
 *    browsers heuristic-cache the "unmodified" HTML forever and silently replay
 *    the stale copy — SRI failures produce no console error, so a broken map
 *    looks like a black page with no trace of the cause.
 *  - assets (js/css/img): short max-age + ETag. They are content-addressed in
 *    practice (small, few); one hour is enough for the no-humans-in-the-loop
 *    deploy flow, and ETag lets the revalidation be a cheap 304.
 */
// Security headers for every response (issue-029 / QA S2). The CSP is strict
// (no inline script/style; the page's third-party origins are the Leaflet
// CDN, the OSM tile servers and — for the sources page's "What's new"
// (issue-135) — api.github.com) and was made possible by moving all
// former inline <script> blocks into public/js/*.js. frame-ancestors 'none'
// blocks clickjacking; the rest are cheap hardening defaults. HSTS is NOT set
// here: it is ignored on plain-HTTP responses and belongs on the TLS edge
// (reverse proxy), so it is added in nginx.conf.
const SECURITY_HEADERS = {
  // Keep in sync with nginx.conf and charge-map-chart/templates/nginx-configmap.yaml
  // (the TLS edge) — the sources page's "What's new" fetches the release notes
  // from api.github.com (issue-135); dev serves the same policy so local
  // testing matches production.
  "content-security-policy": "default-src 'self'; script-src 'self' https://unpkg.com; style-src 'self' https://unpkg.com; img-src 'self' data: https://tile.openstreetmap.org https://a.tile.openstreetmap.org https://b.tile.openstreetmap.org https://c.tile.openstreetmap.org; connect-src 'self' https://api.github.com; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "geolocation=(), camera=(), microphone=()",
};

function cacheHeaders(file) {
  if (extname(file) === ".html") {
    return { "cache-control": "no-cache" };
  }
  return { "cache-control": "max-age=600" };
}

// Safely extract the request path from the raw request target. `new URL(t,
// base)` throws ERR_INVALID_URL on a protocol-relative target ("//…"), which
// the top-level catch would turn into a 500 (issue-031 S4). A path-form
// target starts with "/" (possibly followed by ?query / #hash) — return it.
// Anything else (absolute-URI form, origin-form, or a bare "…%2f…" probe)
// is not a file we serve → null, which the router maps to a 404. No
// percent-decoding: file names on disk are literal, and leaving "%2f" encoded
// is what keeps "..%2f.." traversal from resolving to a real ".." segment.
function requestPath(req) {
  const t = req.url || "";
  if (!t.startsWith("/")) return null;
  return t.split("?")[0].split("#")[0];
}

async function serveStatic(urlPath, res, req) {
  const rel = urlPath === "/" ? "index.html" : urlPath.slice(1);
  const file = normalize(join(PUBLIC_DIR, rel));
  // Traversal guard: reject any path that, after normalize(join(PUBLIC_DIR,
  // rel)), does not stay under PUBLIC_DIR. The trailing-separator guard also
  // stops sibling dirs with the same prefix (e.g. PUBLIC_DIR + "-evil") from
  // passing the startsWith check.
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + "/")) {
    res.writeHead(403, SECURITY_HEADERS);
    return res.end("Forbidden");
  }
  try {
    let data = await readFile(file);
    // The sitemap ships with a placeholder lastmod; every (re)deploy is a
    // real content change for the crawlers' purposes, so stamp the build
    // date in at serve time. (The nginx image does the same at build time.)
    if (file === join(PUBLIC_DIR, "sitemap.xml")) {
      const day = versionInfo.buildDate.slice(0, 10);
      data = data
        .toString("utf8")
        .replace(/<lastmod>[^<]*<\/lastmod>/g, `<lastmod>${day}</lastmod>`)
        .replace("<lastmod>__BUILD_DATE__</lastmod>", `<lastmod>${day}</lastmod>`);
    }
    const etag = '"' + createHash("sha1").update(data).digest("hex").slice(0, 27) + '"';
    // Content-Encoding is part of the ETag: a browser that cached the gzip
    // body revalidates with the same ETag only when it still sends
    // Accept-Encoding: gzip, so the 304 path stays correct for both forms.
    const useGzip = reqAcceptsGzip(req) && data.length >= GZIP_MIN_BYTES &&
      [".js", ".css", ".html", ".json", ".svg", ".xml"].includes(extname(file));
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, { "etag": etag, "vary": "Accept-Encoding" });
      return res.end();
    }
    const headers = {
      "content-type": MIME[extname(file)] || "application/octet-stream",
      "etag": etag,
      "x-content-type-options": "nosniff",
      "vary": "Accept-Encoding",
      ...SECURITY_HEADERS,
      ...cacheHeaders(file),
    };
    if (useGzip) {
      const gz = gzipSync(data, { level: 6 });
      headers["content-encoding"] = "gzip";
      headers["content-length"] = gz.length;
      res.writeHead(200, headers);
      return res.end(gz);
    }
    res.writeHead(200, headers);
    return res.end(data);
  } catch {
    res.writeHead(404, SECURITY_HEADERS);
    return res.end("Not found");
  }
}

// Per-IP token-bucket rate limiters for /api (issue-101 / API hardening).
// Mirrors the nginx zones (10 r/s general, 4 r/s for the Redis-reading
// /status). This layer covers the single-container form, where the node
// server is the edge itself; in the k8s form nginx applies the same limits
// upstream and this one is defense in depth. The tracked-IP store is capped
// (4000 entries, 60 s idle sweep) so an attacker fabricating source IPs
// cannot grow memory without bound.
function makeRateLimiter(ratePerSec, burst) {
  const now = () => Date.now();
  const map = new Map();
  let lastSweep = now();
  return {
    allow(ip) {
      const t = now();
      if (t - lastSweep > 60_000) {
        lastSweep = t;
        for (const [k, e] of map) {
          if (t - e.last > 60_000) map.delete(k);
        }
      }
      let e = map.get(ip);
      if (!e) {
        if (map.size >= 4000) {
          // Cap the store: drop one idle entry, admit the newcomer.
          for (const [k, x] of map) {
            if (t - x.last > 60_000) { map.delete(k); break; }
          }
          if (map.size >= 4000) return true; // never fail closed on memory
        }
        e = { tokens: burst, last: t };
        map.set(ip, e);
      }
      e.tokens = Math.min(burst, e.tokens + ((t - e.last) / 1000) * ratePerSec);
      e.last = t;
      if (e.tokens < 1) return false;
      e.tokens -= 1;
      return true;
    },
  };
}
const apiLimiter = makeRateLimiter(10, 20);
const statusLimiter = makeRateLimiter(4, 10);

const server = http.createServer(async (req, res) => {
  try {
    const urlPath = requestPath(req);
    // Malformed / non-path request targets (e.g. protocol-relative "//…") are
    // not things we serve — 404, not a 500 from a throwing URL parse.
    if (urlPath === null) {
      return json(res, 404, { error: "not found" });
    }
    if (urlPath.startsWith("/api/")) {
      // In-process rate limit for every /api path (issue-101 / API
      // hardening). /api/status gets the tighter zone because it reads
      // Redis on each hit; the chargers endpoint and anything else under
      // /api/ share the general zone. Mirrors the nginx api-req/api-status
      // zones; this layer protects the single-container form where node is
      // the edge itself. A real browser (one chargers + one status per page
      // load) can never approach these rates.
      const ip = req.socket?.remoteAddress || "unknown";
      const limiter = urlPath === "/api/status" ? statusLimiter : apiLimiter;
      if (!limiter.allow(ip)) {
        return json(res, 429, { error: "too many requests" });
      }
    }
    if (urlPath === "/api/chargers") {
      // Refresh only when the cache is stale (a source is past its tier
      // window or failed last time). No public force override (issue-028
      // S1): a full re-fetch of every upstream on demand is a DoS vector.
      if (!isFresh() && !refreshing) scheduleRefresh();
      return json(res, 200, state.chargers || SAMPLE_CHARGERS);
    }
    if (urlPath === "/api/status") {
      // Display fields (publisher / source / url / format) come from the
      // source registry — the single source of truth for human-facing names —
      // so the data-sources page always shows current registry data, not the
      // copy frozen into the cache at last sync. Freshness bits (fetchedAt,
      // publishedAt, counts, error, tier) stay from the per-source info. The
      // registry `format` backs the "Data Type" column on /sources.
      const sources = {};
      for (const [name, info] of Object.entries(state.sourceInfo || {})) {
        const reg = SOURCES[name] || {};
        sources[name] = {
          ...info,
          // country comes from the registry too: it drives the flag in the
          // freshness table, and a corrupted cache entry (a quoted "NO")
          // must not strip the flag while every other field is clean.
          // tier from the registry (source of truth) so a freshly changed
          // cadence (issue-149/#223) shows immediately — not on the next
          // sync; the stored info.tier is the fallback.
          tier: reg.tier ?? info.tier,
          country: reg.country ?? info.country,
          publisher: reg.publisher ?? info.publisher,
          source: reg.source ?? info.source,
          url: reg.url ?? info.url,
          format: reg.format ?? "",
          countryLabel: reg.countryLabel ?? "",
        };
      }
      return json(res, 200, {
        mode: state.chargers ? (isFresh() ? "cache" : "stale-cache") : "sample",
        refreshing,
        fetchedAt: state.fetchedAt ? new Date(state.fetchedAt).toISOString() : null,
        count: state.chargers?.length ?? 0,
        stats: state.stats,
        sources,
        tiers: Object.fromEntries(
          Object.entries(TIERS).map(([k, v]) => [k, { label: v.label, intervalMs: v.intervalMs }]),
        ),
        hdvHistory: state.hdvHistory, // { CC: [{d, hdv, total}] } — F, issue-095 (optional field: Go omits when empty)
        error: state.error,
        providers: providerNames(),
        version: versionInfo.version,
        commit: versionInfo.commit,
        tag: versionInfo.tag,
        buildDate: versionInfo.buildDate,
      });
    }
    if (urlPath.startsWith("/api/")) {
      return json(res, 404, { error: "unknown endpoint" });
    }
    if (urlPath === "/version.json") {
      // The footer's version source (issue-124). In the k8s shape the Go API
      // has no version fields, so the front-end image bakes this file at build
      // time; here the Node server generates it from the same versionInfo it
      // reports in /api/status, so the endpoint exists (with real data) in
      // both environments and the front end needs no shape branch for it.
      return json(res, 200, {
        version: versionInfo.version,
        commit: versionInfo.commit,
        buildDate: versionInfo.buildDate,
      });
    }
    await serveStatic(urlPath, res, req);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) json(res, 500, { error: "internal error" });
  }
});

await loadCacheFile();
// Kick off the tier-driven sync in the background at boot (and again on a
// later request once the cache goes stale). Requests are served from
// cache/sample immediately.
scheduleRefresh();
server.listen(PORT, () =>
  console.log(
    `ChargeMap listening on :${PORT} (providers: ${providerNames().join(", ")}; ${
      state.chargers ? `cache ${state.chargers.length} chargers from ${new Date(state.fetchedAt).toLocaleString()}` : "no cache yet"
    })`,
  ),
);

// Graceful shutdown implementation
let shuttingDown = false;

async function gracefulShutdown(signal) {
  if (shuttingDown) {
    console.log('⚠️  Shutdown already in progress, forcing exit...');
    process.exit(1);
  }
  
  shuttingDown = true;
  console.log(`\n🛑 Received ${signal}, shutting down gracefully...`);
  
  const shutdownStart = Date.now();
  
  // Stop accepting new connections
  server.close(async () => {
    console.log('✅ HTTP server closed');
    
    try {
      // Close Redis connection (if available)
      if (typeof redisClient !== 'undefined' && redisClient) {
        await redisClient.quit();
        console.log('✅ Redis connection closed');
      }
      
      const shutdownDuration = Date.now() - shutdownStart;
      console.log(`✅ Graceful shutdown complete (${shutdownDuration}ms)`);
      process.exit(0);
      
    } catch (err) {
      console.error('❌ Error during shutdown:', err);
      process.exit(1);
    }
  });
  
  // Force shutdown after 30 seconds
  setTimeout(() => {
    console.error('⚠️  Forced shutdown after 30s timeout');
    process.exit(1);
  }, 30000).unref();
}

// Register signal handlers
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

