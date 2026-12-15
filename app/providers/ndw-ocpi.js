/**
 * Netherlands provider — source: opendata.ndw.nu
 * (NDW, Rijkswaterstaat). Single gzipped JSON array of OCPI locations
 * (~19 MB gz, ~224 MB raw, ~90k sites) covering the whole country.
 * Verified 2026-12-15: 90,769 locations / 229,091 EVSEs; statuses are
 * included per EVSE (AVAILABLE / CHARGING / INOPERATIVE / OUTOFORDER / …).
 *
 * No auth, no pagination — one GET + gunzip.
 *
 * Country ownership: NL (see merge.js).
 */

const BASE =
  process.env.NL_NDW_BASE_URL ||
  "https://opendata.ndw.nu/charging_point_locations_ocpi.json.gz";
const FETCH_TIMEOUT_MS = 120_000;
// Above this a value is treated as a data error, not real power (a few
// NDW connectors carry e.g. 120 000 000 W on a 300 A plug). Real-world
// maximums are < 1 MW even for heavy trucks.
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

function gunzip(buf) {
  return new Promise((resolve, reject) => {
    import("node:zlib")
      .then(({ gunzip }) =>
        new Promise((res, rej) =>
          gunzip(buf, (err, out) => (err ? rej(err) : res(out))),
        ),
      )
      .then(resolve, reject);
  });
}

/**
 * @param {Object} opts
 * @param {Object} opts.retained  unused; the snapshot is complete per fetch
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load() {
  let raw;
  if (BASE.startsWith("file://")) {
    // local mirror / offline test: read a .json.gz from disk
    const { readFile } = await import("node:fs/promises");
    raw = await readFile(new URL(BASE));
  } else {
    const res = await fetch(BASE, {
      headers: { accept: "*/*", "user-agent": "charge-map/0.1" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`GET ${BASE} -> ${res.status}`);
    raw = Buffer.from(await res.arrayBuffer());
  }
  const text = Buffer.from(await gunzip(raw));
  const locations = JSON.parse(text);
  if (!Array.isArray(locations)) throw new Error("unexpected NDW answer");

  const chargers = [];
  for (const loc of locations) {
    const coords = loc?.coordinates;
    if (!coords) continue;
    const lat = Number(coords.latitude);
    const lon = Number(coords.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (loc.country !== "NLD") continue;

    const evses = loc.evses || [];
    if (!evses.length) continue;

    const connectors = new Set();
    let best = 0;
    const statuses = [];
    for (const ev of evses) {
      statuses.push(statusFromOcpi(ev.status));
      for (const c of ev.connectors || []) {
        // NDW serializes connectors snake_case (max_electric_power); other
        // OCPI feeds use camelCase. Accept both.
        let kw = ((c.max_electric_power ?? c.maxElectricPower) || 0) / 1000;
        if (kw > MAX_PLAUSIBLE_KW) kw = 0; // corrupt value -> unknown
        if (kw > best) best = kw;
        const pl = PLUG_NAMES[c.standard] || (c.standard ? String(c.standard).toLowerCase() : null);
        if (pl) connectors.add(pl);
      }
    }

    const operator = loc.operator?.name || loc.suboperator?.name || loc.party_id || "unknown";
    chargers.push({
      id: `nl:ndw:${loc.id}`,
      name: loc.name || String(operator),
      cpo: operator,
      address: loc.address || "",
      postal_code: loc.postal_code != null ? String(loc.postal_code) : "",
      city: loc.city || "",
      country: "NL",
      lat,
      lon,
      max_kw: best,
      status: bestStatusFor(statuses),
      connectors: [...connectors],
      evse_ids: evses.map((e) => e.uid).filter(Boolean),
      provider: "ndw-ocpi",
      source: "opendata.ndw.nu (Rijkswaterstaat/NDW)",
    });
  }

  return { chargers, retained: {} };
}
