/**
 * Germany provider — Bundesnetzagentur Ladesäulenregister (public CSV).
 *
 * The current file link is published on
 *   https://www.bundesnetzagentur.de/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenkarte/start.html
 * (a versioned URL like
 *   …/Ladesaeulenregister_BNetzA_2026-12-08.csv, ~56 MB, refreshed ~monthly).
 * We scrape that page for the current link and fall back to the last known
 * versioned URL. No auth, no key.
 *
 * File format (verified 2026-12-15):
 *   - semicolon-delimited, quoted fields, BOM, CRLF
 *   - ~10 metadata/preamble lines; the real header is the first line that
 *     starts with "Ladeeinrichtungs-ID"
 *   - one row per charging facility (Ladeeinrichtung); coordinates use the
 *     German decimal comma ("48,449424")
 *   - up to six connector slots (Steckertypen1..6 / Nennleistung Stecker1..6
 *     in kW / EVSE-ID1..6 / Public Key1..6); SteckertypenN may hold several
 *     semicolon-separated types
 *   - connector names are German prose: "DC Fahrzeugkupplung Typ Combo 2
 *     (CCS)", "DC CHAdeMO", "DC Megawatt Charging System (MCS)",
 *     "AC Typ 2 Steckdose", "AC Schuko", …
 *   - no live status; "In Betrieb" (the only state we care about) just
 *     means registered and operational
 *
 * Country ownership: DE (see merge.js).
 */

import { fetchWithRetry } from "../httputil.js";

const PAGE_URL =
  process.env.DE_BNETZA_PAGE_URL ||
  "https://www.bundesnetzagentur.de/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenkarte/start.html";
// Last known good file; used if the page scrape fails.
const FALLBACK_CSV_URL =
  process.env.DE_BNETZA_CSV_URL ||
  "https://data.bundesnetzagentur.de/Bundesnetzagentur/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenregister_BNetzA_2026-12-08.csv";
const FETCH_TIMEOUT_MS = 300_000;

/** German decimal ("48,449424") / plain decimal -> Number. */
function deNumber(s) {
  if (s == null) return NaN;
  return Number(String(s).trim().replace(",", "."));
}

/** Map the register's German connector names to our plug vocabulary. */
function plugsFromGermanType(t) {
  const s = t.toLowerCase();
  if (s.includes("megawatt") || s.includes("mcs")) return ["mcs"];
  if (s.includes("ccs") || s.includes("combo 2") || s.includes("combo2")) return ["ccs2"];
  if (s.includes("chademo")) return ["chademo"];
  if (s.includes("schuko") || s.includes("haushalts")) return ["domestic_f"];
  if (s.includes("typ 2") || s.includes("t2") || s.includes("type 2")) return ["type2"];
  if (s.includes("typ 1") || s.includes("t1") || s.includes("type 1")) return ["type1"];
  if (s.trim()) return [s.trim()]; // unknown -> keep verbatim (counts as DC)
  return [];
}

/**
 * Semicolon CSV parser (quote-aware). The register quotes fields that
 * themselves contain semicolons (e.g. the payment-systems column), so a
 * plain split(";") is not enough.
 * @param {string} text
 * @returns {string[][]}
 */
function parseSemiCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inq = false;
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // BOM
  const unquote = (s) => (s.startsWith('"') && s.endsWith('"') && s.length >= 2 ? s.slice(1, -1) : s);
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inq) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '""';
          i++;
        } else inq = false;
      } else field += ch;
    } else if (ch === '"') {
      inq = true;
    } else if (ch === ";") {
      row.push(unquote(field));
      field = "";
    } else if (ch === "\n") {
      row.push(unquote(field));
      field = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else if (ch !== "\r") {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(unquote(field));
    rows.push(row);
  }
  return rows;
}

/** Find the current versioned CSV link on the download page. */
async function resolveCsvUrl() {
  try {
    const r = await fetchWithRetry(PAGE_URL, { timeoutMs: 30_000, tries: 2 });
    if (!r.ok) return FALLBACK_CSV_URL;
    const html = await r.text();
    const m = html.match(/https:\/\/data\.bundesnetzagentur\.de\/[^"'\s>]+Ladesaeulenregister_BNetzA_[0-9][0-9\-]*\.csv/);
    return m ? m[0] : FALLBACK_CSV_URL;
  } catch {
    return FALLBACK_CSV_URL;
  }
}

/** @returns {Promise<{chargers: Array, retained: Object}>} */
export async function load() {
  const csvUrl = await resolveCsvUrl();
  const res = await fetchWithRetry(csvUrl, {
    headers: { accept: "text/csv,*/*", "user-agent": "charge-map/0.1" },
    timeoutMs: FETCH_TIMEOUT_MS,
    onRetry: (s, w) => console.log(`de-bundesnetz: retry after ${s} in ${w} ms`),
  });
  if (!res.ok) throw new Error(`GET ${csvUrl} -> ${res.status}`);
  // The register is versioned by publication date in the file name
  // (…Ladesaeulenregister_BNetzA_2026-12-08.csv) — that is the data's
  // publication date.
  const publishedAt =
    /Ladesaeulenregister_BNetzA_(\d{4}-\d{2}-\d{2})\.csv/.exec(csvUrl)?.[1] || null;
  const text = await res.text();

  const rows = parseSemiCsv(text);
  // The real header is the first row starting with "Ladeeinrichtungs-ID"
  // (there are preamble lines above it).
  const headerIdx = rows.findIndex((r) => (r[0] || "").includes("Ladeeinrichtungs-ID"));
  if (headerIdx < 0) throw new Error("BNetzA header row not found");
  const header = rows[headerIdx];
  const col = (name) => header.findIndex((h) => h.toLowerCase().includes(String(name).toLowerCase()));

  const iId = col("Ladeeinrichtungs-ID");
  const iBetreiber = col("Betreiber");
  const iName = col("Anzeigename");
  const iStatus = col("Status");
  const iStreet = col("Straße");
  const iHouse = col("Hausnummer");
  const iAddOn = col("Adresszusatz");
  const iPlz = col("Postleitzahl");
  const iOrt = col("Ort");
  const iLat = col("Breitengrad");
  const iLon = col("Längengrad");
  // per-connector slots (Steckertypen1..6, Nennleistung Stecker1..6, EVSE-ID1..6)
  const slotTypes = [1, 2, 3, 4, 5, 6].map((k) => col(`Steckertypen${k}`));
  const slotPower = [1, 2, 3, 4, 5, 6].map((k) => col(`Nennleistung Stecker${k}`));
  const slotEvse = [1, 2, 3, 4, 5, 6].map((k) => col(`EVSE-ID${k}`));

  const chargers = [];
  for (let i = headerIdx + 1; i < rows.length; i++) {
    const r = rows[i];
    const id = (r[iId] || "").trim();
    if (!id) continue;

    // Only facilities that are actually in service.
    if (iStatus >= 0 && r[iStatus] && !/in\s*betrieb/i.test(r[iStatus])) continue;

    const lat = deNumber(r[iLat]);
    const lon = deNumber(r[iLon]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    // One facility can list up to six connector slots; a slot may hold
    // several semicolon-separated types. Power belongs to the slot.
    const connectors = new Set();
    const perType = new Map(); // plug name -> { n, kw } (additive enrichment, issue 144/S2)
    let nConnectors = 0;
    const evses = [];
    let best = 0;
    for (let k = 0; k < 6; k++) {
      const t = r[slotTypes[k]];
      if (t == null || !t.trim()) continue;
      const kw = deNumber(r[slotPower[k]]);
      const power = Number.isFinite(kw) ? kw : 0;
      if (power > 3000) continue; // corrupt value -> ignore
      for (const t2 of t.split(";")) {
        for (const p of plugsFromGermanType(t2)) {
          if (p && !p.startsWith("ac")) {
            connectors.add(p);
            nConnectors += 1;
            const dt = perType.get(p) || { n: 0, kw: 0 };
            dt.n += 1;
            if (power > dt.kw) dt.kw = power;
            perType.set(p, dt);
          }
        }
      }
      const ev = slotEvse[k] >= 0 ? (r[slotEvse[k]] || "").trim() : "";
      if (ev) evses.push(ev);
      if (power > best) best = power;
    }
    if (!connectors.size) continue; // AC-only or no data — not for this map

    const betreiber = (r[iBetreiber] || "").trim();
    const name = (r[iName] || "").trim() || betreiber;
    const addressParts = [r[iHouse] ? `${r[iStreet] || ""} ${r[iHouse]}`.trim() : r[iStreet] || ""];
    if (r[iAddOn]) addressParts.push(r[iAddOn]);

    chargers.push({
      id: `de:bnetza:${id}`,
      name,
      cpo: betreiber || "unknown",
      address: addressParts.filter(Boolean).join(", "),
      postal_code: r[iPlz] || "",
      city: r[iOrt] || "",
      country: "DE",
      lat,
      lon,
      max_kw: best,
      status: "unknown", // the register carries no live availability
      connectors: [...connectors],
      n_connectors: nConnectors,
      connectors_detail: [...perType.entries()]
        .map(([type, t]) => ({ type, n: t.n, kw: t.kw, available: 0, in_use: 0, faulted: 0, status_known: 0 }))
        .sort((a, b) => b.kw - a.kw),
      evse_ids: evses,
      n_evse: evses.length,
      provider: "de-bundesnetz",
      source: "Bundesnetzagentur Ladesäulenregister",
    });
  }
  if (!chargers.length) throw new Error("BNetzA CSV parsed empty");

  return { chargers, publishedAt, retained: {} };
}
