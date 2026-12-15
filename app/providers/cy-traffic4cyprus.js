/**
 * Cyprus provider – Traffic4Cyprus EV charger XML feed.
 *
 * The public XML is available at:
 *   https://fixcyprus.cy/gnosis/open/api/nap/datasets/electric_vehicle_chargers/
 * It follows the DATEX‑II schema (similar to the Slovak and Swedish feeds).
 * This lightweight parser extracts the essential fields and returns them in the
 * common charger format.
 */

import { fetchWithRetry } from "../httputil.js";

const XML_URL = "https://fixcyprus.cy/gnosis/open/api/nap/datasets/electric_vehicle_chargers/";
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
    console.warn(`CY provider: unable to fetch XML (${r.status})`);
    return { chargers: [], retained: {} };
  }
  const xml = await r.text();

  const chargers = [];
  const stationRegex = /<egi:energyInfrastructureStation[^>]*>([\s\S]*?)<\/egi:energyInfrastructureStation>/g;
  for (const m of xml.matchAll(stationRegex)) {
    const block = m[0];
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
    const connRegex = /<egi:connectorType>([^<]+)<\/egi:connectorType>\s*<egi:maxPowerAtSocket>(\d+)<\/egi:maxPowerAtSocket>/g;
    for (const cm of block.matchAll(connRegex)) {
      const plug = CONNECTOR_TO_PLUG[cm[1]] || null;
      let kw = Number(cm[2]);
      if (kw > MAX_PLAUSIBLE_KW) kw = 0;
      connectors.push({ plug, kw });
      if (plug && plug !== "type2" && plug !== "type1") {
        dc = true;
        if (kw > bestPower) bestPower = kw;
      }
    }
    if (!dc || bestPower < 300) continue;

    chargers.push({
      id: `cy:${idMatch ? idMatch[1] : Math.random()}`,
      name: cpo,
      cpo,
      address: "",
      postal_code: "",
      city: "",
      country: "CY",
      lat,
      lon,
      max_kw: bestPower,
      status: "unknown",
      connectors: [...new Set(connectors.map(c => c.plug).filter(Boolean))],
      evse_ids: [],
      provider: "cy-traffic4cyprus",
      source: "traffic4cyprus (DATEX‑II XML)",
    });
  }

  return { chargers, retained: {} };
}
