/**
 * Finnish AFIR provider — source: Finland's national access point for AFIR
 * recharging data, published by Digitraffic (catalog.digitraffic.fi, dataset
 * "Sähköautojen latausverkko Suomessa"). Official open data, no key, no auth.
 *
 * Endpoints (verified 2026-12-15; 4,985 locations, 26,946 live statuses,
 * max power 1200 kW):
 *   GET {base}/locations?limit=500[&cursor=...]      (GeoJSON FeatureCollection,
 *                                                    cursor pagination)
 *   GET {base}/locations/statuses/all?limit=500[&cursor=...]
 *                                                    (full status snapshot;
 *                                                     evseId -> {status, lastUpdatedAt})
 *
 * Note: the API requires gzip (Accept-Encoding: gzip); Node fetch sends and
 * decompresses it automatically.
 *
 * Country ownership: FI (see merge.js).
 */

const BASE = process.env.FI_AFIR_BASE_URL || "https://afir.digitraffic.fi/api/charging-network/v1";
const PAGE_LIMIT = 500;
const FETCH_TIMEOUT_MS = 90_000;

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
  "IEC_62196_T2": "type2",
  "IEC_62196_T2_COMBO": "ccs2",
  "IEC_62196_T1": "type1",
  "IEC_62196_T1_COMBO": "ccs1",
  "CHADEMO": "chademo",
  "TESLA_S": "tesla_s",
  "TESLA_R": "tesla_r",
  "DOMESTIC_F": "domestic_f",
};

function normEvse(id) {
  return String(id || "").replace(/[*\-\s]/g, "").toUpperCase();
}

function plugName(c) {
  const key = `${c.standard}`;
  return PLUG_NAMES[key] || (c.standard ? String(c.standard).toLowerCase() : null);
}

async function getJson(url) {
  const res = await fetch(url, {
    headers: { accept: "application/json", "accept-encoding": "gzip", "user-agent": "charge-map/0.1" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  const body = await res.json();
  if (!body || typeof body !== "object") throw new Error(`unexpected AFIR answer: ${url}`);
  return body;
}

async function fetchAll(url) {
  const out = [];
  let cursor = null;
  let modifiedAt = null;
  for (let page = 0; page < 200; page++) {
    const u = new URL(url);
    u.searchParams.set("limit", String(PAGE_LIMIT));
    if (cursor) u.searchParams.set("cursor", cursor);
    const body = await getJson(u.toString());
    const items = body.features ?? body.statuses ?? [];
    out.push(...items);
    if (modifiedAt == null) modifiedAt = body.modifiedAt || null;
    cursor = body.pagination?.nextCursor || null;
    if (!cursor) break;
  }
  return { items: out, modifiedAt };
}

function bestStatusFor(statuses) {
  if (statuses.includes("available")) return "available";
  if (statuses.includes("charging")) return "charging";
  if (statuses.includes("faulted")) return "faulted";
  if (statuses.includes("unavailable")) return "unavailable";
  return statuses[0] || "unknown";
}

/**
 * @param {Object} opts
 * @param {Object} opts.retained  retained state from previous refresh
 *   (not used: the status snapshot is complete on every fetch)
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load({ retained = {} } = {}) {
  const [locRes, statusRes] = await Promise.all([
    fetchAll(`${BASE}/locations`),
    fetchAll(`${BASE}/locations/statuses/all`),
  ]);
  const features = locRes.items;
  const statusRows = statusRes.items;
  const publishedAt = locRes.modifiedAt || null;

  // evseId (normalized) -> status; snapshot replaces the retained map
  const statusById = new Map();
  for (const row of statusRows) {
    if (!row?.evseId) continue;
    statusById.set(normEvse(row.evseId), {
      status: OCPI_TO_STATUS[row.status] || "unknown",
      lastUpdated: row.lastUpdatedAt || null,
    });
  }

  const chargers = [];
  for (const f of features) {
    const p = f?.properties;
    if (!p) continue;
    if ((p.address?.countryCode || "").toUpperCase() !== "FIN") continue;
    const coords = f.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const [lon, lat] = coords;
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const evses = p.evses || [];
    if (!evses.length) continue;

    const connectors = new Set();
    let best = 0;
    const statuses = [];
    for (const ev of evses) {
      const live = statusById.get(normEvse(ev.id));
      const st = live?.status || "unknown";
      statuses.push(st);
      for (const c of ev.connectors || []) {
        const kw = (c.maxElectricPower || 0) / 1000;
        if (kw > best) best = kw;
        const pl = plugName(c);
        if (pl) connectors.add(pl);
      }
    }

    const operator = p.operator?.details?.name || p.operator?.partyId || "unknown";
    const address = p.address || {};
    chargers.push({
      id: `fi:afir:${p.id}`,
      name: p.name || String(operator),
      cpo: operator,
      address: address.street || "",
      postal_code: address.postalCode != null ? String(address.postalCode) : "",
      city: address.city || "",
      country: "FI",
      lat: Number(lat),
      lon: Number(lon),
      max_kw: best,
      status: bestStatusFor(statuses),
      connectors: [...connectors],
      evse_ids: evses.map((e) => e.id).filter(Boolean),
      provider: "finland-afir",
      source: "digitraffic.fi (AFIR national access point)",
    });
  }

  // Nothing to retain: the /statuses/all snapshot is complete each fetch.
  return { chargers, publishedAt, retained: {} };
}
