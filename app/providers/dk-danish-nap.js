/**
 * Denmark (DK) provider — the Danish NAP, served by Eco-Movement.
 *
 *   Endpoint:  https://nap-dk.eco-movement.com/datex2/v1/locations
 *   Auth:      Authorization: Bearer <DK_ECO_MOVEMENT_TOKEN>   (free, on request —
 *              support@eco-movement.com). This is the direct token for the same
 *              endpoint the SSO-gated du-portal feed fronts (API_KEYS.md), so no
 *              OAuth dance is needed here — one Bearer token unlocks all of DK.
 *   Format:    DATEX II v3, "AFIR Energy Infrastructure" (AEGI) profile, JSON.
 *   Pages:     up to 1,000 sites; follow the `Link: <url>; rel="next"` header (or
 *              ?offset= in steps of 1000) until a page has no rel="next".
 *              ⚠️ a single call returns ONLY the first page and says nothing about
 *              it being partial — always paginate (the docs call this out twice).
 *
 *   Each page carries TWO publications, paginated together and aligned by idG:
 *     aegiEnergyInfrastructureTablePublication   — static (site/station/EVSE,
 *                                                    power, connectors, operator)
 *     aegiEnergyInfrastructureStatusPublication  — live EVSE status + ad-hoc price
 *
 *   The static publication nests site → station → refillPoint →
 *   aegiElectricChargingPoint (an EVSE, idG). The status publication nests
 *   siteStatus → stationStatus → refillPointStatus →
 *   aegiElectricChargingPointStatus, each level referencing its idG.
 *
 *   AEGI LEAF FIELDS (confirmed 2026-12-23 against a live pull — the public
 *   OpenAPI example only shows the idG spine, not these):
 *     operator   site.energyDistributor.afacAnOrganisation.name.values[0].value
 *     site name  site.brand.values[0].value
 *     lat/lon    site.entrance[0].locAreaLocation.coordinatesForDisplay.{latitude,longitude}
 *     address    site.entrance[0].…locLocationExtensionG.FacilityLocation.address
 *     power      aegiElectricChargingPoint.availableChargingPower[]  (watts, e.g. [400000])
 *     dc/ac      aegiElectricChargingPoint.currentType.value          ("dc"/"ac")
 *     connector  aegiElectricChargingPoint.connector[].connectorType.value
 *                ("iec62196T2COMBO" / "iec62196T2" / "chademo" / …)
 *     status     aegiElectricChargingPointStatus.status.value         (available/charging/…)
 *   So a 400 kW IONITY EVSE is availableChargingPower:[400000], currentType:dc,
 *   connectorType iec62196T2COMBO. The accessor functions below read these
 *   directly; if Eco-Movement ever renames a field, the first pull will map 0
 *   chargers and load() dumps a raw sample site to make the fix a one-place edit.
 *
 *   Country ownership: DK (see merge.js). Live tier — the endpoint also serves
 *   current EVSE status, so it refreshes on the 6-hourly live schedule.
 */

import { fetchWithRetry } from "../httputil.js";

const BASE_URL =
  process.env.DK_DANISH_NAP_BASE_URL || "https://nap-dk.eco-movement.com";
const PAGE_SIZE = 1000;
const FETCH_TIMEOUT_MS = 90_000;

// Read the token (environment only). "" when unset -> the provider contributes
// no DK markers and the rest of the dataset runs normally (see API_KEYS.md).
// The __FILL_IN_…__ placeholder counts as "unset" so a freshly-cloned .env
// doesn't 401 on every sync — the provider goes live the moment a real token
// replaces it.
export function readToken() {
  const t = (
    (process.env.DK_ECO_MOVEMENT_TOKEN ||
      process.env.DK_DANISH_NAP_TOKEN ||
      "").trim()
  );
  return t.startsWith("__") && t.endsWith("__") ? "" : t;
}

/**
 * AEGI leaf-field names, isolated here so the first real record can confirm or
 * correct them in one place. Each entry is a list of candidate names tried in
 * order (pickFirst) — the exact element the AFIR AEGI profile uses wins.
 *
 *   CONFIRM ON FIRST FETCH: if any of power/coordinates/operator come back empty
 *   for real sites, load() dumps one raw site; set the winning name here.
 */
/**
 * AEGI leaf field accessors. The exact paths below were confirmed against a
 * live 2026-12-23 pull (the public OpenAPI example only showed the idG spine,
 * not these leaves). Each returns the value or undefined, so a missing field
 * degrades gracefully rather than throwing.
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

/** Walk the static publication, emitting one charger per site (the app's
 *  convention: one marker per location, max power / best status across the
 *  site's EVSEs — same shape be-roadio / road.io produce). */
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
      // DC-only map (the AC_CONNECTORS check in passesDataRule would drop an
      // AC-only site anyway, but skipping AC here keeps max_kw honest).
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
          // Connector standard, per connector of this EVSE.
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
        id: `dk:nap:${site.idG || site.id}`,
        name: siteName(site) || operator,
        cpo: operator,
        address: addressOf(site),
        postal_code: "",
        city: "",
        country: "DK",
        lat: coords.lat,
        lon: coords.lon,
        max_kw: maxKw,
        status: best,
        connectors: [...connectors],
        evse_ids: evseIds,
        provider: "dk-danish-nap",
        source: "Eco-Movement Danish NAP (nap-dk.eco-movement.com)",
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
  if (res.status === 401) throw new Error("DK DANISH NAP 401 (bad/missing token)");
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
    // No token configured: DK simply contributes no markers (see API_KEYS.md).
    return { chargers: [], retained: { skipped: "no DK_ECO_MOVEMENT_TOKEN" } };
  }

  const chargers = [];
  const seen = new Set();
  let url = `${BASE_URL}/datex2/v1/locations?limit=${PAGE_SIZE}&offset=0`;
  let offset = 0;
  let pages = 0;
  let siteCount = 0;
  let json = null; // last page, retained so the 0-charge sample dump below can inspect it

  // Paginate to the end. Prefer the rel="next" Link header (the docs' primary
  // mechanism); if a page advertises none but is a full page, fall back to
  // stepping ?offset= by the page size. A short or empty page ends the run, so
  // a misbehaving server can't loop forever. The docs are explicit that a
  // single call returns ONLY the first page and looks complete — so this always
  // walks to the end regardless of which mechanism the server uses.
  for (;;) {
    const r = await fetchPage(url, token);
    json = r.json; // hoisted above the loop for the sample dump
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
    if (nextUrl) url = nextUrl;                       // follow the header
    else { offset += PAGE_SIZE; url = `${BASE_URL}/datex2/v1/locations?limit=${PAGE_SIZE}&offset=${offset}`; } // fallback step
  }

  if (siteCount > 0 && chargers.length === 0) {
    // The AEGI spine parsed (we saw sites) but the leaf accessors produced no
    // usable chargers — almost certainly a field-path mismatch (Eco-Movement
    // renamed something). Dump a raw slice of the last page so the accessors
    // above can be corrected without re-fetching blindly. (JSON.stringify of an undefined subtree is
    // undefined, so guard each level.)
    const tbl =
      json?.aegiEnergyInfrastructureTablePublication?.energyInfrastructureTable?.[0];
    const sample = tbl?.energyInfrastructureSite?.[0] ?? tbl ?? json ?? {};
    console.warn(
      "[dk-danish-nap] parsed " + siteCount + " sites across " + pages +
      " page(s) but mapped 0 chargers — AEGI leaf field paths differ from the " +
      "accessors above. Raw sample of the table publication for the mapping:\n" +
      String(JSON.stringify(sample, null, 2)).slice(0, 4000),
    );
  }

  console.log(`[dk-danish-nap] ${pages} page(s), ${siteCount} sites -> ${chargers.length} chargers ≥300 kW candidate (pre data-rule)`);
  return { chargers, retained: { pages, siteCount } };
}
