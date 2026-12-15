/**
 * Ireland provider — source: the national e-mobility OCPI service run by the
 * Transport Infrastructure Ireland (TII) data exchange: /ocpi/static returns
 * a full OCPI CPO profile (cpo -> locations -> evses -> connectors).
 *
 * Verified 2026-12-15: https://dxp.tii.ie/ocpi/static (~3.6 MB, 13 CPOs,
 * 1,472 locations; ESB ecars, IONITY, Tesla, InstaVolt, …). No auth, one GET.
 *
 * OCPI static data carries no live availability, so markers default to
 * "unknown" unless a connector implies a faulted/unavailable state.
 *
 * Country ownership: IE (see merge.js).
 */

const URL = process.env.IE_TII_URL || "https://dxp.tii.ie/ocpi/static";
const FETCH_TIMEOUT_MS = 90_000;

const PLUG_NAMES = {
  "IEC_62196_T2": "type2",
  "IEC_62196_T2_COMBO": "ccs2",
  "IEC_62196_T1": "type1",
  "IEC_62196_T1_COMBO": "ccs1",
  "CHADEMO": "chademo",
  "TESLA_S": "tesla_s",
  "TESLA_R": "tesla_r",
};

/**
 * @param {Object} opts
 * @param {Object} opts.retained  unused; the snapshot is complete per fetch
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load() {
  const res = await fetch(URL, {
    headers: { accept: "application/json", "user-agent": "charge-map/0.1" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`GET ${URL} -> ${res.status}`);
  const profile = await res.json();
  const cpocList = profile?.cpo;
  if (!Array.isArray(cpocList)) throw new Error("unexpected TII OCPI answer");

  const chargers = [];
  for (const cpo of cpocList) {
    const cpoName = cpo.trading_name || cpo.legal_entity_name || cpo.idro_id || "unknown";
    for (const loc of cpo.locations || []) {
      const coords = loc.coordinates;
      if (!coords) continue;
      const lat = Number(coords.latitude);
      const lon = Number(coords.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      const cc = String(loc.country_code || loc.country || "").toUpperCase();
      if (cc && cc !== "IE") continue;

      const evses = loc.evses || [];
      if (!evses.length) continue;

      const connectors = new Set();
      let best = 0;
      for (const ev of evses) {
        for (const cn of ev.connectors || []) {
          const kw = (cn.max_electric_power || 0) / 1000;
          if (kw > best) best = kw;
          const pl = PLUG_NAMES[cn.standard] || (cn.standard ? String(cn.standard).toLowerCase() : null);
          if (pl) connectors.add(pl);
        }
      }

      const address = loc.address || {};
      const operator = loc.operator?.name || cpoName;
      chargers.push({
        id: `ie:tii:${loc.id}`,
        name: loc.name || String(operator),
        cpo: operator,
        address: typeof address === "string" ? address : (address.street || ""),
        postal_code: loc.postal_code != null ? String(loc.postal_code) : "",
        city: loc.city || "",
        country: "IE",
        lat,
        lon,
        max_kw: best,
        status: "unknown", // OCPI static profile carries no live availability
        connectors: [...connectors],
        evse_ids: evses.map((e) => e.evse_id || e.uid).filter(Boolean),
        provider: "ie-tii",
        source: "data.gov.ie (TII national OCPI service)",
      });
    }
  }

  return { chargers, retained: {} };
}
