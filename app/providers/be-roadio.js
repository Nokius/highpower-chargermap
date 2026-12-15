/**
 * Belgium provider — source: transportdata.be (the Belgian national access
 * point), dataset "Road Public Charging Network": a public OCPI-style
 * location list served by road.io, with per-EVSE status.
 *
 * Verified 2026-12-15: https://roaming.road.io/files/9ef09c78-…/locations.json
 * (~545 KB, BE country_code, evse ids like "BE*EFL*EV9370633*C1",
 * status AVAILABLE/CHARGING/…, connectors with maxElectricPower in W).
 *
 * No auth, no pagination — one GET.
 *
 * Country ownership: BE (see merge.js).
 */

const URLS =
  process.env.BE_ROADIO_URLS ||
  "https://roaming.road.io/files/9ef09c78-2666-418a-aa45-4f2261e2e305/locations.json";
const FETCH_TIMEOUT_MS = 90_000;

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

/**
 * @param {Object} opts
 * @param {Object} opts.retained  unused; the snapshot is complete per fetch
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load() {
  const res = await fetch(URLS, {
    headers: { accept: "application/json", "user-agent": "charge-map/0.1" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`GET ${URLS} -> ${res.status}`);
  const locations = await res.json();
  if (!Array.isArray(locations)) throw new Error("unexpected road.io answer");

  const chargers = [];
  for (const loc of locations) {
    if ((loc.country_code || "").toUpperCase() !== "BE") continue;
    const coords = loc.coordinates;
    if (!coords) continue;
    const lat = Number(coords.latitude);
    const lon = Number(coords.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (loc.publish === false) continue;

    const evses = loc.evses || [];
    if (!evses.length) continue;

    const connectors = new Set();
    let best = 0;
    const statuses = [];
    for (const ev of evses) {
      statuses.push(statusFromOcpi(ev.status));
      for (const c of ev.connectors || []) {
        // road.io serializes connectors snake_case (max_electric_power),
        // other OCPI feeds use camelCase. Accept both.
        let kw = ((c.max_electric_power ?? c.maxElectricPower) || 0) / 1000;
        if (kw > 3000) kw = 0; // guard against corrupt values
        if (kw > best) best = kw;
        const pl = PLUG_NAMES[c.standard] || (c.standard ? String(c.standard).toLowerCase() : null);
        if (pl) connectors.add(pl);
      }
    }

    const operator = loc.operator?.name || loc.party_id || "unknown";
    chargers.push({
      id: `be:roadio:${loc.id}`,
      name: loc.name || String(operator),
      cpo: operator,
      address: loc.address || "",
      postal_code: loc.postal_code != null ? String(loc.postal_code) : "",
      city: loc.city || "",
      country: "BE",
      lat,
      lon,
      max_kw: best,
      status: bestStatusFor(statuses),
      connectors: [...connectors],
      evse_ids: evses.map((e) => e.evse_id || e.uid).filter(Boolean),
      provider: "be-roadio",
      source: "transportdata.be (Belgian NAP, road.io)",
    });
  }

  return { chargers, retained: {} };
}
