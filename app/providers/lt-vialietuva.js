/**
 * Lithuania provider — source: the national EV infrastructure publication on
 * data.gov.lt (dataset "Elektromobilių įkrovos stotelės", id 1854), served
 * by the road operator's EV platform (ev.vialietuva.lt) as two DATEX2 XML
 * files:
 *   - EnergyInfrastructureTablePublication   (~23 MB): sites -> stations
 *     (operator, coordinates) -> refill points -> connectors with
 *     connectorType + maxPowerAtSocket (kW)
 *   - EnergyInfrastructureStatusPublication  (~3.4 MB): per-station
 *     isAvailable + per-refill-point status (AVAILABLE / CHARGING /
 *     OUTOFORDER / INOPERATIVE / REMOVED / UNKNOWN), keyed by station id +
 *     1-based connectorIndex
 *
 * No auth, no pagination — two GETs per refresh. The connector index in the
 * status file is the station's Nth connector in document order, so the
 * table's connectors are flattened in the same order and matched by
 * position. The table carries no site name or address (only the operator),
 * so markers are named after the CPO + coordinates.
 *
 * Country ownership: LT (see merge.js).
 */

const BASE = process.env.LT_VIALIETUVA_BASE_URL || "https://ev.vialietuva.lt";
const TABLE_URL = `${BASE}/publicdata/EnergyInfrastructureTablePublication`;
const STATUS_URL = `${BASE}/publicdata/EnergyInfrastructureStatusPublication`;
const FETCH_TIMEOUT_MS = 120_000;
// Above this a value is a data error. Real-world maximums are < 1 MW.
const MAX_PLAUSIBLE_KW = 3000;

// The register spells connector types in prose.
const CONNECTOR_TO_PLUG = {
  "CCS (Combo 2)": "ccs2",
  CCS: "ccs2",
  CHAdeMO: "chademo",
  "Type 2": "type2",
  "Type 1": "type1",
  other: null,
};

const DATEX_TO_STATUS = {
  AVAILABLE: "available",
  CHARGING: "charging",
  INOPERATIVE: "unavailable",
  OUTOFORDER: "faulted",
  REMOVED: "unavailable",
  UNKNOWN: "unknown",
};

function bestStatusFor(statuses) {
  if (statuses.includes("available")) return "available";
  if (statuses.includes("charging")) return "charging";
  if (statuses.includes("faulted")) return "faulted";
  if (statuses.includes("unavailable")) return "unavailable";
  return statuses[0] || "unknown";
}

/**
 * @param {Object} opts
 * @param {Object} opts.retained  unused; the snapshot is complete per fetch
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load() {
  const [tableRes, statusRes] = await Promise.all([
    (async () => {
      const r = await fetch(TABLE_URL, {
        headers: { accept: "application/xml,*/*", "user-agent": "charge-map/0.1" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!r.ok) throw new Error(`GET ${TABLE_URL} -> ${r.status}`);
      return r.text();
    })(),
    (async () => {
      try {
        const r = await fetch(STATUS_URL, {
          headers: { accept: "application/xml,*/*", "user-agent": "charge-map/0.1" },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!r.ok) return null;
        return await r.text();
      } catch {
        return null; // statuses are an overlay; the table alone is enough
      }
    })(),
  ]);
  const table = tableRes;
  if (!table || table.length < 1000) throw new Error("LT table publication empty");

  // Station id -> status entries (1-based connector index -> status word)
  const statusById = new Map();
  if (statusRes) {
    for (const m of statusRes.matchAll(/<egi:energyInfrastructureStationStatus id="([^"]+)".*?<\/egi:energyInfrastructureStationStatus>/gs)) {
      const block = m[0];
      const map = new Map();
      for (const sm of block.matchAll(/<egi:refillPointStatus id="\d+" connectorIndex="(\d+)">\s*<egi:status>([^<]+)<\/egi:status>/g)) {
        map.set(Number(sm[1]), DATEX_TO_STATUS[sm[2].toUpperCase()] || "unknown");
      }
      if (map.size) statusById.set(m[1], map);
    }
  }

  const chargers = [];
  for (const m of table.matchAll(/<egi:energyInfrastructureStation [^>]*>[\s\S]*?<\/egi:energyInfrastructureStation>/g)) {
    const block = m[0];
    const idMatch = block.match(/id="([^"]+)"/);
    const latMatch = block.match(/<loc:latitude>([^<]+)<\/loc:latitude>/);
    const lonMatch = block.match(/<loc:longitude>([^<]+)<\/loc:longitude>/);
    if (!latMatch || !lonMatch) continue;
    const lat = Number(latMatch[1]);
    const lon = Number(lonMatch[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < 53.9 || lat > 56.5 || lon < 20.9 || lon > 26.9) continue; // mainland LT

    const provMatch = block.match(/<fac:name>\s*<com:values>\s*<com:value[^>]*>([^<]+)<\/com:value>/);
    const cpo = (provMatch ? provMatch[1].trim() : "") || "unknown";

    // Flatten the station's connectors in document order (the status file's
    // connectorIndex 1..N refers to this order).
    const connectors = [];
    let best = 0;
    let dc = false;
    for (const cm of block.matchAll(/<egi:connectorType>([^<]+)<\/egi:connectorType>\s*<egi:maxPowerAtSocket>(\d+)<\/egi:maxPowerAtSocket>/g)) {
      let kw = Number(cm[2]);
      if (kw > MAX_PLAUSIBLE_KW) kw = 0; // corrupt value -> unknown
      const plug = CONNECTOR_TO_PLUG[cm[1]] || null;
      connectors.push({ plug, kw });
      if (plug && plug !== "type2" && plug !== "type1") {
        dc = true;
        if (kw > best) best = kw;
      }
    }
    if (!dc || best < 300) continue;

    const statusMap = statusById.get(idMatch[1]);
    const statuses = [];
    for (let i = 0; i < connectors.length; i++) {
      const st = statusMap?.get(i + 1);
      if (st) statuses.push(st);
    }

    chargers.push({
      id: `lt:vialietuva:${idMatch[1]}`,
      name: cpo,
      cpo,
      address: "",
      postal_code: "",
      city: "",
      country: "LT",
      lat,
      lon,
      max_kw: best,
      status: bestStatusFor(statuses),
      connectors: [...new Set(connectors.map((c) => c.plug).filter(Boolean))],
      evse_ids: [],
      provider: "lt-vialietuva",
      source: "data.gov.lt (Elektromobilių įkrovos stotelės, ev.vialietuva.lt)",
    });
  }

  return { chargers, retained: {} };
}
