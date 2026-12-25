/**
 * Norway provider — NOBIL national charging register (Enova SF).
 *
 *   Endpoint: https://www.nobil.no/api/server/datadump.php  (POST form)
 *     apikey=<NO_NOBIL_API_KEY>  countrycode=NOR  fromdate=YYYY-MM-DD  format=json
 *   Key: requested at info.nobil.no/api (issued Mon/Wed/Fri), passed as the
 *        `apikey` request parameter — the same way NOBIL's own client test
 *        page sends it. AGENTS.md: environment only, never the repo.
 *
 *   Response (verified 2026-12-23 with a real key):
 *     { Provider:"NOBIL.no", Rights:"Creative Commons Attribution 4.0 …",
 *       apiver:"3", chargerstations:[ { csmd:{…}, attr:{st:{…}, conn:{…}} } ] }
 *
 *   Record shape (typed-attribute schema):
 *     csmd: id, name, Street, House_number, Zipcode, City, County,
 *           Position "(lat,lon)" (decimal point; occasionally "lat,lon"
 *           with a decimal comma in the longitude), Operator,
 *           International_id "NOR_01355", Land_code, Station_status, Updated
 *     attr.conn.<n>: one object per connector, attrs keyed by id —
 *       attrname "Connector"        -> "CCS/Combo" | "CHAdeMO" | "Type 2" | "Type 1" | "Tesla Connector Model" | "MCS" | …
 *       attrname "Charging capacity"-> "400 kW DC" | "22 kW - 400V 3-phase max 32A" | "62,5 kW DC" | "LBG"(biogas)
 *       attrname "EVSE UID"         -> numeric string
 *     A connector's type and power live in the SAME attr group, so they pair 1:1.
 *
 *   Scope: as of Oct 2025 NOBIL no longer includes DK/FI/IS — the feed is
 *   Norwegian stations only (Land_code NOR on every record).
 *
 *   The full dump is large (~40 MB+). This box's egress truncated a 39 MB
 *   read mid-stream (same class as the BNetzA proxy cap, issue-016 notes),
 *   so load() validates that the JSON is complete and, if it comes back
 *   cut off, retries and then falls back to date-chunked dumps (stations
 *   carry their Updated date) with polite delays. The NOBIL server is also
 *   intermittently flaky ("server migration" notices) — chunks that fail
 *   are skipped, not fatal: the rest of the register still ships.
 *
 *   License: CC BY 4.0 — the data-sources page credits "Enova / NOBIL"
 *   (issue-074).
 */

import { fetchWithRetry } from "../httputil.js";

const BASE_URL =
  process.env.NO_NOBIL_BASE_URL || "https://www.nobil.no/api/server";
const DUMP_ENDPOINT = `${BASE_URL}/datadump.php`;
const FETCH_TIMEOUT_MS = 300_000;

// Read the key (environment only). "" when unset -> the provider fails
// cleanly and NO simply contributes no markers.
export function readApiKey() {
  return (process.env.NO_NOBIL_API_KEY || "").trim();
}

/**
 * "(59.9139,10.7514)" -> {lat, lon}. NOBIL sometimes writes a decimal comma
 * in the second coordinate ("(59.9139,10,7514)") — splitting on commas
 * would yield 3 parts, so: first part = lat; the rest joined by '.' = lon.
 * Unparseable -> null (the record is dropped, never mapped to 0,0).
 */
export function parsePosition(s) {
  if (typeof s !== "string") return null;
  const m = s.match(/\(\s*([-+0-9]+(?:\.[0-9]+)?|[-+0-9]+(?:,[0-9]+)*)\s*,\s*([-+0-9]+(?:\.[0-9]+)?|[-+0-9]+(?:,[0-9]+)*)\s*\)/);
  if (!m) return null;
  const lat = Number(m[1]);
  const lon = Number(m[2].replace(/,/g, "."));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  // Out-of-globe values (e.g. a corrupted "(999,999)") are unusable.
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return { lat, lon };
}

/** "400 kW DC" / "62,5 kW DC" / "22 kW - 400V 3-phase max 32A" -> kW (first number). */
export function capacityKw(text) {
  if (typeof text !== "string") return 0;
  // Norwegian decimal comma: "62,5" -> 62.5
  const m = text.replace(",", ".").match(/(-?\d+(?:\.\d+)?)/);
  if (!m) return 0;
  const kw = Number(m[1]);
  return Number.isFinite(kw) ? kw : 0;
}

/**
 * NOBIL "Availability" typed attribute -> our generic access flag (issue-076).
 * The register values are Public / By appointment / Visitors / Employees.
 * "Public" (or an absent attribute) means nothing to flag; anything else
 * becomes { public: false, note } so the client can badge the marker popup.
 * Providers in other countries can set the same shape directly.
 */
export function availability(rec) {
  const st = rec?.attr?.st;
  const attr = st ? Object.values(st).find((a) => a?.attrname === "Availability") : null;
  const v = String(attr?.trans ?? "").trim();
  if (!v || /^public$/i.test(v)) return null;
  return { public: false, note: v };
}

/** NOBIL connector label -> our plug name. */
export function plugFromNobil(t) {
  const s = String(t || "").toLowerCase();
  if (s.includes("ccs") || s.includes("combo")) return "ccs2";
  if (s.includes("chademo")) return "chademo";
  if (s.includes("type 1") || s === "t1") return "type1";
  if (s.includes("type 2") || s === "t2") return "type2";
  if (s.includes("tesla")) return "tesla";
  if (s.includes("mcs") || s.includes("megawatt")) return "mcs";
  if (s.includes("biogas") || s.includes("lbgn") || s.includes("cbg")) return null; // not electric
  return s ? s : null; // unknown label -> keep verbatim (counts as DC-capable)
}

/**
 * Map one NOBIL station record to our charger schema (one charger per
 * station carrying its strongest connector). Exported so the mapping is
 * pinned by a contract test without the live key (test/gb-mapping style).
 * @param {object} rec  {csmd, attr} as in the dump
 * @returns {object|null} the charger, or null when unusable (no coords)
 */
// NOBIL's per-EVSE "Vehicle type" attribute -> HDV class (issue-095 E). The
// raw dump is a closed 8-value vocabulary (2026-12-25 audit); anything not
// listed — cars and vans, all vehicles, van, boats, biogas, empty — is
// deliberately NOT flagged (fail-closed: a future new value never marks).
const NOBIL_HDV = {
  "rechargeable medium or heavy truck": "truck",
  "rechargeable buses and trucks": "truck",
  "rechargeable buses": "bus",
};
export function hdvClassFromNobilTrans(trans) {
  return NOBIL_HDV[String(trans || "").trim().toLowerCase()] || null;
}

export function toCharger(rec) {
  const cs = rec?.csmd;
  if (!cs) return null;
  const pos = parsePosition(cs.Position);
  if (!pos) return null;

  const connectors = new Set();
  const evseIds = [];
  let best = 0;
  let hdvClass = null; // truck | bus — from the per-EVSE "Vehicle type" attr
  for (const group of Object.values(rec.attr?.conn || {})) {
    let plug = null;
    let kw = 0;
    let hasDC = false;
    for (const a of Object.values(group || {})) {
      if (!a) continue;
      if (a.attrname === "Connector") plug = plugFromNobil(a.trans);
      if (a.attrname === "Charging capacity") {
        kw = capacityKw(a.trans);
        hasDC = /DC/i.test(a.trans || "");
      }
      if (a.attrname === "EVSE UID" && a.attrval) evseIds.push(a.attrval);
      // The Vehicle type entry lives in the same conn group (per EVSE); a
      // station is HDV when any EVSE is classified for trucks/buses. truck
      // beats bus (a site serving both is a truck site for our purposes).
      if (a.attrname === "Vehicle type" && a.trans) {
        const cls = hdvClassFromNobilTrans(a.trans);
        if (cls && (hdvClass === "bus" || hdvClass == null)) hdvClass = cls;
      }
    }
    if (plug) connectors.add(plug);
    // A biogas-only column carries no electric power; ignore its "capacity".
    if (hasDC && kw > best) best = kw;
  }
  if (!connectors.size) return null; // no connector info at all

  const id = cs.International_id || `cs${cs.id}`;
  const name = cs.name || cs.Operator || "NOBIL station";
  const addressParts = [];
  if (cs.Street) addressParts.push(cs.House_number ? `${cs.Street} ${cs.House_number}` : cs.Street);
  if (cs.Zipcode && cs.City) addressParts.push(`${cs.Zipcode} ${cs.City}`);
  const access = availability(rec); // null for public / unmarked sites

  return {
    id: `no:nobil:${id}`,
    name,
    cpo: cs.Operator || "unknown",
    address: addressParts.join(", "),
    postal_code: cs.Zipcode != null ? String(cs.Zipcode) : "",
    city: cs.City || "",
    country: "NO",
    lat: pos.lat,
    lon: pos.lon,
    max_kw: best,
    status: "unknown", // the register has no live availability in this dump
    connectors: [...connectors],
    evse_ids: evseIds,
    // E (issue-095): the NOBIL register classifies EVSEs by vehicle type
    // ("Rechargeable medium or heavy truck", "…buses and trucks"); a station
    // with at least one truck-class EVSE is designed for HDV. hdv_source
    // names the signal for the client reason line; hdv_class distinguishes
    // truck from bus (the client shows "for heavy trucks" either way).
    ...(hdvClass
      ? { hdv: true, hdv_source: "no-nobil", hdv_class: hdvClass }
      : {}),
    // Not every station is open to the general public (NOBIL's typed
    // "Availability" attribute: Public / By appointment / Visitors /
    // Employees). Non-public sites carry a generic `access` flag the client
    // renders as a badge in the marker popup (issue-076); any future
    // provider can set the same shape.
    ...(access ? { access } : {}),
    provider: "no-nobil",
    source: "NOBIL national charging register (Enova)",
    _updated: cs.Updated || null, // internal: chunking fallback reads it; stripped before serving
  };
}

// Build the form-encoded body for a dump request.
function dumpBody(apiKey, fromDate) {
  const p = new URLSearchParams();
  p.set("apikey", apiKey);
  p.set("countrycode", "NOR");
  p.set("fromdate", fromDate);
  p.set("format", "json");
  return p;
}

// POST the dump. Returns the parsed body, or null when the response is
// empty / not complete JSON (the truncation signature on this connection).
async function fetchDump(apiKey, fromDate, attempt) {
  const res = await fetchWithRetry(
    DUMP_ENDPOINT,
    {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded; charset=UTF-8",
        accept: "application/json",
        "user-agent": "charge-map/0.1",
      },
      body: dumpBody(apiKey, fromDate).toString(),
      timeoutMs: FETCH_TIMEOUT_MS,
      tries: 3,
      onRetry: (s, w) => console.log(`no-nobil: dump(fromdate=${fromDate}) retry ${attempt} after ${s} in ${w} ms`),
    },
  );
  if (!res.ok) throw new Error(`datadump.php(fromdate=${fromDate}) -> HTTP ${res.status}`);
  const text = await res.text();
  const body = parseDump(text);
  if (!body) return null; // truncated / incomplete -> caller retries or falls back
  return body;
}

/**
 * Parse a NOBIL datadump body, returning the object or null if it is not a
 * complete, well-formed dump.
 *
 * Completeness: a real dump is `{ "chargerstations": [ … ] }`, so the body
 * must end with the chargerstations array closed (`]`) and then the wrapper
 * object closed (`}`). That means the final `]` sits BEFORE the final `}`.
 * The original check tested the opposite order (`lastIndexOf("]") >
 * lastIndexOf("}")`), which is false for every valid body, so a complete
 * dump was always rejected as "truncated" and the date-chunk fallback —
 * which has the same shape — was rejected too, leaving NO with zero markers
 * on every deployment (issue-116). A body cut off mid-record fails
 * JSON.parse or the endsWith/Array checks and is treated as incomplete
 * rather than a partial dataset.
 */
export function parseDump(text) {
  if (!text) return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (!trimmed.endsWith("}")) return null;
  let body;
  try {
    body = JSON.parse(trimmed);
  } catch {
    return null; // truncated JSON -> incomplete
  }
  if (!body || !Array.isArray(body.chargerstations)) return null;
  // The closing array bracket must precede the closing object bracket.
  if (trimmed.lastIndexOf("]") >= trimmed.lastIndexOf("}") ) return null;
  return body;
}

// The full dump is the primary path. When it arrives truncated (large
// body + capped egress), retry once, then fall back to date-chunked dumps
// (fromdate = station Updated date) over recent windows, oldest window
// last. A chunk that keeps failing is skipped — the rest still ships.
async function loadStations(apiKey) {
  // 1) Full dump.
  let body = await fetchDump(apiKey, "2005-01-01", 1);
  if (!body) {
    console.log("no-nobil: full dump incomplete (truncated or empty) — retrying");
    await sleep(25_000);
    body = await fetchDump(apiKey, "2005-01-01", 2);
  }
  if (body) return body.chargerstations;

  console.log("no-nobil: full dump still incomplete — falling back to date chunks");
  // 2) Chunked: stations updated since each window start. Windows are
  //    recent-heavy (most changes happen in the last year or two).
  const windows = [
    "2026-01-01",
    "2024-01-01",
    "2022-01-01",
    "2019-01-01",
    "2016-01-01",
    "2013-01-01",
    "2005-01-01", // oldest: catches stations never updated since
  ];
  const byId = new Map();
  for (const from of windows) {
    try {
      const chunk = await fetchDump(apiKey, from, 1);
      if (chunk?.chargerstations) {
        for (const rec of chunk.chargerstations) {
          const cs = rec?.csmd;
          if (cs?.id != null) byId.set(String(cs.id), rec); // newest update wins
        }
        console.log(`no-nobil: chunk fromdate=${from} ok (${chunk.chargerstations.length} stations, ${byId.size} unique)`);
      }
    } catch (e) {
      console.error(`no-nobil: chunk fromdate=${from} failed: ${e.message} — skipping window`);
    }
    await sleep(25_000); // the server throttles rapid pulls; be polite
  }
  if (!byId.size) throw new Error("no-nobil: full dump and all date chunks failed — NO contributes no markers this round");
  return [...byId.values()];
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * @returns {Promise<{chargers: Array, retained: Object, publishedAt?: string}>}
 */
export async function load() {
  // Local/test override: file:// (or a plain path) holding the dump body
  // ({chargerstations:[…]}) — exercises the pipeline without the key.
  if (BASE_URL.startsWith("file://") || !BASE_URL.startsWith("http")) {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(new URL(BASE_URL));
    const parsed = JSON.parse(raw.toString("utf8"));
    const stations = Array.isArray(parsed) ? parsed : parsed.chargerstations || [];
    const chargers = stations.map(toCharger).filter(Boolean);
    if (!chargers.length) throw new Error("no-nobil: no usable stations in the dump");
    const publishedAt = chargers.map((c) => c._updated).filter(Boolean).sort().pop() || null;
    for (const c of chargers) delete c._updated;
    return { chargers, retained: {}, publishedAt };
  }

  const apiKey = readApiKey();
  if (!apiKey) {
    throw new Error(
      "no NOBIL API key is configured — set NO_NOBIL_API_KEY (request one at " +
        "info.nobil.no/api; sent Mon/Wed/Fri). Until then NO contributes no markers; " +
        "the other countries run normally. See API_KEYS.md.",
    );
  }

  const stations = await loadStations(apiKey);
  const chargers = stations.map(toCharger).filter(Boolean);
  if (!chargers.length) throw new Error("no-nobil: no usable stations in the dump");

  const publishedAt =
    chargers.map((c) => c._updated).filter(Boolean).sort().pop() || null;
  for (const c of chargers) delete c._updated;
  return { chargers, retained: {}, publishedAt };
}
