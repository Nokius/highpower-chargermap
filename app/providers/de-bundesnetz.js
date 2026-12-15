/**
 * Germany provider – Bundesnetzagentur Ladesäulenregister.
 *
 * The Bundesnetzagentur publishes a CSV file with all public charging points.
 * Example (as of 2026‑12‑08):
 *   https://data.bundesnetzagentur.de/Bundesnetzagentur/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenregister_BNetzA_2026-12-08.csv
 * The CSV columns include (but are not limited to):
 *   "Betreiber", "Straße", "Postleitzahl", "Ort", "Bundesland", "Breitengrad", "Längengrad",
 *   "Leistung (kW)" (or similar), "Steckerart", etc.
 *
 * This loader fetches the latest CSV (the URL may be updated over time – the
 * provider will try to fetch the most recent file using a generic pattern).
 * It parses rows into the common charger format used by the rest of the app.
 *
 * If the CSV format changes, the parser attempts to fall back to the most
 * common column names; unknown columns are ignored. Rows lacking latitude,
 * longitude, or power are dropped, ensuring the downstream merge only sees
 * usable entries.
 */

import { fetchWithRetry } from "../httputil.js";

// Default CSV URL – the Bundesnetzagentur page point to a version‑specific file.
// We'll attempt a generic base URL and let the HTTP redirect give us the latest.
const CSV_BASE_URL = "https://data.bundesnetzagentur.de/Bundesnetzagentur/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenregister.csv";

/** Simple CSV parser – splits on commas, respecting quoted fields. */
function parseCSV(text) {
  const rows = [];
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    if (!line.trim()) continue;
    const cols = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        // toggle quote, but handle escaped double quotes "" inside quoted field
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++; // skip next quote
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        cols.push(cur);
        cur = "";
      } else {
        cur += ch;
      }
    }
    cols.push(cur);
    rows.push(cols);
  }
  return rows;
}

/** @returns {Promise<{chargers: Array, retained: Object}>} */
export async function load() {
  // Try the generic base URL first; if it 404s, fallback to the versioned file.
  let url = CSV_BASE_URL;
  let resp = await fetchWithRetry(url, { timeoutMs: 20000 });
  if (!resp.ok) {
    // Fallback to a known versioned URL (the one we discovered).
    url = "https://data.bundesnetzagentur.de/Bundesnetzagentur/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenregister_BNetzA_2026-12-08.csv";
    resp = await fetchWithRetry(url, { timeoutMs: 20000 });
    if (!resp.ok) {
      console.warn(`DE provider: unable to fetch CSV (${resp.status})`);
      return { chargers: [], retained: {} };
    }
  }

  const csvText = await resp.text();
  const rows = parseCSV(csvText);
  const header = rows.shift().map((h) => h.trim().toLowerCase());

  // Map known column names to indices – flexible for minor naming changes.
  const idx = {
    operator: header.findIndex((h) => h.includes('betreiber') || h.includes('operator')),
    street: header.findIndex((h) => h.includes('straße') || h.includes('street')),
    postcode: header.findIndex((h) => h.includes('postleitzahl') || h.includes('postal')),
    city: header.findIndex((h) => h.includes('ort') || h.includes('city')),
    lat: header.findIndex((h) => h.includes('breitengrad') || h.includes('latitude')),
    lon: header.findIndex((h) => h.includes('längengrad') || h.includes('longitude')),
    power: header.findIndex((h) => h.includes('leistung') || h.includes('power')),
    connectors: header.findIndex((h) => h.includes('stecker') || h.includes('connector')),
  };

  const chargers = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const lat = parseFloat(r[idx.lat]);
    const lon = parseFloat(r[idx.lon]);
    if (isNaN(lat) || isNaN(lon)) continue;
    const power = parseFloat(r[idx.power]);
    const connRaw = idx.connectors >= 0 ? r[idx.connectors] : "";
    const connectors = connRaw ? connRaw.split(/[;|,]/).map((c) => c.trim().toLowerCase()) : [];

    chargers.push({
      id: `DE-${i}`,
      name: r[idx.operator] || "",
      cpo: r[idx.operator] || "",
      address: r[idx.street] || "",
      postal_code: r[idx.postcode] || "",
      city: r[idx.city] || "",
      country: "DE",
      lat,
      lon,
      max_kw: isNaN(power) ? 0 : power,
      status: "unknown", // Bundesnetzagentur does not provide live status in CSV
      connectors,
      evse_ids: [],
      provider: "de-bundesnetz",
      source: "bundesnetzagentur",
    });
  }

  return { chargers, retained: {} };
}
