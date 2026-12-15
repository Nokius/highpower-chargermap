/**
 * ChargeMap server: serves the static frontend and a /api/chargers endpoint.
 *
 * Data modes:
 *  - configured (CHARGECLOUD_TENANT + API keys set): fetches chargecloud
 *    Core API data for the configured countries, caches in memory + on
 *    disk (data/cache.json) with a 24 h TTL. All chargers are served;
 *    the kW threshold is a UI concern (slider, default 500) so the map
 *    stays explorable when a tenant has few/no high-power chargers.
 *  - otherwise: falls back to sample data (is_sample: true) so the UI
 *    works without credentials.
 *
 * Env:
 *   PORT                         default 8080
 *   CHARGECLOUD_BASE_URL         https://demo.chargecloud.de (default) | https://api.chargecloud.dev
 *   CHARGECLOUD_TENANT           your tenant id
 *   CHARGECLOUD_API_KEY_PUBLIC   public key (OAuth username)
 *   CHARGECLOUD_API_KEY_PRIVATE  private key (OAuth password)
 *   CHARGECLOUD_CONTEXT          apikey (default) | user
 *   COUNTRIES                    default DE,AT,CH
 *   CACHE_TTL_MS                 default 24 h
 */
import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { makeClientFromEnv, isConfigured, buildChargers } from "./sync.js";

const PORT = Number(process.env.PORT || 8080);
const COUNTRIES = (process.env.COUNTRIES || "DE,AT,CH").split(",").map((s) => s.trim()).filter(Boolean);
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

// Sample data for unconfigured/demo mode (keeps the UI alive without
// credentials; varied powers so the slider + CPO filter are testable).
const SAMPLE_CHARGERS = [
  {
    id: "sample-1",
    name: "Sample HPC — Autobahn Rasthof",
    cpo: "Sample CPO A",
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
    source: "sample",
  },
  {
    id: "sample-2",
    name: "Sample 350 — Shopping Center",
    cpo: "Sample CPO B",
    address: "Messeplatz",
    postal_code: "10557",
    city: "Berlin",
    country: "DE",
    lat: 52.5139,
    lon: 13.4144,
    max_kw: 350,
    status: "charging",
    connectors: ["ccs2"],
    is_sample: true,
    source: "sample",
  },
  {
    id: "sample-3",
    name: "Sample 150 — City Garage",
    cpo: "Sample CPO A",
    address: "Ringstrasse",
    postal_code: "1010",
    city: "Wien",
    country: "AT",
    lat: 48.2082,
    lon: 16.3738,
    max_kw: 150,
    status: "faulted",
    connectors: ["ccs2", "chademo"],
    is_sample: true,
    source: "sample",
  },
];

const cache = {
  fetchedAt: 0,
  data: null,
  error: null,
};

async function loadCacheFile() {
  try {
    const raw = await readFile(CACHE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed.data)) {
      cache.fetchedAt = parsed.fetchedAt || 0;
      cache.data = parsed.data;
      cache.error = null;
    }
  } catch {
    /* no cache yet */
  }
}

async function saveCacheFile() {
  if (!cache.data) return;
  await mkdir(DATA_DIR, { recursive: true });
  await writeFile(CACHE_FILE, JSON.stringify({ fetchedAt: cache.fetchedAt, data: cache.data }));
}

async function fetchAll(client) {
  const [locations, chargepoints, plugs] = await Promise.all([
    client.listAll("/api/v1/assets/locations"),
    client.listAll("/api/v1/assets/chargepoints"),
    client.listAll("/api/v1/assets/plugs"),
  ]);
  return { locations, chargepoints, plugs };
}

async function refresh(force = false) {
  if (!isConfigured()) {
    return { chargers: SAMPLE_CHARGERS, mode: "sample" };
  }
  if (!force && cache.data && Date.now() - cache.fetchedAt < CACHE_TTL_MS) {
    return { chargers: cache.data, mode: "cache" };
  }
  const client = makeClientFromEnv();
  try {
    const raw = await fetchAll(client);
    const chargers = buildChargers(raw, { countries: COUNTRIES });
    cache.fetchedAt = Date.now();
    cache.data = chargers;
    cache.error = null;
    await saveCacheFile().catch(() => {});
    console.log(`synced ${chargers.length} high-power chargers (${raw.chargepoints.length} chargepoints)`);
    return { chargers, mode: "live" };
  } catch (err) {
    console.error("chargecloud sync failed:", err.message);
    cache.error = err.message;
    if (cache.data) return { chargers: cache.data, mode: "stale-cache" };
    return { chargers: SAMPLE_CHARGERS, mode: "sample", error: err.message };
  }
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
      const result = await refresh(force);
      return json(res, 200, result.chargers);
    }
    if (url.pathname === "/api/status") {
      const result = cache.data
        ? { mode: "cache", fetchedAt: new Date(cache.fetchedAt).toISOString(), count: cache.data.length, error: cache.error }
        : { mode: "sample", configured: isConfigured() };
      return json(res, 200, result);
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
server.listen(PORT, () =>
  console.log(
    `ChargeMap listening on :${PORT} (${isConfigured() ? "chargecloud " + (process.env.CHARGECLOUD_BASE_URL || "demo") : "sample data — set CHARGECLOUD_* env vars to enable live data"})`,
  ),
);
