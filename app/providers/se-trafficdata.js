/**
 * Sweden provider – TrafficData.SE (Eco‑Movement) DATEX‑II XML feed.
 *
 * The dataset is listed on https://trafficdata.se/dataset/public-charging-infrastructure-datex-ii-afir-from-eco-movement
 * and the actual XML resource URL (public, no auth) is obtained via the CKAN API:
 *   https://api.eco-movement.com/api/nap/datexii/locations?token=MCFa8zVVRDuMgREcZj5oZllGsXwUMWC97tit2aiabw
 *
 * The XML follows the DATEX‑II schema (same as the Lithuanian feed). We reuse
 * the lightweight parsing logic from `lt-vialietuva.js` – extracting the
 * station ID, coordinates, operator (CPO), connector types and max power.
 * Only DC connectors with a power ≥ 300 kW are kept.
 */

import { fetchWithRetry } from "../httputil.js";

// The token is static (public) – embed it directly.
const XML_URL = "https://api.eco-movement.com/api/nap/datexii/locations?token=MCFa8zVVRDuMgREcZj5oZllGsXwUMWC97tit2aiabw";
const FETCH_TIMEOUT_MS = 120_000;
const MAX_PLAUSIBLE_KW = 3000;

const CONNECTOR_TO_PLUG = {
  "CCS (Combo 2)": "ccs2",
  CCS: "ccs2",
  CHAdeMO: "chademo",
  "Type 2": "type2",
  "Type 1": "type1",
  other: null,
};

/** @returns {Promise<{chargers: Array, retained: Object}>} */
export async function load() {
  const r = await fetchWithRetry(XML_URL, {
    headers: { accept: "application/xml,*/*", "user-agent": "charge-map/0.1" },
    timeoutMs: FETCH_TIMEOUT_MS,
  });
  if (!r.ok) {
    console.warn(`SE provider: unable to fetch XML (${r.status})`);
    return { chargers: [], retained: {} };
  }
  const xmlText = await r.text();

  const chargers = [];
  for (const station of xmlText.matchAll(/<egi:energyInfrastructureStation [^>]*>([\s\S]*?)<\/egi:energyInfrastructureStation>/g)) {
    const block = station[0];
    const idMatch = block.match(/id="([^\"]+)"/);
    const latMatch = block.match(/<loc:latitude>([^<]+)<\/loc:latitude>/);
    const lonMatch = block.match(/<loc:longitude>([^<]+)<\/loc:longitude>/);
    if (!latMatch || !lonMatch) continue;
    const lat = Number(latMatch[1]);
    const lon = Number(lonMatch[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const provMatch = block.match(/<fac:name>\s*<com:values>\s*<com:value[^>]*>([^<]+)<\/com:value>/);
    const cpo = (provMatch ? provMatch[1].trim() : "") || "unknown";

    let bestPower = 0;
    let dc = false;
    const connectors = [];
    for (const conn of block.matchAll(/<egi:connectorType>([^<]+)<\/egi:connectorType>\s*<egi:maxPowerAtSocket>(\d+)<\/egi:maxPowerAtSocket>/g)) {
      const plug = CONNECTOR_TO_PLUG[conn[1]] || null;
      let kw = Number(conn[2]);
      if (kw > MAX_PLAUSIBLE_KW) kw = 0;
      connectors.push({ plug, kw });
      if (plug && plug !== "type2" && plug !== "type1") {
        dc = true;
        if (kw > bestPower) bestPower = kw;
      }
    }
    if (!dc || bestPower < 300) continue;

    chargers.push({
      id: `se:${idMatch ? idMatch[1] : Math.random()}`,
      name: cpo,
      cpo,
      address: "",
      postal_code: "",
      city: "",
      country: "SE",
      lat,
      lon,
      max_kw: bestPower,
      status: "unknown",
      connectors: [...new Set(connectors.map((c) => c.plug).filter(Boolean))],
      evse_ids: [],
      provider: "se-trafficdata",
      source: "trafficdata.se (Eco‑Movement DATEX‑II XML)",
    });
  }

  return { chargers, retained: {} };
}
