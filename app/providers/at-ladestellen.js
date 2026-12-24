/**
 * Austria provider — source: the E-Control Ladesäulenregister (the national
 * register), exported by ladestellen.at (the E-Control web front).
 *
 *   GET https://www.ladestellen.at/api/point-data-export/xlsx
 *   headers: apikey: <AT_LADESTELLEN_API_KEY>, Referer: https://www.ladestellen.at/
 *
 * This is the "Export der Ladepunktdaten" button of the public site. The
 * register API is offered to other websites/apps and checks the Referer
 * header, so we send the site's own origin. The apikey is supplied via the
 * AT_LADESTELLEN_API_KEY environment variable (docker-compose reads it from
 * the local .env, Helm via `sync.env`); per the repo's no-secrets rule it
 * is NOT hardcoded here — without it the provider fails and the merge layer
 * serves the last good cache (the normal fallback path). Registering at
 * admin.ladestellen.at gives your own key if the site's changes.
 *
 * One ~4 MB XLSX per refresh: 42,400+ rows, one per EVSE:
 *   A Station | B EVSE_ID (AT*xxx*…) | C Operator ID | D Operator Name
 *   E Capacity kWh (= kW) | F Connectors ("CCCS2", "IEC_62196_T2_COMBO",
 *   "CHADEMO", …, comma-separated for mixed stations) | H Postal Code
 *   J City | K Street | M Latitude | N Longitude | O Status (OCPI-ish)
 *
 * XLSX = a ZIP with XML inside; we read the single sheet with a minimal
 * ZIP reader (EOCD -> central directory -> raw-deflate, zlib built-in) —
 * no npm dependencies. Cells are inlineStr, so parsing is plain regex.
 *
 * DC in this feed is spelled "CCCS2" (their CCS2), "IEC_62196_T2_COMBO"
 * and "CHADEMO". We keep one charger per EVSE with a DC connector; the
 * ≥300 kW filter is applied by the merge layer.
 *
 * Country ownership: AT (see merge.js).
 */

import { inflateRawSync } from "node:zlib";
import { fetchWithRetry } from "../httputil.js";

const BASE_URL =
  process.env.AT_LADESTELLEN_BASE_URL || "https://www.ladestellen.at";
const EXPORT_URL = `${BASE_URL}/api/point-data-export/xlsx`;
const FETCH_TIMEOUT_MS = 180_000;
// Above this (kW) a value is a data error. Real-world maximums are < 1 MW.
const MAX_PLAUSIBLE_KW = 3000;

// Connector labels in this feed -> our plug vocabulary (DC standards only).
const PLUG_BY_LABEL = {
  CCCS2: "ccs2",
  CCCS1: "ccs1",
  IEC_62196_T2_COMBO: "ccs2",
  CHADEMO: "chademo",
};

// OCPI-ish status in the register -> canonical UI status.
const STATUS_MAP = {
  AVAILABLE: "available",
  CHARGING: "charging",
  OUTOFORDER: "faulted",
  INOPERATIVE: "unavailable",
  BLOCKED: "unavailable",
  PLANNED: "unknown",
  RESERVED: "reserved",
  REMOVED: "unavailable",
  UNKNOWN: "unknown",
};

/**
 * Minimal ZIP reader: locate the end-of-central-directory record, walk the
 * central directory, return the (inflated) payload of one entry. Sufficient
 * for an xlsx (deflate or stored entries, no zip64 needed at these sizes).
 * @param {Buffer} buf whole .xlsx file
 * @param {string} entryName e.g. "xl/worksheets/sheet1.xml"
 * @returns {Buffer}
 */
function zipEntry(buf, entryName) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--) {
    if (
      buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 5 && buf[i + 3] === 6
    ) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("xlsx: no end-of-central-directory record");
  const entries = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < entries; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error("xlsx: bad central dir");
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const name = buf.subarray(off + 46, off + 46 + nameLen).toString("utf8");
    const method = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const localOff = buf.readUInt32LE(off + 42);
    if (name === entryName) {
      const lNameLen = buf.readUInt16LE(localOff + 26);
      const lExtraLen = buf.readUInt16LE(localOff + 28);
      const start = localOff + 30 + lNameLen + lExtraLen;
      const data = buf.subarray(start, start + compSize);
      return method === 8 ? inflateRawSync(data) : data;
    }
    off += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`xlsx: entry not found: ${entryName}`);
}

/**
 * Decode the XML entities that appear in cell text (this feed has 15k+ of
 * them, mostly "&amp;" in company names like "… GmbH & Co KG").
 * @param {string} s
 * @returns {string}
 */
function unescapeXml(s) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&"); // last: don't double-decode
}

/** Parse the single sheet's rows into cell maps { A: …, B: …, … }. */
function parseSheetRows(xml) {
  const rows = [];
  for (const m of xml.matchAll(/<row r="(\d+)">([\s\S]*?)<\/row>/g)) {
    const cells = {};
    for (const c of m[2].matchAll(
      /<c r="([A-Z])\d+"[^>]*>(?:<is><t[^>]*>([^<]*)<\/t><\/is>|<v>([^<]*)<\/v>)?<\/c>/g,
    )) {
      cells[c[1]] = unescapeXml((c[2] ?? c[3] ?? "").trim());
    }
    rows.push(cells);
  }
  return rows;
}

/**
 * @param {Object} opts
 * @param {Object} opts.retained  unused; the snapshot is complete per fetch
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load() {
  // Read the credential at call time, not import time: the .env loader
  // (app/env.js) and any deployment-provided env must be able to set it after
  // this module has been evaluated. Repo rule: no secrets in the code — the
  // key comes from AT_LADESTELLEN_API_KEY (env / .env), never a literal.
  const API_KEY = process.env.AT_LADESTELLEN_API_KEY || "";
  if (!API_KEY) {
    // Fail fast with an actionable message — the merge layer then serves the
    // last good AT cache (the normal fallback path).
    throw new Error(
      "AT_LADESTELLEN_API_KEY env var is not set — the ladestellen.at export needs an apikey header (see API_KEYS.md)",
    );
  }
  const r = await fetchWithRetry(EXPORT_URL, {
    headers: {
      accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,*/*",
      "user-agent": "charge-map/0.1",
      apikey: API_KEY,
      // The register API is origin-gated; the site's own front-end calls it
      // from this origin.
      referer: `${BASE_URL}/`,
      origin: BASE_URL,
    },
    timeoutMs: FETCH_TIMEOUT_MS,
    onRetry: (s, w) => console.log(`at-ladestellen: retry after ${s} in ${w} ms`),
  });
  if (!r.ok) throw new Error(`GET ${EXPORT_URL} -> ${r.status}`);
  const xlsx = Buffer.from(await r.arrayBuffer());

  // XLSX = ZIP(sheet XML). We only need the one worksheet + the core
  // properties (which carry the document generation time = aggregation).
  const sheetXml = zipEntry(xlsx, "xl/worksheets/sheet1.xml").toString("utf8");
  let publishedAt = null;
  try {
    const core = zipEntry(xlsx, "docProps/core.xml").toString("utf8");
    publishedAt = /<dcterms:created[^>]*>([^<]+)<\/dcterms:created>/.exec(core)?.[1] || null;
  } catch {
    /* core.xml missing — no publication stamp */
  }
  const rows = parseSheetRows(sheetXml);
  if (rows.length < 2) throw new Error("ladestellen.at export: empty sheet");

  const chargers = [];
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const lat = Number(row.M);
    const lon = Number(row.N);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    // One charger per EVSE; keep it only if the connector list names a DC
    // standard. "CCCS2, IEC_62196_T2" etc. are mixed stations — the label
    // list decides, the per-EVSE Capacity kWh is its power.
    const connectors = new Set();
    for (const label of (row.F || "").split(",").map((s) => s.trim())) {
      const plug = PLUG_BY_LABEL[label.toUpperCase()];
      if (plug) connectors.add(plug);
    }
    if (!connectors.size) continue; // AC-only EVSE -> not for this map

    const kw = Number(row.E);
    if (!Number.isFinite(kw) || kw > MAX_PLAUSIBLE_KW) continue;

    const cpo = row.D || "unknown";
    const name = row.A || cpo;
    chargers.push({
      id: `at:ladestellen:${row.B || `${lat.toFixed(5)}:${lon.toFixed(5)}:${name.slice(0, 20)}`}`,
      name,
      cpo,
      address: row.K || "",
      postal_code: row.H || "",
      city: row.J || "",
      country: "AT",
      lat,
      lon,
      max_kw: kw,
      status: STATUS_MAP[row.O] || "unknown",
      connectors: [...connectors],
      evse_ids: row.B ? [row.B] : [],
      provider: "at-ladestellen",
      source: "E-Control Ladesäulenregister (ladestellen.at export)",
    });
  }
  if (!chargers.length) throw new Error("ladestellen.at export parsed empty");

  return { chargers, publishedAt, retained: {} };
}
