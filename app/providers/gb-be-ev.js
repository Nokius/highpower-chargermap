/**
 * United Kingdom provider (fourth) — Be.EV's charge points, served through
 * Fuuse's open-data proxy: OCPI 2.2, no token needed:
 *
 *   GET https://api.fuuse.io/opendata/b1a1caa4-44f8-44b7-8147-17288e5164d4/location
 *
 * Distinct publisher from the other three UK providers (Eco-Movement PCPR,
 * MFG's own open data, Fastned's own API), so it gets its own provider but
 * shares the location→charger mapping in ../ocpi-map.js — the feed is the
 * same OCPI 2.2 envelope (status_code/data, operator{name}, string
 * coordinates, evses[] with connectors[] {standard, max_electric_power W}),
 * so all four UK feeds map through one mapper and can't drift (issue-070).
 *
 * Feed characteristics (verified 2026-12-23):
 *   - the endpoint is singular `/location` (not `/locations`); one call
 *     returns the FULL set (627 locations, all GBR, operator "Be.EV").
 *   - Be.EV is predominantly AC: only ~20 sites carry a DC ≥300 kW
 *     connector (all exactly 300 kW CCS2/CHAdeMO); the rest is 3-phase
 *     AC ≤22 kW and is dropped by the DC ≥300 kW data rule.
 *   - aggressive rate limiting (HTTP 429 / "error code: 1015" on a second
 *     quick call). One pull a day sits far below the limit; if we still
 *     get 429s we back off (≥30 s, escalating) and, if every attempt is
 *     limited, throw a RATE_LIMIT:-prefixed error so the merge layer backs
 *     this source off instead of hammering it.
 *
 * Charger ids: `gb:beev:<location.id>` (ids are unique within the feed —
 * numeric or UUID).
 *
 * Country: GB — a fourth provider for the country, alongside the
 * gb-eco-movement primary, gb-mfg and gb-fastned (see merge.js).
 */

import { fetchWithRetry } from "../httputil.js";
import { toCharger as mapOcpiLocation } from "../ocpi-map.js";

const BASE =
  process.env.GB_BEEV_BASE_URL ||
  "https://api.fuuse.io/opendata/b1a1caa4-44f8-44b7-8147-17288e5164d4";
const FETCH_TIMEOUT_MS = 90_000;
// The proxy rate-limits hard (1015) — start the first retry at 30 s so it
// has a real chance, then escalate.
const RATE_BACKOFF_BASE_MS = 30_000;

// Map one Be.EV location object to our charger schema. Exported so the
// mapping is pinned by a contract test without touching the live proxy.
export function toCharger(loc) {
  return mapOcpiLocation(loc, {
    country: "GB",
    iso3: "GBR",
    idPrefix: "gb:beev:",
    provider: "gb-be-ev",
    source: "Be.EV (be-ev.co.uk, via the Fuuse open-data proxy)",
  });
}

/**
 * @returns {Promise<{chargers: Array, retained: Object, publishedAt?: string}>}
 */
export async function load() {
  // Local/test override: a file:// (or plain path) holds a raw location
  // array or the {data:[…]} envelope, so the pipeline can be exercised
  // without touching the live (rate-limited) proxy.
  if (BASE.startsWith("file://") || !BASE.startsWith("http")) {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(new URL(BASE));
    const parsed = JSON.parse(raw.toString("utf8"));
    const locations = Array.isArray(parsed) ? parsed : parsed.data || [];
    if (!Array.isArray(locations)) throw new Error("unexpected Be.EV payload");
    const chargers = locations.map(toCharger).filter(Boolean);
    // The proxy stamps each location with last_updated; the newest one is
    // the best "published at" we can report.
    const publishedAt = locations
      .map((l) => l?.last_updated)
      .filter(Boolean)
      .sort()
      .pop() || null;
    return { chargers, retained: {}, publishedAt };
  }

  // One GET returns the full set. On 429/1015 the retry helper waits ≥30 s
  // before trying again; if we're still limited after all tries, surface a
  // rate-limit error so the merge layer backs off instead of retrying
  // immediately.
  let res;
  try {
    res = await fetchWithRetry(
      `${BASE}/location`,
      {
        headers: {
          accept: "application/json",
          "user-agent": "charge-map/0.1",
        },
        timeoutMs: FETCH_TIMEOUT_MS,
        tries: 3,
        baseMs: RATE_BACKOFF_BASE_MS,
        onRetry: (s, w) => console.log(`gb-be-ev: HTTP ${s}, retrying in ${w} ms (rate limit)`),
      },
    );
  } catch (err) {
    if (String(err.message).includes("429") || String(err.message).includes("1015")) {
      throw new Error(`RATE_LIMIT: Be.EV feed still rate-limited after 3 tries (${err.message})`);
    }
    throw err;
  }
  if (!res.ok) throw new Error(`GET /location -> ${res.status}`);
  const body = await res.json();
  // Treat a missing/failed envelope the same as an error rather than
  // mapping [] (the proxy answers rate limits with a tiny error body even
  // when the HTTP call itself "succeeds").
  const data = Array.isArray(body?.data) ? body.data : null;
  if (!data || (body?.status_code != null && body.status_code !== 1000)) {
    throw new Error(`Be.EV feed error: ${body?.message || body?.status_message || "unexpected envelope"}`);
  }

  const chargers = data.map(toCharger).filter(Boolean);
  if (!chargers.length) throw new Error("Be.EV feed returned no usable locations");

  const publishedAt = data
    .map((l) => l?.last_updated)
    .filter(Boolean)
    .sort()
    .pop() || null;

  return { chargers, retained: {}, publishedAt };
}
