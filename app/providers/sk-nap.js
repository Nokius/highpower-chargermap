/**
 * Slovakia provider – NAP (National Access Point) for charging & refuelling stations.
 *
 * The NAP portal (https://nap.si/en/datasets) lists datasets under the category
 * "Charging & Refuelling stations".  The actual dataset URL can be obtained from
 * the page's JSON API (the page loads a list of resources via a GET request to
 * `https://nap.si/api/v1/datasets?category=charging%20refuelling`).
 *
 * This module implements a minimal loader that:
 *   1. Queries the NAP API for datasets in the "charging" category.
 *   2. Finds a dataset providing a DATEX II (or similar) file – we assume the
 *      first result is the correct one.
 *   3. Downloads the file (CSV, XML or JSON) and parses it into the common
 *      charger format used by the rest of the app.
 *
 * If the API changes or no usable dataset is found, the function returns an
 * empty list so the rest of the pipeline continues gracefully.
 */

import { fetchWithRetry } from "../httputil.js";

// Helper: crude DATEX‑II XML parser that extracts charger information.
function parseDatex2(xmlText) {
  // Very lightweight extraction – we only need: id, name, address, city,
  // country (SK), latitude, longitude, max_kw, connectors, provider.
  // A full DATEX‑II parser is out of scope; implement a simple regex‑based
  // extraction for the fields we care about.
  const chargers = [];
  const siteRegex = /<Site>([\s\S]*?)<\/Site>/gi;
  let match;
  while ((match = siteRegex.exec(xmlText)) !== null) {
    const site = match[1];
    const id = /<siteIdentification>([\s\S]*?)<\/siteIdentification>/i.exec(site)?.[1]?.trim();
    const name = /<siteName>([\s\S]*?)<\/siteName>/i.exec(site)?.[1]?.trim();
    const address = /<siteAddress>([\s\S]*?)<\/siteAddress>/i.exec(site)?.[1]?.trim();
    const city = /<siteNameCity>([\s\S]*?)<\/siteNameCity>/i.exec(site)?.[1]?.trim();
    const lat = parseFloat(/<latitude>([\d.+-]+)<\/latitude>/i.exec(site)?.[1]);
    const lon = parseFloat(/<longitude>([\d.+-]+)<\/longitude>/i.exec(site)?.[1]);
    const power = parseFloat(/<maximumPower>([\d.+-]+)<\/maximumPower>/i.exec(site)?.[1]);
    // Connector types are not always present – fallback to an empty array.
    const connectors = [];
    const connMatches = [...site.matchAll(/<connectorType>([\s\S]*?)<\/connectorType>/gi)];
    for (const cm of connMatches) connectors.push(cm[1].trim().toLowerCase());
    if (!id || !lat || !lon) continue;
    chargers.push({
      id,
      name: name || "",
      cpo: "NATURAL Slovakia", // placeholder – real operator info may be in the dataset
      address: address || "",
      postal_code: "",
      city: city || "",
      country: "SK",
      lat,
      lon,
      max_kw: isNaN(power) ? 0 : power,
      status: "unknown",
      connectors,
      evse_ids: [],
      provider: "sk-nap",
      source: "nap.si",
    });
  }
  return chargers;
}

/** @returns {Promise<{chargers: Array, retained: Object}>} */
export async function load() {
  // Step 1 – request dataset list (category=charging) – the API is public.
  const listResp = await fetchWithRetry(
    "https://nap.si/api/v1/datasets?category=charging%20refuelling",
    { timeoutMs: 15000 },
  );
  if (!listResp.ok) throw new Error(`NAP list fetch -> ${listResp.status}`);
  const listJson = await listResp.json();
  // Find a dataset that provides a "fileUrl" (CSV/XML) – we take the first.
  const entry = (listJson?.data || []).find((d) => d.fileUrl);
  if (!entry) {
    console.warn("SK NAP: no dataset with fileUrl found – returning empty list");
    return { chargers: [], retained: {} };
  }
  const fileResp = await fetchWithRetry(entry.fileUrl, { timeoutMs: 30000 });
  if (!fileResp.ok) throw new Error(`NAP dataset fetch -> ${fileResp.status}`);
  const contentType = fileResp.headers.get("content-type") || "";
  let chargers = [];
  if (contentType.includes("xml")) {
    const txt = await fileResp.text();
    chargers = parseDatex2(txt);
  } else if (contentType.includes("csv")) {
    // Simple CSV fallback – we only extract columns we recognise.
    const txt = await fileResp.text();
    const rows = txt.split(/\r?\n/).filter(Boolean);
    const header = rows[0].split(",").map((h) => h.trim().toLowerCase());
    const idx = {
      id: header.indexOf("id"),
      name: header.indexOf("name"),
      lat: header.indexOf("latitude"),
      lon: header.indexOf("longitude"),
      power: header.indexOf("max_power_kw"),
    };
    for (let i = 1; i < rows.length; i++) {
      const cols = rows[i].split(",");
      const lat = parseFloat(cols[idx.lat]);
      const lon = parseFloat(cols[idx.lon]);
      if (isNaN(lat) || isNaN(lon)) continue;
      chargers.push({
        id: cols[idx.id] || `sk-${i}`,
        name: cols[idx.name] || "",
        cpo: "NATURAL Slovakia",
        address: "",
        postal_code: "",
        city: "",
        country: "SK",
        lat,
        lon,
        max_kw: parseFloat(cols[idx.power]) || 0,
        status: "unknown",
        connectors: [],
        evse_ids: [],
        provider: "sk-nap",
        source: "nap.si",
      });
    }
  } else {
    console.warn(`SK NAP: unsupported content-type ${contentType}`);
  }
  return { chargers, retained: {} };
}
