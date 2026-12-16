/**
 * Greece provider — source: the national e-mobility infrastructure register
 * Μ.Υ.Φ.Α.Η. (Ministry of Infrastructure & Transport), published as an open
 * CKAN dataset on data.gov.gr:
 *   package "dimosios-prosvasima-simeia-fortisis"
 *     (Δημόσια προσβάσιμα σημεία φόρτισης — public charging points)
 *
 * The data resource URL is public but is a time-signed Azure blob behind a
 * 302; it is resolved at every fetch via the CKAN catalogue (the blob token
 * expires, so we re-resolve each refresh):
 *   GET https://data.gov.gr/api/3/action/package_show?id=dimosios-prosvasima-simeia-fortisis
 *   -> resources[0].url  (…/download/gr.idro.static.data.latest.json)
 * No key, no auth — one lookup + one JSON GET per refresh.
 *
 * The file (~29 MB) is OCPI 2.2-style JSON: { Locations:[…], status }.
 * It may carry a UTF-8 BOM and (occasionally) a stray backtick that breaks
 * strict parsing, so both are stripped before JSON.parse.
 *
 * Record shape (verified 2026-12-16):
 *   Location { country_code, party_id, id, name, address, city, postal_code,
 *     coordinates:{latitude,longitude}, operator:{name}, evses:[
 *       { status, connectors:[ { standard, power_type, max_electric_power } ] } ] }
 *
 * `power_type` "DC" is DC; `max_electric_power` is in WATTS; `standard`
 * IEC_62196_T2_COMBO (CCS2) / CHADEMO are DC, IEC_62196_T2 / DOMESTIC_F are
 * AC. We keep a location only if it has at least one DC connector ≥; max_kw
 * is the strongest DC connector, connectors list the DC standards seen. The
 * ≥300 kW filter is applied by the merge layer, not here.
 *
 * Country ownership: GR (see merge.js).
 */

import { fetchWithRetry } from "../httputil.js";

const CKAN_URL =
  process.env.GR_YPFAHI_CKAN_URL ||
  "https://data.gov.gr/api/3/action/package_show?id=dimosios-prosvasima-simeia-fortisis";
// Last known good resource, used only if the catalogue lookup fails.
const FALLBACK_JSON_URL =
  "https://data.gov.gr/dataset/7293d8cd-c2a9-41a8-ba01-0678806aaa56/resource/41c9b9c4-72cc-47d6-ae43-7fc014a48bb1/download/gr.idro.static.data.latest.json";
const FETCH_TIMEOUT_MS = 180_000;
// Above this (kW) a value is a data error. Real-world maximums are < 1 MW.
const MAX_PLAUSIBLE_KW = 3000;

// OCPI connector standard -> our plug vocabulary (DC standards only).
const STANDARD_TO_PLUG = {
  IEC_62196_T2_COMBO: "ccs2",
  CHADEMO: "chademo",
};

// OCPI EVSE status -> canonical UI status.
const STATUS_MAP = {
  AVAILABLE: "available",
  CHARGING: "charging",
  OUTOFORDER: "unavailable",
  INOPERATIVE: "unavailable",
  BLOCKED: "unavailable",
  RESERVED: "reserved",
  UNKNOWN: "unknown",
};

/** @returns {Promise<{url: string, publishedAt: (string|null)}>} the live JSON
 *  resource URL and, when the CKAN record carries a modification stamp, the
 *  dataset's last-modified time. */
async function resolveJsonUrl() {
  try {
    const r = await fetchWithRetry(CKAN_URL, {
      headers: { accept: "application/json", "user-agent": "charge-map/0.1" },
      timeoutMs: 60_000,
      tries: 2,
    });
    if (!r.ok) return { url: FALLBACK_JSON_URL, publishedAt: null };
    const body = await r.json();
    const url = body?.result?.resources?.[0]?.url;
    const publishedAt = body?.result?.metadata_modified || null;
    return { url: url || FALLBACK_JSON_URL, publishedAt };
  } catch {
    return { url: FALLBACK_JSON_URL, publishedAt: null };
  }
}

function bestStatus(statuses) {
  if (statuses.includes("available")) return "available";
  if (statuses.includes("charging")) return "charging";
  if (statuses.includes("unavailable")) return "unavailable";
  if (statuses.includes("reserved")) return "reserved";
  return "unknown";
}

/**
 * @param {Object} opts
 * @param {Object} opts.retained  unused; the snapshot is complete per fetch
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load() {
  const { url: jsonUrl, publishedAt } = await resolveJsonUrl();
  const r = await fetchWithRetry(jsonUrl, {
    headers: { accept: "application/json,*/*", "user-agent": "charge-map/0.1" },
    timeoutMs: FETCH_TIMEOUT_MS,
    onRetry: (s, w) => console.log(`gr-ypfahi: retry after ${s} in ${w} ms`),
  });
  if (!r.ok) throw new Error(`GET ${jsonUrl} -> ${r.status}`);
  // Strip a UTF-8 BOM and any stray backticks (one is known to appear) that
  // would otherwise break strict JSON.parse.
  let text = await r.text();
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = JSON.parse(text.replace(/`/g, ""));
  }
  const locations = data?.Locations;
  if (!Array.isArray(locations) || !locations.length) {
    throw new Error("Μ.Υ.Φ.Α.Η. register: no Locations found");
  }

  const chargers = [];
  for (const l of locations) {
    const lat = Number(l?.coordinates?.latitude);
    const lon = Number(l?.coordinates?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const connectors = new Set();
    const evses = [];
    const statuses = [];
    let best = 0;
    for (const e of l.evses || []) {
      for (const c of e.connectors || []) {
        if (String(c.power_type || "").toUpperCase() !== "DC") continue;
        const plug = STANDARD_TO_PLUG[c.standard];
        if (!plug) continue;
        // Watts -> kW; a corrupt (>3 MW) reading is dropped, not trusted.
        const kw = Math.round(Number(c.max_electric_power) / 1000);
        if (!Number.isFinite(kw) || kw > MAX_PLAUSIBLE_KW) continue;
        if (kw > best) best = kw;
        connectors.add(plug);
        if (e.uid) evses.push(e.uid);
      }
      statuses.push(STATUS_MAP[e.status] || "unknown");
    }
    if (!best) continue; // no DC connector -> not for this map

    const cpo = l.operator?.name || l.party_id || "unknown";
    chargers.push({
      id: `gr:ypfahi:${l.id}`,
      name: l.name || cpo,
      cpo,
      address: l.address || "",
      postal_code: l.postal_code || "",
      city: l.city || "",
      country: "GR",
      lat,
      lon,
      max_kw: best,
      status: bestStatus(statuses),
      connectors: [...connectors],
      evse_ids: evses.slice(0, 16),
      provider: "gr-ypfahi",
      source: "data.gov.gr (Μ.Υ.Φ.Α.Η. e-mobility register)",
    });
  }
  if (!chargers.length) throw new Error("Μ.Υ.Φ.Α.Η. register parsed empty");

  return { chargers, publishedAt, retained: {} };
}
