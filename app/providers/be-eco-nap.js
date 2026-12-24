/**
 * Belgium (BE) provider — the Belgian NAP, served by Eco-Movement.
 *
 *   Endpoint:  https://nap-be.eco-movement.com/datex2/v1/locations
 *   Auth:      Authorization: Bearer <BE_ECO_MOVEMENT_TOKEN>   (free, on request —
 *              support@eco-movement.com). The direct token for the AFIR Article 20
 *              endpoint published for Belgium's NAP, transportdata.be.
 *   Format:    DATEX II v3, "AFIR Energy Infrastructure" (AEGI) profile, JSON.
 *              Identical API family to the Danish NAP (dk-danish-nap.js).
 *   Pages:     1,000 sites per page; follow the `Link: <url>; rel="next"` header
 *              (or ?offset= in steps of 1000) until a page has no rel="next".
 *              ⚠️ a single call returns ONLY the first page (~6% of BE) and says
 *              nothing about it being partial — always paginate (the docs warn
 *              about this twice). ~16,678 sites / 17 pages as of 2026-08.
 *
 *   Why this replaced road.io: the old be-roadio OCPI snapshot (transportdata.be,
 *   served by road.io) carries mostly AC workplace chargers and only ~33 DC ≥300 kW
 *   sites. The AFIR NAP is the complete register — static infrastructure plus each
 *   EVSE's live status and ad-hoc price — and is where the rapid-charge CPOs
 *   (Allego, E-Flux, …) live. CC BY 4.0.
 *
 *   Each page carries TWO publications, paginated together and aligned by idG:
 *     aegiEnergyInfrastructureTablePublication   — static (site/station/EVSE,
 *                                                    power, connectors, operator)
 *     aegiEnergyInfrastructureStatusPublication  — live EVSE status + ad-hoc price
 *
 *   AEGI LEAF FIELDS (same paths confirmed for the Danish NAP 2026-12-23):
 *     operator   site.energyDistributor.afacAnOrganisation.name.values[0].value
 *     site name  site.brand.values[0].value
 *     lat/lon    site.entrance[0].locAreaLocation.coordinatesForDisplay.{latitude,longitude}
 *     address    site.entrance[0].…locLocationExtensionG.FacilityLocation.address
 *     power      aegiElectricChargingPoint.availableChargingPower[]  (watts, e.g. [400000])
 *     dc/ac      aegiElectricChargingPoint.currentType.value          ("dc"/"ac")
 *     connector  aegiElectricChargingPoint.connector[].connectorType.value
 *     status     aegiElectricChargingPointStatus.status.value         (available/charging/…)
 *   The accessors below read these directly; if Eco-Movement ever renames a field
 *   on the BE API, the first pull maps 0 chargers and load() dumps a raw sample
 *   site so the fix is a one-place edit.
 *
 *   Country ownership: BE (see merge.js). Live tier — the endpoint serves current
 *   EVSE status, so it refreshes on the 6-hourly live schedule.
 */

import { fetchWithRetry } from "../httputil.js";

const BASE_URL =
  process.env.BE_NAP_BASE_URL || "https://nap-be.eco-movement.com";
const PAGE_SIZE = 1000;
const FETCH_TIMEOUT_MS = 90_000;

// Read the token (environment only). "" when unset -> the provider contributes
// no BE markers and the rest of the dataset runs normally (see API_KEYS.md).
// The __FILL_IN_…__ placeholder counts as "unset" so a freshly-cloned .env
// doesn't 401 on every sync — the provider goes live the moment a real token
// replaces it.
export function readToken() {
  const t = (
    (process.env.BE_ECO_MOVEMENT_TOKEN ||
      process.env.BE_NAP_TOKEN ||
      "").trim()
  );
  return t.startsWith("__") && t.endsWith("__") ? "" : t;
}

/**
 * AEGI leaf field accessors (same confirmed paths as the Danish NAP). Each
 * returns the value or undefined, so a missing field degrades gracefully rather
 * than throwing.
 */
// A localised {values:[{lang,value}]} string array -> the first value.
function firstLocalised(values) {
  return values?.[0]?.value ?? undefined;
}
// energyInfrastructureSite -> operator (CPO) name.
function operatorName(site) {
  return firstLocalised(
    site?.energyDistributor?.afacAnOrganisation?.name?.values,
  ) ?? "unknown";
}
// energyInfrastructureSite -> human site name (brand).
function siteName(site) {
  return firstLocalised(site?.brand?.values) ?? undefined;
}
// energyInfrastructureSite -> a geographic point (first entrance).
function coordinates(site) {
  const cd = site?.entrance?.[0]?.locAreaLocation?.coordinatesForDisplay;
  const lat = Number(cd?.latitude);
  const lon = Number(cd?.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) {
    return { lat, lon };
  }
  return null;
}
// energyInfrastructureSite -> free-text address (best effort).
function addressOf(site) {
  const a = site?.entrance?.[0]?.locAreaLocation?.locLocationExtensionG?.FacilityLocation?.address;
  if (!a) return "";
  const city = firstLocalised(a.city?.values) ?? "";
  const line = a.addressLine?.[0]?.text?.values ? firstLocalised(a.addressLine[0].text.values) : "";
  return [line, city, a.postcode].filter(Boolean).join(", ");
}

// status.value (AEGI) -> our canonical charger status.
const AEGI_TO_STATUS = {
  available: "available",
  charging: "charging",
  outOfOrder: "faulted",
  blocked: "unavailable",
  inoperative: "unavailable",
  unknown: "unknown",
};

// AEGI connectorType.value (lower-case, e.g. "iec62196T2COMBO") -> our plug name.
const PLUG_NAMES = {
  IEC62196T2COMBO: "ccs2",
  IEC62196T1COMBO: "ccs1",
  IEC62196T2: "type2",
  IEC62196T1: "type1",
  CHADEMO: "chademo",
  TESLAS: "tesla_s",
  TESLAR: "tesla_r",
};

/** Walk the status publication into a Map evseIdG -> canonical status. */
function statusIndex(page) {
  const out = new Map();
  const sites = page?.aegiEnergyInfrastructureStatusPublication
    ?.energyInfrastructureSiteStatus || [];
  for (const site of sites) {
    for (const st of site.energyInfrastructureStationStatus || []) {
      for (const rp of st.refillPointStatus || []) {
        const cs = rp.aegiElectricChargingPointStatus || {};
        const id = cs.reference?.idG;
        const val = cs.status?.value;
        if (id) out.set(id, AEGI_TO_STATUS[val] || "unknown");
      }
    }
  }
  return out;
}

/** Walk the static publication, emitting one charger per site (one marker per
 *  location, max power / best status across the site's EVSEs). */
function chargersFromPage(page, statusMap) {
  const out = [];
  const tables = page?.aegiEnergyInfrastructureTablePublication
    ?.energyInfrastructureTable || [];
  for (const table of tables) {
    for (const site of table.energyInfrastructureSite || []) {
      const coords = coordinates(site);
      if (!coords) continue; // no usable position -> drop (never map to 0,0)
      const operator = operatorName(site);

      // Gather the site's EVSEs (they may sit on one or more stations).
      // Only DC EVSEs count toward the marker's power/connectors: this is a
      // DC-only map, and skipping AC keeps max_kw honest.
      let maxKw = 0;
      const connectors = new Set();
      const statuses = [];
      const evseIds = [];
      for (const station of site.energyInfrastructureStation || []) {
        for (const rp of station.refillPoint || []) {
          const ev = rp.aegiElectricChargingPoint;
          if (!ev) continue;
          const id = ev.idG;
          if (id) evseIds.push(id);
          const dc = ev.currentType?.value === "dc";
          if (id && statusMap.has(id)) statuses.push(statusMap.get(id));
          for (const c of ev.connector || []) {
            const type = c.connectorType?.value;
            if (!type) continue;
            const pl = PLUG_NAMES[String(type).toUpperCase()] || String(type).toLowerCase();
            connectors.add(pl);
          }
          // Power: availableChargingPower[] is in WATTs (e.g. [400000] = 400 kW).
          // Take the EVSE's max; only DC EVSEs raise the marker's max_kw.
          for (const w of ev.availableChargingPower || []) {
            const powerW = Number(w);
            if (!Number.isFinite(powerW) || powerW <= 0 || powerW > 3_000_000) continue;
            const kw = powerW / 1000;
            if (dc && kw > maxKw) maxKw = kw;
          }
        }
      }
      if (!evseIds.length || maxKw === 0) continue; // no DC power -> not our dataset

      const best =
        statuses.includes("available") ? "available"
        : statuses.includes("charging") ? "charging"
        : statuses.includes("faulted") ? "faulted"
        : statuses.includes("unavailable") ? "unavailable"
        : statuses[0] || "unknown";

      out.push({
        id: `be:nap:${site.idG || site.id}`,
        name: siteName(site) || operator,
        cpo: operator,
        address: addressOf(site),
        postal_code: "",
        city: "",
        country: "BE",
        lat: coords.lat,
        lon: coords.lon,
        max_kw: maxKw,
        status: best,
        connectors: [...connectors],
        evse_ids: evseIds,
        provider: "be-eco-nap",
        source: "Eco-Movement Belgian NAP (nap-be.eco-movement.com)",
      });
    }
  }
  return out;
}

const AUTH_HEADERS = { accept: "application/json" };
function auth(token) {
  return { ...AUTH_HEADERS, authorization: `Bearer ${token}` };
}

/** Fetch one page at the given URL. Returns { json, nextUrl } (nextUrl is null
 *  when the page has no rel="next" — i.e. it is the last page). */
async function fetchPage(url, token) {
  const res = await fetchWithRetry(url, { headers: auth(token), timeoutMs: FETCH_TIMEOUT_MS, tries: 3 });
  if (res.status === 401) throw new Error("BE NAP 401 (bad/missing token)");
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  const json = await res.json();
  return { json, nextUrl: nextFromLink(res.headers.get("link")) };
}

/** Parse the `Link` header -> the rel="next" URL, or null when absent. */
function nextFromLink(link) {
  if (!link || !/rel=["']?next["']?/i.test(link)) return null;
  const m = /<([^>]+)>/.exec(link);
  return m ? m[1] : null;
}

/**
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load() {
  const token = readToken();
  if (!token) {
    // No token configured: report a FAILURE rather than returning a successful
    // empty pull — a success with 0 chargers would replace the last-good Belgian
    // markers on the next sync, while a failed owner re-serves its last-good data
    // (the sync layer's per-provider fallback). BE shows no fresh data until a
    // real token replaces the placeholder (see API_KEYS.md), but never vanishes.
    throw new Error("no BE_ECO_MOVEMENT_TOKEN set (placeholder or empty)");
  }

  const chargers = [];
  const seen = new Set();
  let url = `${BASE_URL}/datex2/v1/locations?limit=${PAGE_SIZE}&offset=0`;
  let offset = 0;
  let pages = 0;
  let siteCount = 0;
  let json = null; // last page, retained so the 0-charge sample dump can inspect it

  // Paginate to the end. Prefer the rel="next" Link header (the docs' primary
  // mechanism); if a page advertises none but is a full page, fall back to
  // stepping ?offset= by the page size. A short or empty page ends the run, so
  // a misbehaving server can't loop forever. The docs are explicit that a single
  // call returns ONLY the first page and looks complete — so this always walks
  // to the end regardless of which mechanism the server uses.
  for (;;) {
    const r = await fetchPage(url, token);
    json = r.json;
    const nextUrl = r.nextUrl;
    pages++;

    const tables = json?.aegiEnergyInfrastructureTablePublication
      ?.energyInfrastructureTable || [];
    let pageSites = 0;
    for (const t of tables) pageSites += (t.energyInfrastructureSite || []).length;
    siteCount += pageSites;

    const statusMap = statusIndex(json);
    for (const c of chargersFromPage(json, statusMap)) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      chargers.push(c);
    }

    // Decide the next page (or stop).
    if (pageSites < PAGE_SIZE) break; // short or empty page — done
    if (nextUrl) url = nextUrl;
    else { offset += PAGE_SIZE; url = `${BASE_URL}/datex2/v1/locations?limit=${PAGE_SIZE}&offset=${offset}`; }
  }

  if (siteCount > 0 && chargers.length === 0) {
    // The AEGI spine parsed (we saw sites) but the leaf accessors produced no
    // usable chargers — almost certainly a field-path mismatch. Dump a raw slice
    // of the last page so the accessors above can be corrected without re-fetching.
    const tbl =
      json?.aegiEnergyInfrastructureTablePublication?.energyInfrastructureTable?.[0];
    const sample = tbl?.energyInfrastructureSite?.[0] ?? tbl ?? json ?? {};
    console.warn(
      "[be-eco-nap] parsed " + siteCount + " sites across " + pages +
      " page(s) but mapped 0 chargers — AEGI leaf field paths differ from the " +
      "accessors above. Raw sample of the table publication for the mapping:\n" +
      String(JSON.stringify(sample, null, 2)).slice(0, 4000),
    );
  }

  console.log(`[be-eco-nap] ${pages} page(s), ${siteCount} sites -> ${chargers.length} chargers ≥300 kW candidate (pre data-rule)`);
  return { chargers, retained: { pages, siteCount } };
}
