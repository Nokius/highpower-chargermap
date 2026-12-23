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
 *   Field names for the LEAVES (power, coordinates, operator, connector
 *   standard, site name/address) are the one thing the public docs do not
 *   spell out — the OpenAPI example only shows the idG spine. They are kept in
 *   the FIELDS map below so they are a one-place edit; on the first fetch, if
 *   sites come back but 0 chargers are mapped, load() logs a compact sample of
 *   one raw site to stdout so the map can be corrected without re-guessing.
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
const FIELDS = {
  // aegiElectricChargingPoint (EVSE) → its max power, in W.
  power: ["maxElectricPower", "energyPower", "ratedPower", "maxPower", "nominalPower"],
  // ... → its connector standard (plug type), e.g. "IEC_62196_T2_COMBO".
  connector: ["standard", "connectorStandard", "connectorType"],
  // energyInfrastructureSite → human name.
  siteName: ["name", "siteName", "description"],
  // energyInfrastructureSite → operator / CPO name.
  operator: ["operatingCompany", "operator", "operatorName", "owner", "energyOperator"],
  // energyInfrastructureSite → location → a geographic point.
  location: ["location", "geogPoint", "geographicPoint", "point"],
  // location point → lat / lon.
  lat: ["yCoord", "yCoordG", "latitude", "y"],
  lon: ["xCoord", "xCoordG", "longitude", "x"],
  // energyInfrastructureSite → whether it is publicly accessible (access flag).
  publicAccess: ["publicAccess", "publiclyAccessible"],
  // energyInfrastructureSite → a free-text address (optional).
  address: ["address", "addressDescription", "locationDescription"],
};

// status.value (AEGI) -> our canonical charger status.
const AEGI_TO_STATUS = {
  available: "available",
  charging: "charging",
  outOfOrder: "faulted",
  blocked: "unavailable",
  inoperative: "unavailable",
  unknown: "unknown",
};

const PLUG_NAMES = {
  IEC_62196_T2: "type2",
  IEC_62196_T2_COMBO: "ccs2",
  IEC_62196_T1: "type1",
  IEC_62196_T1_COMBO: "ccs1",
  CHADEMO: "chademo",
  TESLA_S: "tesla_s",
  TESLA_R: "tesla_r",
};

/** First non-empty value among obj[k] for k in keys (handles obj[k] being a
 *  string, number, or object). Returns undefined when nothing matches. */
function pick(obj, keys) {
  if (!obj || typeof obj !== "object") return undefined;
  for (const k of keys) {
    if (obj[k] != null && obj[k] !== "" && obj[k] !== 0) return obj[k];
  }
  return undefined;
}

/** Resolve a possibly-nested operator: AEGI often gives `operatingCompany` as
 *  a REFERENCE ({idG}) or an inline object ({name}) or a plain string. */
function operatorName(site) {
  for (const k of FIELDS.operator) {
    const v = site[k];
    if (v == null) continue;
    if (typeof v === "string") return v;
    if (typeof v === "object") return v.name || v.idG;
  }
  return "unknown";
}

/** Resolve the site's lat/lon, wherever the AEGI location element lives. */
function coordinates(site) {
  const loc = pick(site, FIELDS.location);
  const candidates = [loc, site, loc?.geogPoint, loc?.point];
  for (const o of candidates) {
    if (!o || typeof o !== "object") continue;
    const lat = Number(pick(o, FIELDS.lat));
    const lon = Number(pick(o, FIELDS.lon));
    if (Number.isFinite(lat) && Number.isFinite(lon) && lat !== 0 && lon !== 0) {
      return { lat, lon };
    }
  }
  return null;
}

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
      const siteName = pick(site, FIELDS.siteName);

      // Gather the site's EVSEs (they may sit on one or more stations).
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
          const powerW = Number(pick(ev, FIELDS.power) || 0);
          if (Number.isFinite(powerW) && powerW > 0) {
            if (powerW > 3_000_000) continue; // guard against corrupt values
            const kw = powerW / 1000;
            if (kw > maxKw) maxKw = kw;
          }
          const conn = pick(ev, FIELDS.connector);
          if (conn) {
            const pl = PLUG_NAMES[String(conn).toUpperCase()] || String(conn).toLowerCase();
            connectors.add(pl);
          }
          if (id && statusMap.has(id)) statuses.push(statusMap.get(id));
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
        name: siteName || operator,
        cpo: operator,
        address: pick(site, FIELDS.address) || "",
        postal_code: "",
        city: "",
        country: "DK",
        lat: coords.lat,
        lon: coords.lon,
        max_kw: maxKw,
        status: best,
        connectors: [...connectors],
        evse_ids: evseIds,
        // Access flag (issue-076): present only when the feed marks a site
        // explicitly non-public.
        ...(site.publicAccess === false ? { access: { public: false } } : {}),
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

  // Paginate to the end. Prefer the rel="next" Link header (the docs' primary
  // mechanism); if a page advertises none but is a full page, fall back to
  // stepping ?offset= by the page size. A short or empty page ends the run, so
  // a misbehaving server can't loop forever. The docs are explicit that a
  // single call returns ONLY the first page and looks complete — so this always
  // walks to the end regardless of which mechanism the server uses.
  for (;;) {
    const { json, nextUrl } = await fetchPage(url, token);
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
    // The AEGI spine parsed (we saw sites) but the leaf field map produced no
    // usable chargers — almost certainly a field-name mismatch. Dump one raw
    // site so the map in FIELDS can be corrected without re-fetching blindly.
    const sample =
      json?.aegiEnergyInfrastructureTablePublication?.energyInfrastructureTable?.[0]
        ?.energyInfrastructureSite?.[0];
    console.warn(
      "[dk-danish-nap] parsed " + siteCount + " sites across " + pages +
      " page(s) but mapped 0 chargers — AEGI field names likely differ from the " +
      "FIELDS map. Sample raw site for the mapping:\n" +
      JSON.stringify(sample, null, 2).slice(0, 4000),
    );
  }

  console.log(`[dk-danish-nap] ${pages} page(s), ${siteCount} sites -> ${chargers.length} chargers ≥300 kW candidate (pre data-rule)`);
  return { chargers, retained: { pages, siteCount } };
}
