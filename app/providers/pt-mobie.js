/**
 * Portugal provider — source: Mobi.e's "MOBI.Data" / National Access Point
 * (Ponto de Acesso Nacional) open dataset, published at
 *   https://data.mobie.pt/data/stations.json
 * (see https://data.mobie.pt/mapas/rede-total-disponivel).
 *
 * One JSON GET per refresh (~3.8 MB, 9,000+ stations / 20,000+ sockets).
 * No auth, no key. Regenerated daily (~00:00 UTC); the file carries
 * `generatedAt` and a `source.reloadedAt` stamp. Covers the mainland plus
 * the Azores and Madeira.
 *
 * Record shape (verified 2026-12-16):
 *   { id, name, address, municipality, operator, partyId, code,
 *     lat, lng, powerClass, sockets: [
 *        { evse, connector: "CCS"|"CHAdeMO"|"Mennekes"|…, kw, status } ] }
 *
 * `connector` "CCS"/"CHAdeMO" are DC; "Mennekes" is Type 2 (AC); "Industrial"
 * is a DC power connector (no standard code). `kw` is per-socket power in kW.
 * We keep a station only if it has at least one DC socket; max_kw is the
 * strongest DC socket, and connectors list the DC standards seen. The
 * ≥300 kW filter is applied by the merge layer, not here.
 *
 * Country ownership: PT (see merge.js).
 */

import { fetchWithRetry } from "../httputil.js";

const STATIONS_URL =
  process.env.PT_MOBIE_STATIONS_URL ||
  "https://data.mobie.pt/data/stations.json";
const FETCH_TIMEOUT_MS = 120_000;
// Above this (kW) a value is a data error. Real-world maximums are < 1 MW.
const MAX_PLAUSIBLE_KW = 3000;

// Mobi.e connector label -> our plug vocabulary (DC standards only).
// "Mennekes" (Type 2) and "Industrial" (CEE three-phase) are AC and are
// therefore not mapped: a station only qualifies via its DC sockets.
const SOCKET_TO_PLUG = {
  CCS: "ccs2",
  CHAdeMO: "chademo",
  CHADEMO: "chademo",
};

// Mobi.e socket status -> canonical UI status.
const STATUS_MAP = {
  available: "available",
  inUse: "charging",
  inuse: "charging",
  outOfService: "unavailable",
  outofservice: "unavailable",
  unknown: "unknown",
};

function bestStatus(statuses) {
  if (statuses.includes("available")) return "available";
  if (statuses.includes("charging")) return "charging";
  if (statuses.includes("unavailable")) return "unavailable";
  return "unknown";
}

/**
 * @param {Object} opts
 * @param {Object} opts.retained  unused; the snapshot is complete per fetch
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load() {
  const r = await fetchWithRetry(STATIONS_URL, {
    headers: { accept: "application/json", "user-agent": "charge-map/0.1" },
    timeoutMs: FETCH_TIMEOUT_MS,
    onRetry: (s, w) => console.log(`pt-mobie: retry after ${s} in ${w} ms`),
  });
  if (!r.ok) throw new Error(`GET ${STATIONS_URL} -> ${r.status}`);
  const body = await r.json();
  const stations = body?.stations;
  if (!Array.isArray(stations) || !stations.length) {
    throw new Error("Mobi.e stations.json: no stations found");
  }

  const chargers = [];
  for (const s of stations) {
    const lat = Number(s.lat);
    const lon = Number(s.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const connectors = new Set();
    const evses = [];
    const statuses = [];
    let best = 0;
    for (const so of s.sockets || []) {
      const kw = Number(so.kw);
      if (!Number.isFinite(kw)) continue;
      if (kw > MAX_PLAUSIBLE_KW) continue; // corrupt reading -> drop
      const plug = SOCKET_TO_PLUG[so.connector];
      if (!plug) continue; // AC / no standard code -> not part of this map
      if (kw > best) best = kw;
      connectors.add(plug);
      if (so.evse) evses.push(so.evse);
      statuses.push(STATUS_MAP[so.status] || "unknown");
    }
    if (!best) continue; // no DC socket -> not for this map

    const cpo = s.operator || s.name || "unknown";
    chargers.push({
      id: `pt:mobie:${s.id}`,
      name: s.name || cpo,
      cpo,
      address: s.address || "",
      postal_code: "",
      city: s.municipality || "",
      country: "PT",
      lat,
      lon,
      max_kw: best,
      status: bestStatus(statuses),
      connectors: [...connectors],
      evse_ids: evses.slice(0, 16),
      provider: "pt-mobie",
      source: "Mobi.e MOBI.Data (NAP)",
    });
  }
  if (!chargers.length) throw new Error("Mobi.e stations.json parsed empty");

  return { chargers, publishedAt: body.generatedAt || null, retained: {} };
}
