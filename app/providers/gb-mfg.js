/**
 * United Kingdom provider (secondary) — MFG EV Power's own open-data
 * publication of its charge points, OCPI 2.2, no token needed:
 *
 *   GET https://opendata.motorfuelgroup.net/locations
 *
 * It is a separate publisher from the Eco-Movement PCPR (which serves
 * operator fleets behind a per-CPO token, see gb-eco-movement.js) — MFG
 * publishes the same OCPI shape openly, so the two UK providers share the
 * location→charger mapping in ../ocpi-map.js (issue-067).
 *
 * Feed characteristics (verified 2026-12-23):
 *   - one call returns the FULL set (608 locations, all GBR, all "MFG EV
 *     Power"); `limit` is ignored and `offset` is rejected, so we make
 *     exactly one GET per refresh.
 *   - the endpoint rate-limits aggressively (429 "Try again in 30
 *     seconds", camelCase {statusCode,message}). One pull a day sits far
 *     below the limit; if we still get 429s we back off (≥30 s, escalating)
 *     and, if every attempt is limited, throw a RATE_LIMIT:-prefixed error
 *     so the merge layer backs this source off for 5 h instead of hammering
 *     it (issue-019's rate-limit backoff).
 *
 * Charger ids: `gb:mfg:<location.id>` (location ids are unique within the
 * feed, 3–625). After the dataset rule (DC ≥300 kW + plausibility) about
 * 127 chargers survive.
 *
 * Country: GB — a second provider for the country, alongside the
 * gb-eco-movement primary (see the ownership note in merge.js).
 */

import { fetchWithRetry } from "../httputil.js";
import { toCharger as mapOcpiLocation } from "../ocpi-map.js";

const BASE = process.env.GB_MFG_BASE_URL || "https://opendata.motorfuelgroup.net";
const FETCH_TIMEOUT_MS = 90_000;
// The feed says "try again in 30 seconds" on 429 — start there so the first
// retry has a real chance, then escalate.
const RATE_BACKOFF_BASE_MS = 30_000;

// Map one MFG location object to our charger schema. Exported so the mapping
// is pinned by a contract test (test/gb-mapping.test.mjs) without network.
export function toCharger(loc) {
  return mapOcpiLocation(loc, {
    country: "GB",
    iso3: "GBR",
    idPrefix: "gb:mfg:",
    provider: "gb-mfg",
    source: "MFG EV Power open data (opendata.motorfuelgroup.net)",
  });
}

/**
 * @returns {Promise<{chargers: Array, retained: Object, publishedAt?: string}>}
 */
export async function load() {
  // Local/test override: a file:// (or plain path) holds a raw location
  // array or the {data:[…]} envelope, so the pipeline can be exercised
  // without touching the live (rate-limited) endpoint.
  if (BASE.startsWith("file://") || !BASE.startsWith("http")) {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(new URL(BASE));
    const parsed = JSON.parse(raw.toString("utf8"));
    const locations = Array.isArray(parsed) ? parsed : parsed.data || [];
    if (!Array.isArray(locations)) throw new Error("unexpected MFG payload");
    const chargers = locations.map(toCharger).filter(Boolean);
    // The feed stamps each location with last_updated; the newest one is
    // the best "published at" we can report.
    const publishedAt = locations
      .map((l) => l?.last_updated)
      .filter(Boolean)
      .sort()
      .pop() || null;
    return { chargers, retained: {}, publishedAt };
  }

  // One GET returns the full set (limit/offset are not honoured by the
  // endpoint). On 429 the retry helper waits ≥30 s before trying again; if
  // we're still limited after all tries, surface a rate-limit error so the
  // merge layer backs off instead of retrying immediately.
  let res;
  try {
    res = await fetchWithRetry(
      `${BASE}/locations`,
      {
        headers: {
          accept: "application/json",
          "user-agent": "charge-map/0.1",
        },
        timeoutMs: FETCH_TIMEOUT_MS,
        tries: 3,
        baseMs: RATE_BACKOFF_BASE_MS,
        onRetry: (s, w) => console.log(`gb-mfg: ${s}, retrying in ${w} ms${String(s).includes("429") ? " (rate limit)" : ""}`),
      },
    );
  } catch (err) {
    if (String(err.message).includes("429")) {
      throw new Error(`RATE_LIMIT: MFG feed still rate-limited after 3 tries (${err.message})`);
    }
    // node's fetch hides TLS problems behind a generic "fetch failed"; the
    // real code (e.g. CERT_HAS_EXPIRED) rides on err.cause. An upstream cert
    // lapse must be recognisable in the log and the sources page in one
    // glance — it recovers the moment the feed renews, and it is NOT a rate
    // limit, so retrying and labelling it as one is actively misleading.
    const cause = err?.cause?.code || err?.cause?.message || "";
    if (/CERT|SSL|TLS/i.test(String(cause))) {
      throw new Error(`MFG upstream TLS problem (cert expired or invalid — the feed is down until MFG renews; no action needed on our side): ${cause}`);
    }
    throw err;
  }
  if (!res.ok) throw new Error(`GET /locations -> ${res.status}`);
  const body = await res.json();
  // The feed answers 429s with a camelCase {statusCode, message} body even
  // when the fetch succeeded at the HTTP level (e.g. a slow edge) — treat a
  // missing/failed envelope the same as an error rather than mapping [].
  const data = Array.isArray(body?.data) ? body.data : null;
  if (!data || (body?.status_code != null && body.status_code !== 1000)) {
    throw new Error(`MFG feed error: ${body?.message || body?.status_message || "unexpected envelope"}`);
  }

  const chargers = data.map(toCharger).filter(Boolean);
  if (!chargers.length) throw new Error("MFG feed returned no usable locations");

  const publishedAt = data
    .map((l) => l?.last_updated)
    .filter(Boolean)
    .sort()
    .pop() || null;

  return { chargers, retained: {}, publishedAt };
}
