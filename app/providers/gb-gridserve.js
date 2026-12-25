/**
 * United Kingdom provider — Gridserve's own OCPI open-data API (PCPR):
 *
 *   Base: https://api.gridserve.com/ocpi/v1/
 *   Auth: one custom header — `ec-subscription-key: <key>` (the Gridserve
 *        subscription key; AGENTS.md: environment only, never the repo).
 *   Endpoints (doc: "Gridserve PCPR Open Data — API Developer Documentation",
 *        Nov 2024 v1.0):
 *          GET /locations          -> { "locations": [ OCPI 2.2 Location ] }
 *          GET /locations/{id}     -> { "location":  OCPI 2.2 Location }
 *          GET /tariffs            -> { "tariffs": [ ... ] }  (not needed for the map)
 *
 * Gridserve is a single-CPO API (party_id "GRD"), so — like Fastned UK and
 * Osprey — it is its OWN source row, not a token-scoped fleet of a shared PCPR.
 * The operator string ("Gridserve") first-words to the key `gridserve`, so the
 * CPO needs no alias and no logo-matching special case beyond the manifest.
 *
 * The OCPI 2.2 location → charger mapping is shared with the other GB feeds via
 * ../ocpi-map.js so the four UK OCPI sources cannot drift. Gridserve's envelope
 * is `{ locations: [...] }` (not the standard `{ data: [...] }`); `load()` reads
 * either so a later version bump of the envelope doesn't silently zero the feed.
 *
 * Charger ids: `gb:gridserve:<location.id>` — the country prefix keeps them
 * distinct from the other GB feeds' ids.
 *
 * Credentials (AGENTS.md: environment only, NEVER the repo):
 *   GB_GRIDSERVE_API_KEY — the subscription key for the `ec-subscription-key`
 *                           header. Unset/blank -> the provider throws its
 *                           actionable message and the other UK sources run;
 *                           the last good Gridserve data is re-served. A 401/403
 *                           on a set key surfaces on the /sources page.
 *
 * Verified tokenless 2026-12-25: `GET /locations` without the header answers
 * 401 {"message":"Access denied due to missing subscription key…"} — the
 * endpoint exists and wants exactly this header.
 */

import { fetchWithRetry } from "../httputil.js";
import { toCharger as mapOcpiLocation } from "../ocpi-map.js";

const BASE =
  process.env.GB_GRIDSERVE_BASE_URL || "https://api.gridserve.com/ocpi/v1";
const FETCH_TIMEOUT_MS = 90_000;

// Read the subscription key from the environment (trimmed; blank when unset).
export function readKey() {
  return (process.env.GB_GRIDSERVE_API_KEY || "").trim();
}

// Map one Gridserve location to our charger schema. Exported so the mapping is
// pinned by a contract test (test/gb-mapping.test.mjs) without the key.
export function toCharger(loc) {
  return mapOcpiLocation(loc, {
    country: "GB",
    iso3: "GBR",
    idPrefix: "gb:gridserve:",
    provider: "gb-gridserve",
    source: "Gridserve (api.gridserve.com, OCPI 2.2)",
  });
}

/**
 * @returns {Promise<{chargers: Array, retained: Object, publishedAt?: string}>}
 */
export async function load() {
  // Local/test override: a file:// (or plain path) holds the raw payload so the
  // pipeline can be exercised without the (key-gated) live endpoint.
  if (BASE.startsWith("file://") || !BASE.startsWith("http")) {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(new URL(BASE));
    const parsed = JSON.parse(raw.toString("utf8"));
    const locations = extractLocations(parsed);
    if (!Array.isArray(locations)) throw new Error("unexpected Gridserve payload");
    const chargers = locations.map(toCharger).filter(Boolean);
    const publishedAt =
      locations.map((l) => l?.last_updated).filter(Boolean).sort().pop() || null;
    return { chargers, retained: {}, publishedAt };
  }

  const key = readKey();
  if (!key) {
    throw new Error(
      "no Gridserve key is configured — set GB_GRIDSERVE_API_KEY " +
        "(the value for the `ec-subscription-key` header; see API_KEYS.md). " +
        "Until then this source contributes no markers; the other UK sources run normally.",
    );
  }

  const headers = {
    accept: "application/json",
    "user-agent": "charge-map/0.1",
    "ec-subscription-key": key,
  };

  const res = await fetchWithRetry(`${BASE}/locations`, {
    headers,
    timeoutMs: FETCH_TIMEOUT_MS,
  });
  if (res.status === 401 || res.status === 403) {
    throw new Error(`Gridserve rejected the key (HTTP ${res.status}) — check GB_GRIDSERVE_API_KEY`);
  }
  if (!res.ok) throw new Error(`GET /locations -> ${res.status}`);

  const locations = extractLocations(await res.json());
  if (!locations.length) throw new Error("Gridserve feed returned no usable locations");

  const publishedAt =
    locations.map((l) => l?.last_updated).filter(Boolean).sort().pop() || null;

  return { chargers: locations.map(toCharger).filter(Boolean), retained: {}, publishedAt };
}

/**
 * Gridserve's documented envelope is `{ locations: [...] }`; the OCPI 2.2
 * convention is `{ data: [...] }`. Accept either (and a bare array) so the
 * feed keeps working if the envelope changes — but never treat a non-list as
 * locations, which would crash the map with a TypeError.
 */
function extractLocations(body) {
  if (Array.isArray(body)) return body;
  if (Array.isArray(body?.locations)) return body.locations;
  if (Array.isArray(body?.data)) return body.data;
  return null;
}
