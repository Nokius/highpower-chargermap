/**
 * United Kingdom provider — source: Eco-Movement Public Charge Point Register
 * (PCPR), the UK's national access point under the ZEV mandate.
 *
 *   Base: https://open-chargepoints.com/api/ocpi/cpo/2.2.1/
 *   Auth: Authorization: Token <…>   (per-user; issued via a handshake with
 *        Eco-Movement — the token printed in their docs is a placeholder).
 *   Endpoints used: GET /locations (bulk, limit/offset pagination).
 *
 * The PCPR is a UK-only OCPI 2.2 outbound feed: locations[] each carry
 * operator/suboperator, coordinates (string lat/lon), country (ISO3 "GBR"),
 * and evses[] with status + connectors[] (standard, max_electric_power W,
 * max_voltage, max_amperage). That maps 1:1 onto the NL NDW feed's shape, so
 * the mapping logic here mirrors app/providers/ndw-ocpi.js.
 *
 * Cadence: the docs recommend one full pull per day → daily tier.
 *
 * Secrets rule (AGENTS.md): the token is read ONLY from the environment
 * (GB_ECO_MOVEMENT_TOKEN, supplied via .env / compose / a k8s Secret) and
 * never hardcoded. Without it this provider logs a clear message and returns
 * an empty list, so the app keeps running on the other countries and GB
 * contributes 0 markers until the token is added — the same graceful pattern
 * as the Austria key.
 *
 * Country ownership: GB (see merge.js).
 */

import { fetchWithRetry } from "../httputil.js";

const BASE =
  process.env.GB_ECO_MOVEMENT_BASE_URL ||
  "https://open-chargepoints.com/api/ocpi/cpo/2.2.1";
// Page size the API allows on /locations.
const PAGE_SIZE = Number(process.env.GB_ECO_MOVEMENT_PAGE_SIZE || 1000);
const FETCH_TIMEOUT_MS = 120_000;
// Cap on total pages so a misbehaving feed can't loop forever.
const MAX_PAGES = 1000;

// Above this a value is a data error, not real power. Real-world maximums are
// < 1 MW even for heavy trucks.
const MAX_PLAUSIBLE_KW = 3000;

const OCPI_TO_STATUS = {
  AVAILABLE: "available",
  INOPERATIVE: "unavailable",
  RESERVED: "reserved",
  UNAVAILABLE: "unavailable",
  OUTOFORDER: "faulted",
  PLANNED: "unknown",
  REMOVED: "unavailable",
  BLOCKED: "charging",
  CHARGING: "charging",
  UNKNOWN: "unknown",
};

const PLUG_NAMES = {
  "IEC_62196_T2": "type2",
  "IEC_62196_T2_COMBO": "ccs2",
  "IEC_62196_T1": "type1",
  "IEC_62196_T1_COMBO": "ccs1",
  "CHADEMO": "chademo",
  "TESLA_S": "tesla_s",
  "TESLA_R": "tesla_r",
  "GB_T1": "gb_t1",
  "GB_T2": "gb_t2",
  "GB_T3": "gb_t3",
  "GB_T4": "gb_t4",
  "GB_T5": "gb_t5",
  "GB_T6": "gb_t6",
  "GB_T7": "gb_t7",
  "GB_T8": "gb_t8",
  "GB_T9": "gb_t9",
  "GB_T10": "gb_t10",
};

function statusFromOcpi(s) {
  return OCPI_TO_STATUS[s] || "unknown";
}

function bestStatusFor(statuses) {
  if (statuses.includes("available")) return "available";
  if (statuses.includes("charging")) return "charging";
  if (statuses.includes("faulted")) return "faulted";
  if (statuses.includes("unavailable")) return "unavailable";
  return statuses[0] || "unknown";
}

// A location's connector power in kW. Prefer max_electric_power (W); if the
// feed omits it, derive from max_voltage * max_amperage. Corrupt (> 3000 kW)
// values read as 0 = unknown.
function connectorKw(c) {
  let w = c.max_electric_power ?? c.maxElectricPower;
  if (w == null && c.max_voltage && c.max_amperage) {
    w = c.max_voltage * c.max_amperage;
  }
  let kw = (w || 0) / 1000;
  if (kw > MAX_PLAUSIBLE_KW) kw = 0;
  return kw;
}

// Charger id: `gb:eco:<location.id>`. The PCPR FAQ states `data.id` is unique
// per location, so the id alone disambiguates (unlike NDW's per-party ids).
function chargerId(loc) {
  return `gb:eco:${loc.id}`;
}

// Map one PCPR location object to our charger schema (one per location, the
// strongest connector's kW). Mirrors ndw-ocpi.js. Exported so the mapping is
// pinned by a contract test (test/gb-mapping.test.mjs) without a live token.
export function toCharger(loc) {
  const coords = loc?.coordinates;
  if (!coords) return null;
  const lat = Number(coords.latitude);
  const lon = Number(coords.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  // The PCPR is UK-only, but keep the guard so a stray non-GB record can't
  // leak into the GB-owned slice (the merge layer enforces ownership anyway).
  if (loc.country && loc.country !== "GBR") return null;

  const evses = loc.evses || [];
  if (!evses.length) return null;

  const connectors = new Set();
  let best = 0;
  const statuses = [];
  for (const ev of evses) {
    statuses.push(statusFromOcpi(ev.status));
    for (const c of ev.connectors || []) {
      const kw = connectorKw(c);
      if (kw > best) best = kw;
      const pl = PLUG_NAMES[c.standard] || (c.standard ? String(c.standard).toLowerCase() : null);
      if (pl) connectors.add(pl);
    }
  }

  const operator =
    loc.operator?.name || loc.suboperator?.name || loc.operator?.party_id || "unknown";
  return {
    id: chargerId(loc),
    name: loc.name || String(operator),
    cpo: operator,
    address: loc.address || "",
    postal_code: loc.postal_code != null ? String(loc.postal_code) : "",
    city: loc.city || "",
    country: "GB",
    lat,
    lon,
    max_kw: best,
    status: bestStatusFor(statuses),
    connectors: [...connectors],
    evse_ids: evses.map((e) => e.uid).filter(Boolean),
    provider: "gb-eco-movement",
    source: "Eco-Movement PCPR (open-chargepoints.com)",
  };
}

/**
 * @param {Object} opts
 * @param {Object} opts.retained  unused; the snapshot is complete per fetch
 * @returns {Promise<{chargers: Array, retained: Object, publishedAt?: string}>}
 */
export async function load() {
  const token = process.env.GB_ECO_MOVEMENT_TOKEN || "";

  // Local/test override: a file:// (or plain path) holds either a raw array of
  // locations or the {data:[…]} envelope, so the mapping pipeline can be
  // exercised without a live token.
  if (BASE.startsWith("file://") || !BASE.startsWith("http")) {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(new URL(BASE));
    const parsed = JSON.parse(raw.toString("utf8"));
    const locations = Array.isArray(parsed) ? parsed : parsed.data || [];
    if (!Array.isArray(locations)) throw new Error("unexpected GB PCPR payload");
    return { chargers: locations.map(toCharger).filter(Boolean), retained: {} };
  }

  // No token: the API is token-gated, so we cannot call it. Throw a clear,
  // actionable error (mirroring at-ladestellen) so the sources page shows
  // "token required" rather than a misleading "0 chargers". The merge layer
  // serves the other countries normally; GB simply contributes nothing until
  // a token is supplied (see API_KEYS.md).
  if (!token) {
    throw new Error(
      "GB_ECO_MOVEMENT_TOKEN env var is not set — the Eco-Movement PCPR API is token-gated " +
        "(Authorization: Token …). Obtain a token via a handshake with Eco-Movement (see API_KEYS.md); " +
        "until then the UK contributes no markers.",
    );
  }

  // Fetch every page of /locations with the token.
  const locations = [];
  for (let offset = 0, page = 0; page < MAX_PAGES; offset += PAGE_SIZE, page++) {
    const url = `${BASE}/locations?limit=${PAGE_SIZE}&offset=${offset}`;
    const res = await fetchWithRetry(
      url,
      {
        headers: {
          accept: "application/json",
          "user-agent": "charge-map/0.1",
          authorization: `Token ${token}`,
        },
        timeoutMs: FETCH_TIMEOUT_MS,
        onRetry: (s, w) => console.log(`gb-eco-movement: retry after ${s} in ${w} ms`),
      },
    );
    if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
    const body = await res.json();
    const data = Array.isArray(body?.data) ? body.data : [];
    locations.push(...data);
    if (data.length < PAGE_SIZE) break; // last page
  }

  return {
    chargers: locations.map(toCharger).filter(Boolean),
    retained: {},
    publishedAt: null, // the PCPR bulk pull carries no per-record publication stamp
  };
}
