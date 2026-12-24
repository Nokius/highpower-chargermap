/**
 * Greece provider — source: the national e-mobility infrastructure register
 * Μ.Υ.Φ.Α.Η. (Ministry of Infrastructure & Transport), published as an open
 * CKAN dataset on data.gov.gr:
 *   package "dimosios-prosvasima-simeia-fortisis"
 *     (Δημόσια προσβάσιμα σημεία φόρτισης — public charging points)
 *
 * Two resources (the classic structure/status split, like CH and FR):
 *   [0] static   — full register: coordinates, address, operator, connector
 *       standards + max power. OCPI 2.2-style JSON { Locations:[…], status }.
 *       The data resource URL is public but is a time-signed Azure blob
 *       behind a 302; it is resolved at every fetch via the CKAN catalogue
 *       (the blob token expires): GET …/package_show?id=… -> resources[0].url.
 *   [1] dynamic  — live status overlay, republished every ~10 minutes as a
 *       ZIP (GR.IDRO.dynamic.data.latest.json.zip) on electrokinisi.yme.gov.gr.
 *       Same Location/EVSE ids, but NO coordinates and NO connector power —
 *       just per-EVSE status + last_updated. We join it onto the static
 *       structure by EVSE uid (issue-015: the static file's own statuses are
 *       frozen, and its "daily" label was never kept — the file was stuck at
 *       2026-03-10). If the dynamic fetch fails we fall back to the static
 *       statuses, so the map still renders.
 * No key, no auth. The static file may carry a UTF-8 BOM and (occasionally)
 * a stray backtick that breaks strict parsing, so both are stripped.
 *
 * Static record shape:
 *   Location { country_code, party_id, id, name, address, city, postal_code,
 *     coordinates:{latitude,longitude}, operator:{name}, evses:[
 *       { uid, status, coordinates, connectors:[
 *         { standard, power_type, max_electric_power } ] } ] }
 * Dynamic record shape: same ids, evses carry only { uid, status,
 *   last_updated, connectors:[{ id }] }.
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
// Last known good static resource, used only if the catalogue lookup fails.
const FALLBACK_JSON_URL =
  "https://data.gov.gr/dataset/7293d8cd-c2a9-41a8-ba01-0678806aaa56/resource/41c9b9c4-72cc-47d6-ae43-7fc014a48bb1/download/gr.idro.static.data.latest.json";
// Live status overlay (resource [1] in the catalogue, republished ~10 min).
// The CKAN archiver can't download it, so its `url` is empty — the
// authoritative file lives at this direct URL (access_url / download_url).
const DYNAMIC_ZIP_URL =
  process.env.GR_YPFAHI_DYNAMIC_URL ||
  "https://electrokinisi.yme.gov.gr/public/static_files/GR.IDRO.dynamic.data.latest.json.zip";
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

/** @returns {Promise<{url: string, dynamicUrl: (string|null)}>} the live static
 *  JSON resource URL plus, when present in the catalogue, the dynamic status
 *  overlay URL. publishedAt is no longer taken from the catalogue (its
 *  metadata_modified is the catalogue edit time, not the data's age —
 *  issue-015); freshness is reported from the data's own stamps in load(). */
async function resolveJsonUrl() {
  try {
    const r = await fetchWithRetry(CKAN_URL, {
      headers: { accept: "application/json", "user-agent": "charge-map/0.1" },
      timeoutMs: 60_000,
      tries: 2,
    });
    if (!r.ok) return { url: FALLBACK_JSON_URL, dynamicUrl: null };
    const body = await r.json();
    const resources = body?.result?.resources || [];
    const url = resources[0]?.url;
    // resource[1] is the live overlay; the archiver leaves its `url` empty,
    // so prefer the direct download_url/access_url it does carry.
    const dynamic = (resources[1]?.download_url || resources[1]?.access_url || null);
    return { url: url || FALLBACK_JSON_URL, dynamicUrl: dynamic || DYNAMIC_ZIP_URL };
  } catch {
    return { url: FALLBACK_JSON_URL, dynamicUrl: DYNAMIC_ZIP_URL };
  }
}

/** Fetch the live status overlay (a ZIP around a JSON) and index it by EVSE
 *  uid -> { status, lastUpdated }. Best-effort: any failure returns null so
 *  the caller falls back to the static statuses. */
async function fetchDynamicStatuses(dynamicUrl) {
  try {
    const r = await fetchWithRetry(dynamicUrl, {
      headers: { accept: "application/zip,*/*", "user-agent": "charge-map/0.1" },
      timeoutMs: 60_000,
      tries: 1,
    });
    if (!r.ok) return null;
    const { inflateRawSync, gunzipSync } = await import("node:zlib");
    const buf0 = Buffer.from(await r.arrayBuffer());
    // The transport may gzip the body (auto content-encoding) even though it
    // is a zip, so it can arrive as gzip(zip) or bare zip. Unwrap gzip first
    // (detect by magic 1f 8b), then read the zip.
    const buf = buf0[0] === 0x1f && buf0[1] === 0x8b ? gunzipSync(buf0) : buf0;
    // Unzip the single JSON member without an external dependency, mirroring
    // the proven reader in at-ladestellen.js: EOCD (scan back from the tail)
    // -> central directory -> local header -> raw-deflate via zlib.
    let eocd = -1;
    const scanFrom = Math.max(0, buf.length - 22 - 65536);
    for (let i = buf.length - 22; i >= scanFrom; i--) {
      if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) return null;
    const entryCount = buf.readUInt16LE(eocd + 10);
    let off = buf.readUInt32LE(eocd + 16);
    for (let n = 0; n < entryCount; n++) {
      if (buf.readUInt32LE(off) !== 0x02014b50) return null;
      const nameLen = buf.readUInt16LE(off + 28);
      const extraLen = buf.readUInt16LE(off + 30);
      const commentLen = buf.readUInt16LE(off + 32);
      const name = buf.subarray(off + 46, off + 46 + nameLen).toString("utf8");
      const method = buf.readUInt16LE(off + 10);
      const compSize = buf.readUInt32LE(off + 20);
      const localOff = buf.readUInt32LE(off + 42);
      if (name.endsWith(".json")) {
        const lNameLen = buf.readUInt16LE(localOff + 26);
        const lExtraLen = buf.readUInt16LE(localOff + 28);
        const start = localOff + 30 + lNameLen + lExtraLen;
        const data = buf.subarray(start, start + compSize);
        const jsonBytes = method === 8 ? inflateRawSync(data) : data;
        let text = jsonBytes.toString("utf8");
        if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
        const parsed = JSON.parse(text.replace(/`/g, ""));
        const byUid = new Map();
        let latest = "";
        for (const l of parsed?.Locations || []) {
          for (const e of l.evses || []) {
            if (!e.uid) continue;
            const lu = e.last_updated || "";
            if (lu > latest) latest = lu;
            byUid.set(e.uid, { status: e.status, lastUpdated: lu });
          }
        }
        return byUid.size ? { byUid, latest } : null;
      }
      off += 46 + nameLen + extraLen + commentLen;
    }
    return null;
  } catch (err) {
    console.log(`gr-ypfahi: dynamic overlay unavailable (${err.message}); using static statuses`);
    return null;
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
  const { url: jsonUrl, dynamicUrl } = await resolveJsonUrl();
  // Structure (coordinates, operator, connector power) from the static file;
  // live per-EVSE status from the ~10-min overlay. The two are fetched in
  // parallel; the overlay is best-effort (static statuses are the fallback).
  const [staticRes, dynamic] = await Promise.all([
    fetchWithRetry(jsonUrl, {
      headers: { accept: "application/json,*/*", "user-agent": "charge-map/0.1" },
      timeoutMs: FETCH_TIMEOUT_MS,
      onRetry: (s, w) => console.log(`gr-ypfahi: retry after ${s} in ${w} ms`),
    }),
    dynamicUrl ? fetchDynamicStatuses(dynamicUrl) : Promise.resolve(null),
  ]);
  if (!staticRes.ok) throw new Error(`GET ${jsonUrl} -> ${staticRes.status}`);
  // Strip a UTF-8 BOM and any stray backticks (one is known to appear) that
  // would otherwise break strict JSON.parse.
  let text = await staticRes.text();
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
  const byUid = dynamic?.byUid || null;
  let staticLatest = "";

  const chargers = [];
  for (const l of locations) {
    const lat = Number(l?.coordinates?.latitude);
    const lon = Number(l?.coordinates?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (l?.last_updated && l.last_updated > staticLatest) staticLatest = l.last_updated;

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
      // Live status from the overlay when this EVSE is present there, else the
      // (possibly stale) static status.
      const live = e.uid ? byUid?.get(e.uid) : null;
      statuses.push(STATUS_MAP[live?.status || e.status] || "unknown");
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

  // Honest freshness: the freshest official publication we actually used —
  // the live overlay when we got it, else the static file's own stamp. The
  // catalogue metadata_modified is the catalogue edit time, not the data's
  // age, so it is deliberately not used (issue-015).
  const publishedAt = dynamic?.latest || (staticLatest ? new Date(staticLatest).toISOString() : null);
  if (dynamic) {
    console.log(`gr-ypfahi: ${chargers.length} locations, live overlay ${byUid.size} EVSEs (latest ${dynamic.latest})`);
  } else {
    console.log(`gr-ypfahi: ${chargers.length} locations, no live overlay (static statuses, latest ${staticLatest || "?"})`);
  }
  return { chargers, publishedAt, retained: {} };
}
