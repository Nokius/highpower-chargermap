/**
 * France provider — source: the national IRVE base (Base Nationale des
 * IRVE) maintained by the Ministry of Ecological Transition, published on
 * data.gouv.fr / transport.data.gouv.fr. Two rolling CSVs:
 *   - static  (~131 MB, one row per charging point "PDC"): operator,
 *     station name/address, coordinates, nominal power (kW), plug types
 *     (prise_type_combo_ccs / prise_type_chademo / prise_type_2 …)
 *   - dynamic (~10 MB, live state per PDC): etat_pdc (en_service /
 *     hors_service / inconnu) + occupation_pdc (libre / occupe / reserve)
 * Both are joined on id_pdc_itinerance (~67 % of PDCs carry a live state).
 *
 * No auth, no pagination — two streamed GETs per refresh. The static file
 * is parsed as a stream (a whole-file string segfaults the V8 heap on
 * constrained hosts); rows are folded straight into station aggregates.
 *
 * Country ownership: FR (see merge.js).
 */

import { Readable } from "node:stream";
import { fetchWithRetry } from "../httputil.js";

const STATIC_URL =
  process.env.FR_IRVE_STATIC_URL ||
  "https://proxy.transport.data.gouv.fr/resource/consolidation-transport-irve-statique";
const DYNAMIC_URL =
  process.env.FR_IRVE_DYNAMIC_URL ||
  "https://proxy.transport.data.gouv.fr/resource/consolidation-nationale-irve-dynamique";
const FETCH_TIMEOUT_MS = 300_000;
// Above this a value is a data error (one operator reports 16 000 "kW").
const MAX_PLAUSIBLE_KW = 3000;

/** Open a CSV source as an async-iterable of raw byte chunks.
 *  `guard` attaches an error listener immediately: a socket death mid-download
 *  would otherwise surface as an UNHANDLED 'error' on the readable and crash the
 *  process (the web body is consumed by a later `for await`, possibly long
 *  after the other parallel stream has finished — or never, if this one fails).
 *  With the listener, the error is stored; the stored one is rethrown at the
 *  point of use, so the provider's usual error path (in-pass retry / stale
 *  fallback) handles it. */
function guard(stream, webBody) {
  const wrapped = { error: null, stream };
  stream.on("error", (e) => {
    if (!wrapped.error) wrapped.error = e;
    webBody.cancel(e).catch(() => {});
  });
  return wrapped;
}

async function openCsv(url) {
  if (url.startsWith("file://")) {
    const { createReadStream } = await import("node:fs");
    return { error: null, stream: createReadStream(new URL(url)) };
  }
  const res = await fetchWithRetry(url, {
    headers: { accept: "text/csv,*/*", "user-agent": "charge-map/0.1" },
    timeoutMs: FETCH_TIMEOUT_MS,
    onRetry: (s, w) => console.log(`fr-irve: retry after ${s} in ${w} ms (${url.slice(0, 60)}…)`),
  });
  if (!res.ok) throw new Error(`GET ${url} -> ${res.status}`);
  return guard(Readable.fromWeb(res.body), res.body);
}

/**
 * Re-chunk a byte stream into whole-UTF-8 string chunks: a trailing
 * incomplete multi-byte sequence is carried to the next chunk so no
 * character is ever split across the boundary.
 */
async function* utf8Chunks(stream) {
  let pending = Buffer.alloc(0);
  for await (const chunk of stream) {
    let buf = pending.length ? Buffer.concat([pending, chunk]) : chunk;
    pending = Buffer.alloc(0);
    if (buf.length) {
      // locate the first byte of the last (possibly incomplete) character
      let start = -1;
      for (let back = 0; back < 4 && buf.length - 1 - back >= 0; back++) {
        const b = buf[buf.length - 1 - back];
        if ((b & 0xc0) !== 0x80) {
          start = buf.length - 1 - back;
          break;
        }
      }
      if (start === -1) start = 0;
      const lead = buf[start];
      const needed = lead < 0x80 ? 1 : lead < 0xe0 ? 2 : lead < 0xf0 ? 3 : 4;
      const have = buf.length - start;
      if (have < needed) {
        pending = buf.slice(buf.length - have);
        buf = buf.slice(0, buf.length - have);
      }
    }
    if (buf.length) yield buf.toString("utf8");
  }
  if (pending.length) yield pending.toString("utf8");
}

/**
 * Streaming CSV parser (RFC 4180): quoted fields may contain commas and
 * newlines, so the row/field state carries across chunk boundaries. The
 * one true ambiguity at a boundary — a closing quote that may be the first
 * half of a doubled-quote escape in the next chunk — is resolved by
 * holding that single quote back and letting the next chunk's first char
 * decide. Streaming keeps memory flat (a whole-file string segfaults the
 * V8 heap on constrained hosts).
 * @param {Readable} stream raw byte stream
 * @param {(fields: string[]) => void} onRow per-record callback (the
 *   header row is the first call)
 */
async function parseCsvStream(stream, onRow) {
  let row = [];
  let field = "";
  let inq = false;
  let pending = "";
  let first = true;
  for await (const raw of utf8Chunks(stream)) {
    let text = pending + raw;
    pending = "";
    if (first && text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    first = false;
    text = text.replace(/\r/g, "");
    let lastClose = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inq) {
        if (ch === '"') {
          if (text[i + 1] === '"') {
            field += '"';
            i++;
            lastClose = false;
          } else {
            inq = false;
            lastClose = true; // a later char resets this
          }
        } else field += ch;
      } else if (ch === '"') {
        inq = true;
        lastClose = false;
      } else if (ch === ",") {
        row.push(field);
        field = "";
        lastClose = false;
      } else if (ch === "\n") {
        row.push(field);
        field = "";
        if (row.length > 1 || row[0] !== "") onRow(row);
        row = [];
        lastClose = false;
      } else {
        field += ch;
        lastClose = false;
      }
    }
    if (!inq && lastClose) {
      // chunk ended exactly on a closing quote: the next chunk may start
      // with the matching half of a "" escape. Hold the quote back, keep
      // the field open; normal processing of the prepended quote decides.
      pending = '"';
      inq = true;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    onRow(row);
  }
}

function bestStatusFor(statuses) {
  if (statuses.includes("available")) return "available";
  if (statuses.includes("charging")) return "charging";
  if (statuses.includes("faulted")) return "faulted";
  if (statuses.includes("unavailable")) return "unavailable";
  return statuses[0] || "unknown";
}

const flag = (v) => v === "true" || v === "True" || v === "1";

/**
 * @param {Object} opts
 * @param {Object} opts.retained  unused; the snapshot is complete per fetch
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load() {
  const [staticSrc, dynamicSrc] = await Promise.all([
    openCsv(STATIC_URL),
    openCsv(DYNAMIC_URL),
  ]);
  const staticStream = staticSrc.stream;
  const dynamicStream = dynamicSrc.stream;

  // Pass 1: live state per PDC (id -> best status). The dynamic file is
  // small (≈10 MB) and is fully folded into the map.
  const pdcStatus = new Map();
  let dynHeader = null;
  await parseCsvStream(dynamicStream, (f) => {
    if (!dynHeader) {
      dynHeader = f;
      return;
    }
    const i = dynHeader.indexOf("id_pdc_itinerance");
    const id = (f[i] || "").trim();
    if (!id) return;
    let st = "unknown";
    if ((f[dynHeader.indexOf("etat_pdc")] || "") === "hors_service") st = "unavailable";
    else if ((f[dynHeader.indexOf("etat_pdc")] || "") === "en_service") {
      const occ = f[dynHeader.indexOf("occupation_pdc")] || "";
      if (occ === "libre") st = "available";
      else if (occ === "occupe") st = "charging";
      else if (occ === "reserve") st = "reserved";
    }
    const prev = pdcStatus.get(id);
    if (!prev || (prev === "unknown" && st !== "unknown")) pdcStatus.set(id, st);
  });
  if (dynamicSrc.error) throw dynamicSrc.error;
  if (staticSrc.error) throw staticSrc.error; // died while pass 1 was running

  // Pass 2: the big static file, folded directly into station aggregates
  // (rows are transient; only ~54k station entries are kept).
  const stations = new Map();
  let header = null;
  let rows = 0;
  await parseCsvStream(staticStream, (f) => {
    if (!header) {
      header = f;
      return;
    }
    rows++;
    const lat = Number(f[header.indexOf("consolidated_latitude")]);
    const lon = Number(f[header.indexOf("consolidated_longitude")]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    // The consolidated file also carries overseas-territory stations
    // (Martinique, Réunion, …) and a few foreign ones — this is a European
    // map, so keep European France only (mainland + Corsica).
    if (lat < 41.0 || lat > 51.5 || lon < -5.5 || lon > 9.8) return;
    const idStation = (f[header.indexOf("id_station_itinerance")] || "").trim();
    if (idStation && !idStation.startsWith("FR")) return;
    let kw = Number(f[header.indexOf("puissance_nominale")]);
    if (!Number.isFinite(kw)) kw = 0;
    if (kw > MAX_PLAUSIBLE_KW) kw = 0; // corrupt value -> unknown
    const dc =
      flag(f[header.indexOf("prise_type_combo_ccs")] || "") ||
      flag(f[header.indexOf("prise_type_chademo")] || "");
    const key = idStation || `xy:${lat.toFixed(4)}:${lon.toFixed(4)}:${(f[header.indexOf("adresse_station")] || "").slice(0, 40)}`;
    let s = stations.get(key);
    if (!s) {
      s = stations.set(key, {
        id: idStation || key,
        lat,
        lon,
        kw: 0,
        dc: false,
        connectors: new Set(),
        cpo: f[header.indexOf("nom_operateur")] || f[header.indexOf("nom_enseigne")] || "unknown",
        name: f[header.indexOf("nom_station")] || f[header.indexOf("nom_enseigne")] || "IRVE station",
        address: f[header.indexOf("adresse_station")] || "",
        pdc: [],
        statuses: [],
      }).get(key);
    }
    if (kw > s.kw) s.kw = kw;
    if (dc) {
      s.dc = true;
      if (flag(f[header.indexOf("prise_type_combo_ccs")])) s.connectors.add("ccs2");
      if (flag(f[header.indexOf("prise_type_chademo")])) s.connectors.add("chademo");
    } else {
      if (flag(f[header.indexOf("prise_type_2")])) s.connectors.add("type2");
      if (flag(f[header.indexOf("prise_type_ef")])) s.connectors.add("type1");
    }
    const pid = (f[header.indexOf("id_pdc_itinerance")] || "").trim();
    if (pid) {
      s.pdc.push(pid);
      s.statuses.push(pdcStatus.get(pid) || "unknown");
    }
  });
  if (staticSrc.error) throw staticSrc.error;
  if (!rows) throw new Error("IRVE static CSV empty");

  const chargers = [];
  for (const s of stations.values()) {
    chargers.push({
      id: `fr:irve:${s.id}`,
      name: s.name,
      cpo: s.cpo,
      address: s.address,
      postal_code: "",
      city: "",
      country: "FR",
      lat: s.lat,
      lon: s.lon,
      max_kw: s.kw,
      status: bestStatusFor(s.statuses),
      connectors: [...s.connectors],
      evse_ids: s.pdc.slice(0, 16),
      provider: "fr-irve",
      source: "data.gouv.fr (Base nationale des IRVE)",
    });
  }

  return { chargers, retained: {} };
}
