/**
 * Heavy-duty-vehicle (HDV) marking — server side (issue-095, options A/E/F).
 *
 * The goal: an end user with a heavy truck sees exactly the locations that are
 * DESIGNED for HDV — a CCS site built for cars must never appear in the
 * heavy-duty list ("a truck could fit" ≠ "for trucks"). Usability ≠ design.
 *
 * This module is the SINGLE SERVER-SIDE SOURCE OF TRUTH for the name/address
 * half of that rule. The browser (public/js/app.js) keeps its own copy of the
 * same regexes; test/hdv-history.test.mjs asserts the two are byte-identical
 * so the pills the user sees and the flag the sync stamps can never drift.
 *
 * The structured half (operator vehicle-class fields, E) is set by the
 * providers as c.hdv = {source, class} BEFORE this runs; stampHdv() ORs in
 * the name/address signal, so a future EVSE in any feed is evaluated on
 * every sync: marker in the raw data OR unambiguous name/address -> hdv true.
 */

// ---- name/address signal — MUST stay byte-identical to public/js/app.js ----
// app.js writes the å as a literal character; keep that here (the parity test
// compares the raw line text).
const TRUCK_NAME_RE = /\b(truck|trucks|lkw|lastbil\w*|lasten|lastwagen|camions|camion|poids[ -]lourds|tungtransport)\b/i;
const TRUCK_ADDR_DEDICATED = /\b(lkw|lastwagen|lastbil\w*|poids[ -]lourds|tungtransport)\b/i;
const TRUCK_ADDR_AREA = /\b(truck|trucks|camion)\b/i;
const TRUCK_ADDR_ZONE = /\b(parking|parkplatz|stellplatz|depot|stop|zone|aire|hal|båsen)\b/i;
const TRUCK_ADDR_NOT = /\b(truck|trucks|lkw)\s*(possible|m\u00f6glich|mogelijk|mulig)\b/i;

/** Name/address half of the HDV predicate (same rules as app.js hasTruckSignal). */
export function hasTruckSignal(c) {
  if (TRUCK_NAME_RE.test(c.name || "")) return true;
  const ad = (c.address || "") + " " + (c.city || "");
  if (TRUCK_ADDR_DEDICATED.test(ad)) return true;
  if (TRUCK_ADDR_AREA.test(ad) && TRUCK_ADDR_ZONE.test(ad) && !TRUCK_ADDR_NOT.test(ad)) return true;
  return false;
}

// 1 MW (MCS) cabling exists for heavy vehicles; it is a design signal even
// when nothing else names the site (issue-095: "designed for HDV", not
// "could take a truck").
export function isMcs(c) {
  return (c.connectors || []).includes("mcs");
}

/** Full HDV predicate: operator field OR name/address OR 1 MW MCS. This is
 * the exact rule the browser applies (public/js/app.js), so the flag the sync
 * stores equals what the user sees. A CCS site built for cars matches none of
 * the three and stays unmarked. */
export function hasHdvSignal(c) {
  return hasTruckSignal(c) || isMcs(c);
}

/**
 * Stamp the hdv marker onto a merged charger list (single source of truth).
 * A record is HDV when a provider set the structured marker (E: vehicle-class
 * field) OR the name/address/1 MW rule fires (A + MCS). Run after dedupe so
 * exactly one sample per physical site; idempotent, safe to re-run on every
 * sync, so a FUTURE EVSE in any feed is evaluated and marked automatically.
 * The marker is a plain boolean `hdv: true` (absent = not HDV) so the whole
 * pipeline (merge -> redis/go-api/JSON) carries it opaquely; `hdv_source`
 * (set by the provider) records why, for the client tooltip.
 */
export function stampHdv(chargers) {
  for (const c of chargers) {
    if (c.hdv) continue; // structured operator signal already set by a provider
    if (hasHdvSignal(c)) c.hdv = true;
  }
  return chargers;
}

export function countHdv(chargers) {
  return chargers.filter((c) => c.hdv === true).length;
}

// ---- F: the "development over time" series -------------------------------
// One sample per UTC calendar day per country, written from the EXACT merged
// set that is persisted (k8s: after the chargers:<CC> write; single container:
// from the served state). Same-day re-runs overwrite in place (idempotent);
// a failed sync day writes nothing — an honest gap, never a fake zero.
export const HDV_HISTORY_CAP = 400; // ≈ 13.5 months of daily samples
export const hdvHistoryKey = (cc) => `hdv:history:${String(cc).toUpperCase()}`;
export const utcDay = () => new Date().toISOString().slice(0, 10);

export function makeHdvEntry(chargersOfCountry) {
  return { d: utcDay(), hdv: countHdv(chargersOfCountry), total: chargersOfCountry.length };
}

/** Pure upsert (file-backed single container): one entry per day, ascending, capped. */
export function upsertHdvDay(list, entry) {
  let out;
  const i = list.findIndex((e) => e.d === entry.d);
  if (i >= 0) out = [...list.slice(0, i), entry, ...list.slice(i + 1)];
  else out = [...list, entry];
  out.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  return out.length > HDV_HISTORY_CAP ? out.slice(out.length - HDV_HISTORY_CAP) : out;
}

export function upsertHdvDayMap(history, cc, entry) {
  const key = String(cc).toUpperCase();
  return { ...history, [key]: upsertHdvDay(history[key] || [], entry) };
}

/**
 * Redis adapter (k8s sync worker): idempotent same-day overwrite + trim.
 * `client` is any object with hSet/hLen/hGetAll/hDel — tests pass a fake.
 */
export async function appendHdvHistory(client, country, chargersOfCountry) {
  const key = hdvHistoryKey(country);
  const entry = makeHdvEntry(chargersOfCountry);
  await client.hSet(key, entry.d, JSON.stringify(entry));
  const len = await client.hLen(key);
  if (len > HDV_HISTORY_CAP) {
    const all = await client.hGetAll(key);
    const dates = Object.keys(all).sort();
    await client.hDel(key, ...dates.slice(0, len - HDV_HISTORY_CAP));
  }
}
