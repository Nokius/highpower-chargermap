/**
 * Netherlands provider — source: opendata.ndw.nu
 * (NDW, Rijkswaterstaat). Single gzipped JSON array of OCPI locations
 * (~19 MB gz, ~224 MB raw, ~90k sites) covering the whole country.
 * Verified 2026-12-15: 90,769 locations / 229,091 EVSEs; statuses are
 * included per EVSE (AVAILABLE / CHARGING / INOPERATIVE / OUTOFORDER / …).
 *
 * No auth, no pagination — one GET + gunzip.
 *
 * Country ownership: NL (see merge.js).
 */

import { Readable } from "node:stream";
import { fetchWithRetry } from "../httputil.js";

const BASE =
  process.env.NL_NDW_BASE_URL ||
  "https://opendata.ndw.nu/charging_point_locations_ocpi.json.gz";
const FETCH_TIMEOUT_MS = 120_000;
// Above this a value is treated as a data error, not real power (a few
// NDW connectors carry e.g. 120 000 000 W on a 300 A plug). Real-world
// maximums are < 1 MW even for heavy trucks.
const MAX_PLAUSIBLE_KW = 3000;

const OCPI_TO_STATUS = {
  AVAILABLE: "available",
  INOPERATIVE: "unavailable",
  RESERVED: "reserved",
  UNAVAILABLE: "unavailable",
  OUTOFORDER: "faulted",
  PLANNED: "unknown",
  REMOVED: "unavailable",
  BLOCKED: "charging",
  CHARGING: "charging",
  UNKNOWN: "unknown",
};

const PLUG_NAMES = {
  "IEC_62196_T2": "type2",
  "IEC_62196_T2_COMBO": "ccs2",
  "IEC_62196_T1": "type1",
  "IEC_62196_T1_COMBO": "ccs1",
  "CHADEMO": "chademo",
  "TESLA_S": "tesla_s",
  "TESLA_R": "tesla_r",
  "GB_T1": "gb_t1",
  "GB_T2": "gb_t2",
  "GB_T3": "gb_t3",
  "GB_T4": "gb_t4",
  "GB_T5": "gb_t5",
  "GB_T6": "gb_t6",
  "GB_T7": "gb_t7",
  "GB_T8": "gb_t8",
  "GB_T9": "gb_t9",
  "GB_T10": "gb_t10",
};

function statusFromOcpi(s) {
  return OCPI_TO_STATUS[s] || "unknown";
}

function bestStatusFor(statuses) {
  if (statuses.includes("available")) return "available";
  if (statuses.includes("charging")) return "charging";
  if (statuses.includes("faulted")) return "faulted";
  if (statuses.includes("unavailable")) return "unavailable";
  return statuses[0] || "unknown";
}

function gunzip(buf) {
  return new Promise((resolve, reject) => {
    import("node:zlib")
      .then(({ gunzip }) =>
        new Promise((res, rej) =>
          gunzip(buf, (err, out) => (err ? rej(err) : res(out))),
        ),
      )
      .then(resolve, reject);
  });
}

/**
 * Charger id: `nl:ndw:<party_id>:<loc.id>`.
 *
 * NDW's `loc.id` is unique **per party** (per operator), not globally: the
 * feed re-uses small integers inside each operator's own sequence (loc id 19
 * is IONITY's Apeldoorn-Zuid AND Shell's De Slaag AND a Ubitricity AND a
 * Velian station). The client keeps markers in a Map keyed by `id` and the
 * Go API keys the Redis hash on it, so a shared id made one station silently
 * overwrite the other (last-write-wins) — the IONITY filter then rendered
 * Shell stations (issue-064). `party_id` is the OCPI party the location
 * belongs to and is populated for every record; (party_id, loc.id) is
 * unique across the whole feed.
 */
export function ndwChargerId(loc) {
  const party = loc.party_id || loc.operator?.party_id || loc.suboperator?.party_id || "x";
  return `nl:ndw:${party}:${loc.id}`;
}

/**
 * Consume a gzipped JSON-array response body, streaming — and keep the run
 * alive when the connection dies (issue-120).
 *
 * The body is gunzipped on the fly into the top-level-object parser below,
 * so the ~224 MB decompressed text never sits in memory. The tricky part is
 * the failure mode seen on the first NL deploy: the whole body had arrived
 * (rchar > content-length, the origin socket already closed) but the close
 * was signalled as an ERROR on the web body (a TCP reset instead of a clean
 * FIN). Readable.fromWeb does not propagate that error into a piped
 * destination, so the piped gunzip stream never ends and `for await` waits
 * forever — 63+ minutes at 0 CPU, empty log, job "Running".
 *
 * Every byte received is therefore tallied, and a source 'error' is answered
 * deterministically:
 *   - all content-length bytes in hand  -> end() the gunzip, flush, keep the
 *     full dataset (verified in-pod: 100% of the payload recovered);
 *   - otherwise                          -> destroy() with the error, so the
 *     run fails loudly and the next cron retries.
 * A 30 s byte-count heartbeat makes a stalled (not failed) body visible in
 * the job log; the last heartbeat is the stall point.
 *
 * @param {object} res fetch-style response: { status, ok, headers, body }
 *   where body is a web ReadableStream (undici) — the tests pass a synthetic
 *   one with the same surface.
 * @returns {Promise<{locations: Array, bodyBytes: number}>}
 */
export async function consumeGzippedJson(res) {
  const t0 = Date.now();
  const secs = () => ((Date.now() - t0) / 1000).toFixed(0);
  const contentLength = Number(res.headers.get("content-length") || 0);
  console.log(`ndw-ocpi: HTTP ${res.status}, streaming body (content-length ${contentLength || "?"} bytes)`);
  const { createGunzip } = await import("node:zlib");
  const sourceStream = Readable.fromWeb(res.body);
  const sourceErr = { error: null };
  let bodyBytes = 0;
  let lastHeartbeat = t0;
  sourceStream.on("data", (c) => {
    bodyBytes += c.length;
    if (Date.now() - lastHeartbeat > 30_000) {
      lastHeartbeat = Date.now();
      console.log(`ndw-ocpi: ${(bodyBytes / 1048576).toFixed(1)} MB of body received, ${secs()} s in`);
    }
  });
  const stream = sourceStream.pipe(createGunzip());
  sourceStream.on("error", (e) => {
    res.body.cancel(e).catch(() => {});
    if (contentLength > 0 && bodyBytes >= contentLength) {
      // Complete body: the transport just signalled its end as an error.
      // End the gunzip so it flushes and the for-await below completes.
      stream.end();
    } else {
      // Incomplete body: fail loudly; the next run retries.
      sourceErr.error = e;
      stream.destroy(e);
    }
  });
  const locations = [];
  // Parser state persists across chunks (a location object can span many
  // chunks); only `val` holds the in-progress top-level object.
  let depth = 0; // 0 = array level, 1 = inside a top-level object
  let inStr = false;
  let esc = false;
  let val = "";
  let pending = ""; // raw-bytes tail held back (a split multi-byte char)
  for await (const rawChunk of stream) {
    let buf = pending.length ? Buffer.concat([pending, rawChunk]) : rawChunk;
    pending = "";
    if (buf.length) {
      let start = -1;
      for (let back = 0; back < 4 && buf.length - 1 - back >= 0; back++) {
        const b = buf[buf.length - 1 - back];
        if ((b & 0xc0) !== 0x80) { start = buf.length - 1 - back; break; }
      }
      if (start === -1) start = 0;
      const lead = buf[start];
      const needed = lead < 0x80 ? 1 : lead < 0xe0 ? 2 : lead < 0xf0 ? 3 : 4;
      const have = buf.length - start;
      if (have < needed) { pending = buf.slice(buf.length - have); buf = buf.slice(0, buf.length - have); }
    }
    if (!buf.length) continue;
    const text = buf.toString("utf8");
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inStr) {
        val += ch;
        if (esc) esc = false;
        else if (ch === "\\") esc = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; val += ch; }
      else if (ch === "{") {
        if (depth === 0) { depth = 1; val = "{"; }
        else { depth++; val += ch; }
      } else if (ch === "}") {
        depth--;
        val += ch;
        if (depth === 0) { locations.push(JSON.parse(val)); val = ""; }
      } else if (depth > 0) {
        val += ch;
      }
    }
  }
  if (sourceErr.error) throw sourceErr.error; // socket died mid-download
  if (!locations.length) throw new Error("empty or unparseable NDW payload");
  console.log(`ndw-ocpi: body complete (${(bodyBytes / 1048576).toFixed(1)} MB, ${locations.length} locations, ${secs()} s)`);
  return { locations, bodyBytes };
}

/**
 * @param {Object} opts
 * @param {Object} opts.retained  unused; the snapshot is complete per fetch
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load() {
  const t0 = Date.now();
  const secs = () => ((Date.now() - t0) / 1000).toFixed(0);
  let locations;
  if (BASE.startsWith("file://")) {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(new URL(BASE));
    const text = Buffer.from(await gunzip(raw));
    locations = JSON.parse(text);
    if (!Array.isArray(locations)) throw new Error("unexpected NDW answer");
  } else {
    // Stream the gunzipped body straight into a JSON parser that yields each
    // top-level element (a location object) as it completes — the ~224 MB
    // decompressed text never sits in memory (raw 19 MB + text + 90k objects
    // together exceed what a 2 GB VPS can give one process).
    const res = await fetchWithRetry(BASE, {
      headers: { accept: "*/*", "user-agent": "charge-map/0.1" },
      timeoutMs: FETCH_TIMEOUT_MS,
      onRetry: (s, w) => console.log(`ndw-ocpi: retry after ${s} in ${w} ms`),
    });
    if (!res.ok) throw new Error(`GET ${BASE} -> ${res.status}`);
    ({ locations } = await consumeGzippedJson(res));
  }
  if (!Array.isArray(locations)) throw new Error("unexpected NDW answer");
  const chargers = [];
  for (const loc of locations) {
    const coords = loc?.coordinates;
    if (!coords) continue;
    const lat = Number(coords.latitude);
    const lon = Number(coords.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (loc.country !== "NLD") continue;

    const evses = loc.evses || [];
    if (!evses.length) continue;

    const connectors = new Set();
    let best = 0;
    const statuses = [];
    for (const ev of evses) {
      statuses.push(statusFromOcpi(ev.status));
      for (const c of ev.connectors || []) {
        // NDW serializes connectors snake_case (max_electric_power); other
        // OCPI feeds use camelCase. Accept both.
        let kw = ((c.max_electric_power ?? c.maxElectricPower) || 0) / 1000;
        if (kw > MAX_PLAUSIBLE_KW) kw = 0; // corrupt value -> unknown
        if (kw > best) best = kw;
        const pl = PLUG_NAMES[c.standard] || (c.standard ? String(c.standard).toLowerCase() : null);
        if (pl) connectors.add(pl);
      }
    }

    const operator = loc.operator?.name || loc.suboperator?.name || loc.party_id || "unknown";
    chargers.push({
      id: ndwChargerId(loc),
      name: loc.name || String(operator),
      cpo: operator,
      address: loc.address || "",
      postal_code: loc.postal_code != null ? String(loc.postal_code) : "",
      city: loc.city || "",
      country: "NL",
      lat,
      lon,
      max_kw: best,
      status: bestStatusFor(statuses),
      connectors: [...connectors],
      evse_ids: evses.map((e) => e.uid).filter(Boolean),
      provider: "ndw-ocpi",
      source: "opendata.ndw.nu (Rijkswaterstaat/NDW)",
    });
  }

  console.log(`ndw-ocpi: ${locations.length} locations -> ${chargers.length} NL chargers (${secs()} s total)`);
  return { chargers, retained: {} };
}
