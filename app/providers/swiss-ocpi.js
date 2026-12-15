/**
 * Swiss OCPI provider — source: ich-tanke-strom.ch (BFE / EnergieSchweiz /
 * swisstopo) via the public OCPI 2.3 API. No account, no API key, no auth.
 *
 * Endpoints (verified 2026-12-15, ~3,477 locations / ~8,349 charge points,
 * live status for essentially all):
 *   GET {base}/locations?limit=1000[&offset=N]   (paged via Link: rel="next")
 *   GET {base}/status?date_from=<ISO>&limit=5000
 *
 * Status strategy (mirrors the proven ha_swiss_charging_stations design):
 * keep a last-known status per charge point (persisted across refreshes in
 * the cache). Each refresh overlays the recent status changes onto that map;
 * a point that reports no change simply keeps its last known status instead
 * of falling back to the (sometimes week-old) location snapshot.
 *
 * Country ownership: CH. The merge layer (merge.js) treats CH as owned by
 * this provider, so no other provider may add Swiss points (no duplicates).
 */

const BASE = process.env.SWISS_OCPI_BASE_URL || "https://api.emobility-prod.prometheon.bfe.admin.ch/ocpi/";
const LOCATION_PAGE = 1000;
const STATUS_LIMIT = 5000;
const STATUS_LOOKBACK_HOURS = Number(process.env.SWISS_STATUS_LOOKBACK_HOURS || 48);
const FETCH_TIMEOUT_MS = 60_000;

const OCPI_TO_STATUS = {
  AVAILABLE: "available",
  CHARGING: "charging",
  BLOCKED: "charging",
  RESERVED: "reserved",
  INOPERATIVE: "unavailable",
  OUTOFORDER: "faulted",
  UNKNOWN: "unknown",
  PLANNED: "unknown",
};

const PLUG_NAMES = {
  "IEC_62196_T2_SOCKET": "type2_socket",
  "IEC_62196_T2_CABLE": "type2_cable",
  "IEC_62196_T2": "type2",
  "IEC_62196_T2_COMBO": "ccs2",
  "IEC_62196_T1_COMBO": "ccs1",
  "CHADEMO": "chademo",
  "TESLA_S": "tesla_s",
  "TESLA_R": "tesla_r",
  "DOMESTIC_J": "type_j",
};

function normEvse(id) {
  return String(id || "").replace(/[*\-\s]/g, "").toUpperCase();
}

function plugName(c) {
  const key = `${c.standard}_${c.format}`;
  return PLUG_NAMES[key] || PLUG_NAMES[c.standard] || (c.standard ? String(c.standard).toLowerCase() : null);
}

function isoHoursAgo(h) {
  return new Date(Date.now() - h * 3600 * 1000).toISOString().replace(/\.\d+Z$/, "Z");
}

async function getJson(url) {
  const res = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "charge-map/0.1" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  const body = await res.json();
  if (!body || !Array.isArray(body.data)) throw new Error(`unexpected OCPI answer: ${url}`);
  const link = res.headers.get("link") || "";
  const next = link.match(/<([^>]+)>; rel="next"/)?.[1] || null;
  return { data: body.data, next };
}

/** Fetch all OCPI locations (paged). */
async function fetchLocations() {
  const out = [];
  let url = `${BASE}locations?limit=${LOCATION_PAGE}`;
  for (let page = 0; page < 50 && url; page++) {
    const { data, next } = await getJson(url);
    out.push(...data);
    url = next;
  }
  return out;
}

/** Fetch recent status changes and fold them into the (retained) status map. */
async function applyStatus(statusMap) {
  const since = isoHoursAgo(STATUS_LOOKBACK_HOURS);
  const { data } = await getJson(`${BASE}status?date_from=${since}&limit=${STATUS_LIMIT}`);
  for (const r of data) {
    if (!r || !r.evse_uid) continue;
    const key = `${r.country_code}|${r.party_id}|${r.location_id}|${r.evse_uid}`;
    const prev = statusMap[key];
    if (prev && prev.lastUpdated && r.last_updated && r.last_updated < prev.lastUpdated) continue;
    statusMap[key] = { status: OCPI_TO_STATUS[r.status] || "unknown", lastUpdated: r.last_updated || null };
  }
  return statusMap;
}

function bestStatusFor(statuses) {
  if (statuses.includes("available")) return "available";
  if (statuses.includes("charging")) return "charging";
  if (statuses.includes("faulted")) return "faulted";
  if (statuses.includes("unavailable")) return "unavailable";
  return statuses[0] || "unknown";
}

/**
 * Build the Swiss charger set (one marker per location/site).
 * @param {Object} retained  incoming retained status map (may be empty)
 * @returns {Promise<{chargers: Array, statusMap: Object}>}
 */
export async function load({ retained = {} } = {}) {
  const locations = await fetchLocations();
  const statusMap = await applyStatus({ ...retained });

  const chargers = [];
  for (const loc of locations) {
    if (loc.country_code !== "CH") continue; // CH-only ownership
    const evses = (loc.evses || []).filter((e) => e && e.uid && e.status !== "REMOVED");
    if (!evses.length) continue;

    const connectors = new Set();
    let best = 0;
    const statuses = [];
    for (const ev of evses) {
      const live = statusMap[`${loc.country_code}|${loc.party_id}|${loc.id}|${ev.uid}`];
      const st = (live && live.status) || OCPI_TO_STATUS[ev.status] || "unknown";
      statuses.push(st);
      for (const c of ev.connectors || []) {
        const kw = (c.max_electric_power || 0) / 1000;
        if (kw > best) best = kw;
        const p = plugName(c);
        if (p) connectors.add(p);
      }
    }

    const coords = loc.coordinates || {};
    const lat = Number(coords.latitude);
    const lon = Number(coords.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const operator = (loc.operator && (loc.operator.name || loc.operator.party_name)) || loc.party_id || "unknown";
    chargers.push({
      id: `swiss:CH:${loc.party_id}:${loc.id}`,
      name: loc.name || `${operator}`,
      cpo: operator,
      address: loc.address || "",
      postal_code: loc.postal_code != null ? String(loc.postal_code) : "",
      city: loc.city || "",
      country: "CH",
      lat,
      lon,
      max_kw: best,
      status: bestStatusFor(statuses),
      connectors: [...connectors],
      evse_ids: evses.map((e) => e.evse_id).filter(Boolean),
      provider: "swiss-ocpi",
      source: "ich-tanke-strom.ch",
    });
  }

  return { chargers, retained: statusMap };
}
