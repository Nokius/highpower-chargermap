/**
 * Shared OCPI 2.2 location→charger mapping for the UK register feeds
 * (the Eco-Movement PCPR and MFG's own open-data publication use the same
 * envelope: {status_code, data:[ {id, name, address, city, postal_code,
 * country, coordinates{latitude,longitude} (strings), operator{name},
 * suboperator, evses[] {uid, status, connectors[] {standard,
 * max_voltage, max_amperage, max_electric_power (W)}}} ]}).
 *
 * One location → one charger carrying its strongest connector; mirrors the
 * NL NDW provider's shape. Keep the mapping here (not per provider) so two
 * feeds of the same shape can never drift apart.
 */

// Above this a value is a data error, not real power (real-world maximums
// are < 1 MW even for heavy trucks).
export const MAX_PLAUSIBLE_KW = 3000;

export const OCPI_TO_STATUS = {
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

export const PLUG_NAMES = {
  IEC_62196_T2: "type2",
  IEC_62196_T2_COMBO: "ccs2",
  IEC_62196_T1: "type1",
  IEC_62196_T1_COMBO: "ccs1",
  CHADEMO: "chademo",
  TESLA_S: "tesla_s",
  TESLA_R: "tesla_r",
  GB_T1: "gb_t1",
  GB_T2: "gb_t2",
  GB_T3: "gb_t3",
  GB_T4: "gb_t4",
  GB_T5: "gb_t5",
  GB_T6: "gb_t6",
  GB_T7: "gb_t7",
  GB_T8: "gb_t8",
  GB_T9: "gb_t9",
  GB_T10: "gb_t10",
};

export function statusFromOcpi(s) {
  return OCPI_TO_STATUS[s] || "unknown";
}

export function bestStatusFor(statuses) {
  if (statuses.includes("available")) return "available";
  if (statuses.includes("charging")) return "charging";
  if (statuses.includes("faulted")) return "faulted";
  if (statuses.includes("unavailable")) return "unavailable";
  return statuses[0] || "unknown";
}

// A location's connector power in kW. Prefer max_electric_power (W); if the
// feed omits it, derive from max_voltage * max_amperage. Corrupt values read
// as 0 = unknown.
export function connectorKw(c) {
  let w = c.max_electric_power ?? c.maxElectricPower;
  if (w == null && c.max_voltage && c.max_amperage) {
    w = c.max_voltage * c.max_amperage;
  }
  let kw = (w || 0) / 1000;
  if (kw > MAX_PLAUSIBLE_KW) kw = 0;
  return kw;
}

/**
 * Map one OCPI location object to a charger object.
 * @param {object} loc  raw location (OCPI 2.2 shape above)
 * @param {object} opts {
 *   country   our ISO-2 code ("GB"); `iso3` is the feed's ISO-3 code
 *             ("GBR") — records carrying another country are dropped so a
 *             stray foreign record can't leak into the owned slice
 *   idPrefix  charger-id prefix, e.g. "gb:eco:ionity:" or "gb:mfg:"
 *   provider  provider name stamped on the charger (the merge layer keys
 *             its reuse/backoff state on this)
 *   source    human string for the charger's `source` field
 * }
 * @returns {object|null} the charger, or null when the location is unusable
 */
export function toCharger(loc, { country, iso3, idPrefix, provider, source }) {
  const coords = loc?.coordinates;
  if (!coords) return null;
  const lat = Number(coords.latitude);
  const lon = Number(coords.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (loc.country && iso3 && loc.country !== iso3) return null;

  const evses = loc.evses || [];
  if (!evses.length) return null;

  const connectors = new Set();
  let best = 0;
  let nConnectors = 0;
  const perType = new Map(); // plug name -> { n, kw } (strongest per type)
  const statuses = [];
  // Per-socket state buckets (issue 144/S2): the popup renders one dot per
  // socket and must be able to tell free / in use / broken apart, so the
  // aggregation keeps all three — dropping the chips leaves the dots as the
  // single place availability is read.
  const bucketFor = (st) =>
    st === "available" ? "free"
    : st === "faulted" || st === "unavailable" ? "broken"
    : st === "charging" || st === "occupied" || st === "plug_connected" || st === "reserved" ? "busy"
    : null; // "unknown" etc. — carries no state, not counted in status_known
  for (const ev of evses) {
    const evStatus = statusFromOcpi(ev.status);
    statuses.push(evStatus);
    const bucket = bucketFor(evStatus);
    for (const c of ev.connectors || []) {
      const kw = connectorKw(c);
      if (kw > best) best = kw;
      nConnectors += 1;
      const pl = PLUG_NAMES[c.standard] || (c.standard ? String(c.standard).toLowerCase() : null);
      if (pl) {
        connectors.add(pl);
        // One socket = one plug, so the socket's live status is the status
        // of this connector (status matched to type + power).
        const t = perType.get(pl) || { n: 0, kw: 0, free: 0, busy: 0, broken: 0 };
        t.n += 1;
        if (kw > t.kw) t.kw = kw;
        if (bucket === "free") t.free += 1;
        else if (bucket === "busy") t.busy += 1;
        else if (bucket === "broken") t.broken += 1;
        perType.set(pl, t);
      }
    }
  }
  // Additive enrichment (issue 144/S2). Per type: n sockets, strongest kw,
  // and the state split. status_known = sockets that carry ANY state; a
  // source that publishes none sets it 0, so "0 free but live" and "no
  // status at all" render differently. Existing fields are untouched.
  const connectorsDetail = [...perType.entries()]
    .map(([type, t]) => ({
      type, n: t.n, kw: t.kw,
      available: t.free,
      in_use: t.busy,
      faulted: t.broken,
      status_known: t.free + t.busy + t.broken,
    }))
    .sort((a, b) => b.kw - a.kw);

  const operator =
    loc.operator?.name || loc.suboperator?.name || loc.operator?.party_id || "unknown";
  return {
    id: `${idPrefix}${loc.id}`,
    name: loc.name || String(operator),
    cpo: operator,
    address: loc.address || "",
    postal_code: loc.postal_code != null ? String(loc.postal_code) : "",
    city: loc.city || "",
    country,
    lat,
    lon,
    max_kw: best,
    status: bestStatusFor(statuses),
    connectors: [...connectors],
    n_connectors: nConnectors,
    connectors_detail: connectorsDetail,
    evse_ids: evses.map((e) => e.uid).filter(Boolean),
    n_evse: evses.length,
    n_evse_available: statuses.filter((s) => s === "available").length,
    provider,
    source,
  };
}
