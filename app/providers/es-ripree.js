/**
 * Spain (ES) provider — the MITECO national charging register (RIPREE),
 * published at datos.gob.es ("Puntos de Recarga de Vehículos Eléctricos",
 * dataset e05068001).
 *
 *   Endpoint:  POST https://energia.serviciosmin.gob.es/Ripree/ExportarInstalaciones/GenerarExcel
 *              body {"model":null,"soloConsolidado":true} (application/json)
 *   Auth:      none — keyless, like the PT Mobi.e and FR IRVE feeds.
 *   Cadence:   irregular batch export (the catalogue declares update frequency
 *              "IRREG"; row stamps span months). We treat it as a DAILY
 *              register: one POST per day, reuse the last-good file otherwise.
 *   Shape:     UTF-16LE (BOM) semicolon-delimited CSV, one row per charging
 *              POINT (not per site). ~44 MB / 43,800 rows / 12,200 sites.
 *
 *   Column quirks (verified 2026-12-23 against the live export):
 *     - LATITUD/LONGITUD arrive Excel-formula-escaped: ="38.3466000" — the
 *       leading `=` and the quotes must be stripped before Number().
 *     - POTENCIA MAXIMA is "350,00 kW" — comma decimal, unit suffix.
 *     - LOCALIZACION is also ="..." escaped; we only read it as a fallback.
 *     - ESTATUS is a static register flag (OPERATIVO / …), NOT live
 *       availability — the whole file is OPERATIVO. We map it to "unknown"
 *       so the UI shows the neutral state, never a false "available".
 *
 *   TIPO DE CARGA: DC / AC_1_PHASE / AC_3_PHASE — only DC rows raise a
 *   marker's power (DC-only map; the merge-layer data rule would drop
 *   AC-only sites anyway).
 *   TIPO CONECTOR: IEC_62196_T2_COMBO (CCS2), IEC_62196_T1_COMBO (CCS1),
 *                  IEC_62196_T2 (Type 2, AC), CHADEMO, DOMESTIC_*, IEC_60309_*,
 *                  IEC_62196_T3*, TeslaConnectorEurope.
 *
 *   Output: one charger per COD.INSTALACION (site) — the strongest DC
 *   point's kW, the DC connector standards seen at the site, the site name
 *   and address from its first row. The ≥300 kW filter is applied by the
 *   merge layer (passesDataRule), not here.
 *
 *   Country ownership: ES (see merge.js).
 */

import { fetchWithRetry } from "../httputil.js";

const EXPORT_URL =
  process.env.ES_RIPREE_EXPORT_URL ||
  "https://energia.serviciosmin.gob.es/Ripree/ExportarInstalaciones/GenerarExcel";
const FETCH_TIMEOUT_MS = 45 * 60_000; // ~44 MB download
// Above this (kW) a value is a data error. Real-world maximums are < 1 MW.
const MAX_PLAUSIBLE_KW = 3000;

// TIPO CONECTOR -> our plug vocabulary. DC standards only: the map is DC, and
// an AC connector must not raise a site's max_kw or appear in its connectors.
const CONN_TO_PLUG = {
  IEC_62196_T2_COMBO: "ccs2",
  IEC_62196_T1_COMBO: "ccs1",
  CHADEMO: "chademo",
  CHA_DEMO: "chademo",
};

// ESTATUS (static register flag) -> canonical UI status. The feed is all
// OPERATIVO; anything unexpected stays "unknown" rather than a false green.
const STATUS_MAP = {
  OPERATIVO: "unknown",
  OPERATIVA: "unknown",
  NO_OPERATIVO: "unavailable",
  FUERA_DE_SERVICIO: "unavailable",
  BAJA: "unavailable",
};

/** Strip the Excel formula escape ( ="..." -> value) and quotes. */
function clean(v) {
  if (v == null) return "";
  let s = String(v).trim();
  if (s.startsWith("=")) s = s.slice(1);
  s = s.replace(/^["']|["']$/g, "");
  return s.trim();
}

/** "(ZUNDER) Grupo Easychargar SA" -> "ZUNDER Grupo Easychargar SA".
 *  The register wraps some operator brands in parentheses; left in, the
 *  first-word chop would key them as "(zunder)" instead of "zunder" and
 *  they would miss the operator's logo / site link. Unwrapping keeps them
 *  on the canonical key. */
function stripParens(v) {
  return String(v ?? "").replace(/\(([^)]*)\)/g, "$1").trim();
}

/** "350,00 kW" / "350 kW" / "350,0" -> 350 (Number). */
function parseKw(v) {
  const m = /(\d+)[.,]?(\d*)/.exec(clean(v));
  if (!m) return NaN;
  const n = Number(m[1] + (m[2] ? "." + m[2] : ""));
  return Number.isFinite(n) ? n : NaN;
}

/**
 * Decode a UTF-16LE (BOM) semicolon CSV body into an array of row objects
 * keyed by the header names.
 *
 * Quoting follows RFC 4180 on a PER-FIELD basis, which is what this file
 * needs: a field is quoted only if its FIRST character is `"` (then it runs
 * to the matching close, `""` escaping a literal quote). Any field starting
 * with another character is unquoted and runs to the next `;` or line break
 * — with `"` characters inside it treated as literal, NOT as quote delimiters.
 * This is essential because the register's Excel-escaped fields arrive as
 * `="38.3466000"` (starting with `=`, so unquoted, with literal quotes) while
 * other fields are genuinely quoted (`"LECTOR RFID, ..."`). A whole-stream
 * quote toggle misreads the `="..."` cases and swallows line breaks.
 * The BOM is skipped if present.
 */
function parseUtf16Csv(raw) {
  let chars;
  const head = raw.subarray(0, 2);
  if (head.length === 2 && head[0] === 0xff && head[1] === 0xfe) {
    chars = new TextDecoder("utf-16le").decode(raw.subarray(2));
  } else {
    chars = new TextDecoder("utf-16le").decode(raw);
  }
  const n = chars.length;
  let i = 0;
  const rows = [];
  let row = [];
  const finishRow = () => {
    if (row.length) rows.push(row);
    row = [];
  };
  // Read one field from the current position; consumes its trailing delimiter.
  // Returns { value, eol } where eol means the field ended at a line break.
  const readField = () => {
    let v = "";
    if (chars[i] === '"') {
      // Quoted field: consume the opening quote, run to the closing quote
      // (a `""` pair is an escaped literal quote).
      i++;
      while (i < n) {
        const c = chars[i];
        if (c === '"') {
          if (chars[i + 1] === '"') {
            v += '"';
            i += 2;
            continue;
          }
          i++;
          break; // closing quote
        }
        v += c;
        i++;
      }
      // After the close: a `;` separates fields; a line break ends the row.
      if (chars[i] === ";") i++;
      else if (chars[i] === "\r") {
        i++;
        if (chars[i] === "\n") i++;
        return { value: v, eol: true };
      } else if (chars[i] === "\n" || i >= n) {
        i++;
        return { value: v, eol: true };
      }
      return { value: v, eol: false };
    }
    // Unquoted field: run to `;`, CRLF, or lone LF. Quotes are literal.
    while (i < n) {
      const c = chars[i];
      if (c === ";") {
        i++;
        return { value: v, eol: false };
      }
      if (c === "\r") {
        i++;
        if (chars[i] === "\n") i++;
        return { value: v, eol: true };
      }
      if (c === "\n") {
        i++;
        return { value: v, eol: true };
      }
      v += c;
      i++;
    }
    return { value: v, eol: true };
  };
  while (i < n) {
    const { value, eol } = readField();
    row.push(value);
    if (eol) finishRow();
  }
  if (row.length) finishRow();
  if (!rows.length) return [];
  const header = rows[0].map(clean);
  return rows.slice(1).map((r) => {
    const o = {};
    header.forEach((h, idx) => (o[h] = r[idx] != null ? r[idx] : ""));
    return o;
  });
}

/**
 * @param {Object} opts
 * @param {Object} opts.retained unused; the export is a complete snapshot
 * @returns {Promise<{chargers: Array, publishedAt: (string|null), retained: Object}>}
 */
export async function load() {
  const r = await fetchWithRetry(
    EXPORT_URL,
    {
      method: "POST",
      headers: {
        accept: "text/csv,application/json;q=0.9,*/*;q=0.8",
        "content-type": "application/json",
        "user-agent": "Mozilla/5.0 (compatible; charge-map sync)",
      },
      body: JSON.stringify({ model: null, soloConsolidado: true }),
      timeoutMs: FETCH_TIMEOUT_MS,
      tries: 3,
      onRetry: (s, w) => console.log(`es-ripree: retry after ${s} in ${w} ms`),
    },
  );
  if (!r.ok) throw new Error(`POST ${EXPORT_URL} -> ${r.status}`);
  const raw = Buffer.from(await r.arrayBuffer());
  const records = parseUtf16Csv(raw);
  if (!records.length) throw new Error("RIPREE export parsed empty");

  // Group rows by site (COD.INSTALACION). The export is one row per charging
  // point; the app's convention is one marker per site (strongest DC kW).
  const bySite = new Map();
  for (const rec of records) {
    const siteId = clean(rec["COD.INSTALACION"]);
    if (!siteId) continue;
    let site = bySite.get(siteId);
    if (!site) {
      site = {
        id: siteId,
        name: clean(rec["NOMBRE INSTALACION"]) || "unknown",
        cpo: stripParens(clean(rec["NOMBRE OPERADOR"])) || "unknown",
        address: clean(rec["DIRECCIÓN"]),
        postal_code: clean(rec["CODIGO POSTAL"]),
        city: clean(rec["MUNICIPIO"]),
        lat: Number(clean(rec["LATITUD"])),
        lon: Number(clean(rec["LONGITUD"])),
        max_kw: 0,
        connectors: new Set(),
        statuses: [],
        evse_ids: [],
      };
      bySite.set(siteId, site);
    }
    const kw = parseKw(rec["POTENCIA MAXIMA"]);
    if (!Number.isFinite(kw) || kw <= 0 || kw > MAX_PLAUSIBLE_KW) continue;
    const isDc = clean(rec["TIPO DE CARGA"]).toUpperCase().startsWith("DC");
    const plug = CONN_TO_PLUG[clean(rec["TIPO CONECTOR"]).toUpperCase()];
    if (isDc && plug) {
      if (kw > site.max_kw) site.max_kw = kw;
      site.connectors.add(plug);
    }
    const st = STATUS_MAP[clean(rec["ESTATUS"]).toUpperCase()];
    if (st) site.statuses.push(st);
    const evseId = clean(rec["COD. PUNTO DE RECARGA"]);
    if (evseId && site.evse_ids.length < 16) site.evse_ids.push(evseId);
  }

  const chargers = [];
  for (const s of bySite.values()) {
    if (!Number.isFinite(s.lat) || !Number.isFinite(s.lon)) continue;
    if (s.max_kw === 0) continue; // no DC point -> not for this map
    const status =
      s.statuses.includes("unavailable") ? "unavailable"
      : s.statuses[0] || "unknown";
    chargers.push({
      id: `es:ripree:${s.id}`,
      name: s.name,
      cpo: s.cpo,
      address: s.address,
      postal_code: s.postal_code,
      city: s.city,
      country: "ES",
      lat: s.lat,
      lon: s.lon,
      max_kw: s.max_kw,
      status,
      connectors: [...s.connectors],
      evse_ids: s.evse_ids,
      provider: "es-ripree",
      source: "MITECO RIPREE (national register, datos.gob.es)",
    });
  }
  if (!chargers.length) throw new Error("RIPREE export produced no sites");
  console.log(
    `[es-ripree] ${records.length} rows -> ${bySite.size} sites -> ${chargers.length} DC sites (pre data-rule)`,
  );
  return { chargers, publishedAt: null, retained: {} };
}
