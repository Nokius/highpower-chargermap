/**
 * Sweden provider — TrafficData.SE, dataset "Public charging infrastructure
 * — (DATEX II, AFIR) from Eco-Movement".
 *
 * The actual XML resource URL is public but its token rotates; it is
 * resolved at every fetch via the CKAN catalogue:
 *   GET https://trafficdata.se/api/3/action/package_show?id=public-charging-infrastructure-datex-ii-afir-from-eco-movement
 *   -> resources[0].url  (…/api/nap/datexii/locations?token=…)
 * No key, no auth — one lookup + one XML GET per refresh.
 *
 * XML structure (DATEX II, ~678 sites / ~3.8 MB, verified 2026-12-15):
 *   d2:payload > egi:energyInfrastructureTable
 *     └─ egi:energyInfrastructureSite        (name, coordinates, operator —
 *        the coordinates live on the SITE, not the station)
 *          └─ egi:energyInfrastructureStation   (id is always "1" — useless)
 *               └─ egi:refillPoint (fac:externalIdentifier like SE*VAT*E10282)
 *                    └─ egi:connector
 *                         <egi:connectorType>iec62196T2COMBO|chademo|iec62196T2…</egi:connectorType>
 *                         <egi:chargingMode>mode3AC3p|mode4DC…</egi:chargingMode>
 *                         <egi:maxPowerAtSocket>120000</egi:maxPowerAtSocket>  ← WATTS
 * Operator (CPO): fac:operator > fac:name > com:values > com:value.
 *
 * Country ownership: SE (see merge.js).
 */

import { fetchWithRetry } from "../httputil.js";

const CKAN_URL =
  process.env.SE_TRAFFICDATA_CKAN_URL ||
  "https://trafficdata.se/api/3/action/package_show?id=public-charging-infrastructure-datex-ii-afir-from-eco-movement";
// The resource URL (including its rotating token) comes from the catalogue
// lookup only. A token must never be committed as a "known good" fallback:
// a committed rotating token is a committed secret, and a stale one is just
// dead weight. If the catalogue is unreachable we throw, and the server's
// stale-cache path serves the last good data (the standard failure mode).
const FETCH_TIMEOUT_MS = 120_000;
// Above this (kW) a value is a data error. Real-world maximums are < 1 MW.
const MAX_PLAUSIBLE_KW = 3000;

// Machine codes used in this feed -> our plug vocabulary.
const TYPE_TO_PLUG = {
  iec62196t2combo: "ccs2",
  iec62196t2: "type2",
  iec62196t1: "type1",
  chademo: "chademo",
  tesla: "tesla",
};

/** @returns {Promise<string>} the live XML resource URL. */
async function resolveXmlUrl() {
  const r = await fetchWithRetry(CKAN_URL, {
    headers: { accept: "application/json", "user-agent": "charge-map/0.1" },
    timeoutMs: 60_000,
    tries: 2,
  });
  if (!r.ok) throw new Error(`SE catalogue lookup failed (HTTP ${r.status}); refusing to fetch without a resolved resource URL`);
  const body = await r.json();
  const url = body?.result?.resources?.[0]?.url;
  if (!url) throw new Error("SE catalogue returned no resource URL");
  return url;
}

function firstComValue(block, tag) {
  // e.g. <fac:name><com:values><com:value lang="en">X</com:value>…
  const m = new RegExp(`<${tag}>[\\s\\S]*?<com:value[^>]*>([^<]+)</com:value>`).exec(block);
  return m ? m[1].trim() : "";
}

/** @returns {Promise<{chargers: Array, retained: Object}>} */
export async function load() {
  const xmlUrl = await resolveXmlUrl();
  const r = await fetchWithRetry(xmlUrl, {
    headers: { accept: "application/xml,*/*", "user-agent": "charge-map/0.1" },
    timeoutMs: FETCH_TIMEOUT_MS,
    onRetry: (s, w) => console.log(`se-trafficdata: retry after ${s} in ${w} ms`),
  });
  if (!r.ok) throw new Error(`GET ${xmlUrl} -> ${r.status}`);
  const xmlText = await r.text();
  if (!xmlText.includes("energyInfrastructureSite")) throw new Error("SE XML: no sites found");

  const chargers = [];
  for (const sm of xmlText.matchAll(/<egi:energyInfrastructureSite\b[^>]*>[\s\S]*?<\/egi:energyInfrastructureSite>/g)) {
    const site = sm[0];

    // Coordinates live on the site element.
    const latMatch = /<loc:latitude>([^<]+)<\/loc:latitude>/.exec(site);
    const lonMatch = /<loc:longitude>([^<]+)<\/loc:longitude>/.exec(site);
    if (!latMatch || !lonMatch) continue;
    const lat = Number(latMatch[1]);
    const lon = Number(lonMatch[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const siteName = firstComValue(site, "fac:name");
    const cpo =
      (site.match(/<fac:operator[\s\S]*?<\/fac:operator>/)?.[1] || "")
        ? firstComValue(site.match(/<fac:operator[\s\S]*?<\/fac:operator>/)[1])
        : "";
    const cpoName = cpo || siteName.split(",")[0].trim() || "unknown";

    // Flatten all connectors of the site (it may hold several stations).
    const connectors = new Set();
    const evses = [];
    let best = 0;
    for (const cm of site.matchAll(/<egi:connectorType>([^<]+)<\/egi:connectorType>\s*<egi:chargingMode>[^<]*<\/egi:chargingMode>\s*<egi:maxPowerAtSocket>(\d+)<\/egi:maxPowerAtSocket>/g)) {
      const [, type, watts] = cm;
      const plug = TYPE_TO_PLUG[type.toLowerCase()] || (type ? type.toLowerCase() : null);
      // Watts -> kW; a corrupt (>3 MW) reading is dropped, not trusted.
      const kw = Math.round(Number(watts) / 1000);
      if (kw > MAX_PLAUSIBLE_KW) continue;
      if (plug) connectors.add(plug);
      if (plug && plug !== "type2" && plug !== "type1") {
        if (kw > best) best = kw;
      }
    }
    for (const em of site.matchAll(/<fac:externalIdentifier>([^<]+)<\/fac:externalIdentifier>/g)) {
      evses.push(em[1].trim());
    }
    if (!best) continue; // no DC power found -> not for this map

    chargers.push({
      id: `se:trafficdata:${site.match(/id="([^"]+)"/)?.[1] || Math.random().toString(36).slice(2)}`,
      name: siteName || cpoName,
      cpo: cpoName,
      address: "",
      postal_code: "",
      city: (/<locx:city>([^<]+)<\/locx:city>/.exec(site) || [])[1] || "",
      country: "SE",
      lat,
      lon,
      max_kw: best,
      status: "unknown", // table publication carries no live availability
      connectors: [...connectors],
      evse_ids: evses,
      provider: "se-trafficdata",
      source: "TrafficData.SE (Eco-Movement DATEX-II)",
    });
  }
  if (!chargers.length) throw new Error("SE XML parsed empty");

  return { chargers, retained: {} };
}
