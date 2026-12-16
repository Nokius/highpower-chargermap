/**
 * Cyprus provider — Traffic4Cyprus EV charger XML feed.
 *
 * Public endpoint (no auth, no key, one GET):
 *   https://fixcyprus.cy/gnosis/open/api/nap/datasets/electric_vehicle_chargers/
 *
 * XML structure (DATEX II, ~171 charging points / ~386 KB, verified
 * 2026-12-15). The ei:* namespace differs from the Swedish/Swiss feeds:
 *   d2LogicalModel > ei:energyInfrastructureTable
 *     └─ ei:chargingPoints
 *          └─ ei:chargingPoint
 *               <chargingPointIdentification>name</chargingPointIdentification>
 *               <ei:chargingPointOperator>Petrolina (Holdings) Public Ltd.</ei:chargingPointOperator>
 *               <location><pointByCoordinates><pointCoordinates>
 *                 <latitude>…</latitude><longitude>…</longitude>   (plain tags)
 *               <ei:maximumPower>300</ei:maximumPower>             ← KILOwatts
 *               <ei:powerType>dc|ac</ei:powerType>
 *               <connectorTypes><connectorType>comboType2</connectorType>…</connectorTypes>
 *
 * Country ownership: CY (see merge.js).
 */

import { fetchWithRetry } from "../httputil.js";

const XML_URL =
  process.env.CY_TRAFFIC4CYPRUS_URL ||
  "https://fixcyprus.cy/gnosis/open/api/nap/datasets/electric_vehicle_chargers/";
const FETCH_TIMEOUT_MS = 120_000;
// Above this (kW) a value is a data error. Real-world maximums are < 1 MW.
const MAX_PLAUSIBLE_KW = 3000;

// Machine codes used in this feed -> our plug vocabulary.
const TYPE_TO_PLUG = {
  combotype2: "ccs2",
  combo2: "ccs2",
  type2: "type2",
  type1: "type1",
  chademo: "chademo",
  t1: "type1",
};

const STATUS_MAP = {
  operational: "available",
  outofservice: "unavailable",
  out_of_service: "unavailable",
  suspended: "unavailable",
  unknown: "unknown",
};

/** @returns {Promise<{chargers: Array, retained: Object}>} */
export async function load() {
  const r = await fetchWithRetry(XML_URL, {
    headers: { accept: "application/xml,*/*", "user-agent": "charge-map/0.1" },
    timeoutMs: FETCH_TIMEOUT_MS,
    onRetry: (s, w) => console.log(`cy-traffic4cyprus: retry after ${s} in ${w} ms`),
  });
  if (!r.ok) throw new Error(`GET ${XML_URL} -> ${r.status}`);
  const xml = await r.text();
  if (!xml.includes("chargingPoint")) throw new Error("CY XML: no charging points found");

  const chargers = [];
  for (const pm of xml.matchAll(/<ei:chargingPoint>([\s\S]*?)<\/ei:chargingPoint>/g)) {
    const p = pm[1];

    const latMatch = /<latitude>([^<]+)<\/latitude>/.exec(p);
    const lonMatch = /<longitude>([^<]+)<\/longitude>/.exec(p);
    if (!latMatch || !lonMatch) continue;
    const lat = Number(latMatch[1]);
    const lon = Number(lonMatch[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const name = /<chargingPointIdentification>([^<]+)<\/chargingPointIdentification>/.exec(p)?.[1]?.trim() || "";
    const cpo = /<ei:chargingPointOperator>([^<]+)<\/ei:chargingPointOperator>/.exec(p)?.[1]?.trim() || name || "unknown";

    const powerType = /<ei:powerType>([^<]+)<\/ei:powerType>/i.exec(p)?.[1]?.trim().toLowerCase();
    const maxKwRaw = /<ei:maximumPower>([^<]+)<\/ei:maximumPower>/i.exec(p)?.[1] || "";
    let maxKw = Number(maxKwRaw);
    if (!Number.isFinite(maxKw)) maxKw = 0;
    if (maxKw > MAX_PLAUSIBLE_KW) maxKw = 0; // corrupt value -> unknown

    const connectors = new Set();
    for (const cm of p.matchAll(/<connectorType>([^<]+)<\/connectorType>/g)) {
      const plug = TYPE_TO_PLUG[cm[1].trim().toLowerCase()] || cm[1].trim().toLowerCase();
      if (plug) connectors.add(plug);
    }

    // DC sites only: powerType says dc, or a DC-type connector is present.
    const hasDcConnector = connectors.has("ccs2") || connectors.has("chademo");
    if (powerType ? powerType !== "dc" : !hasDcConnector) continue;
    if (!maxKw) continue; // unknown power -> excluded from the dataset

    const statusRaw = /<chargingPointStatus>\s*<value>([^<]+)<\/value>/i.exec(p)?.[1]?.trim().toLowerCase() || "";
    const status = STATUS_MAP[statusRaw] || "unknown";
    const address = /<chargingPointAddress>\s*<value>([^<]+)<\/value>/.exec(p)?.[1]?.trim() || "";

    chargers.push({
      id: `cy:traffic4:${Math.abs(hashCode(p.slice(0, 200)))}`,
      name: name || cpo,
      cpo,
      address,
      postal_code: "",
      city: "",
      country: "CY",
      lat,
      lon,
      max_kw: maxKw,
      status,
      connectors: [...connectors],
      evse_ids: [],
      provider: "cy-traffic4cyprus",
      source: "Traffic4Cyprus (fixcyprus.cy)",
    });
  }

  return { chargers, retained: {} };
}

/** Tiny deterministic string hash (ids are stable across refreshes). */
function hashCode(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return h;
}
