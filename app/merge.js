/**
 * Provider merge layer: combines per-country data sources into one charger
 * list with a single owner per country (no duplicate data for a country).
 *
 * Ownership:
 *   CH -> swiss-ocpi    (ich-tanke-strom.ch, official BFE/swisstopo platform)
 *   FI -> finland-afir  (Digitraffic AFIR national access point)
 *   NL -> ndw-ocpi      (opendata.ndw.nu, Rijkswaterstaat)
 *   BE -> be-eco-nap    (transportdata.be NAP, Eco-Movement DATEX II v3)
 *   IE -> ie-tii        (TII national OCPI service, data.gov.ie)
 *   FR -> fr-irve       (Base nationale des IRVE, data.gouv.fr)
 *   PL -> pl-eipa       (UDT EIPA register, eipa.udt.gov.pl)
 *   LT -> lt-vialietuva (data.gov.lt / ev.vialietuva.lt, DATEX2 publication)
 *   DE -> de-bundesnetz (Bundesnetzagentur Ladesäulenregister CSV)
 *   SE -> se-nobil        (NOBIL national register, countrycode=SWE, shared key)
 *   CY -> cy-traffic4cyprus (fixcyprus.cy DATEX-II XML)
 *   PT -> pt-mobie    (MOBI.Data national access point)
 *   ES -> es-ripree   (MITECO RIPREE national register, datos.gob.es, keyless daily export)
 *   GR -> gr-ypfahi   (Μ.Υ.Φ.Α.Η., data.gov.gr)
 *   MT -> mt-rews     (REWS “Charge My Ride” register)
 *   AT -> at-ladestellen (E-Control Ladesäulenregister export)
 *   DK -> dk-danish-nap  (Eco-Movement Danish NAP, DATEX II v3, Bearer token — see API_KEYS.md)
 *   TR -> tr-epdk     (EPDK national register, keyless API gateway)
 *
 * Not yet covered (see API_KEYS.md / DATA_SOURCES.md): EE, LV, SI, SK, HU, LU,
 * RO, HR, BG (no keyless feed found yet), IT (data exists but not yet
 * machine-readable — see tools/research/future-sources.md).
 *
 * Rules:
 *  - a provider may only contribute points in the countries it owns;
 *  - points outside a provider's owned countries are dropped;
 *  - duplicate detection is a backstop: if two sources did ever yield the
 *    same (country, lat, lon), the owner's copy wins;
 *  - a provider failure must not blank a country: the server keeps the
 *    merged list and re-serves it ("stale-cache"); providers that need
 *    cross-refresh state (e.g. the Swiss status map) keep it in `retained`.
 *  - the cache file therefore holds each charger exactly once.
 */

import { load as loadSwiss } from "./providers/swiss-ocpi.js";
import { stampHdvCpoTiers } from "./hdv-cpos.mjs";
import { load as loadFinland } from "./providers/finland-afir.js";
import { load as loadNetherlands } from "./providers/ndw-ocpi.js";
import { load as loadBelgium } from "./providers/be-eco-nap.js";
import { load as loadDenmark } from "./providers/dk-danish-nap.js";
import { load as loadIreland } from "./providers/ie-tii.js";
import { load as loadFrance } from "./providers/fr-irve.js";
import { load as loadPoland } from "./providers/pl-eipa.js";
import { load as loadLithuania } from "./providers/lt-vialietuva.js";
import { load as loadGermany } from "./providers/de-bundesnetz.js";
import { load as loadSweden } from "./providers/se-nobil.js";
import { load as loadCyprus } from "./providers/cy-traffic4cyprus.js";
import { load as loadPortugal } from "./providers/pt-mobie.js";
import { load as loadSpain } from "./providers/es-ripree.js";
import { load as loadGreece } from "./providers/gr-ypfahi.js";
import { load as loadMalta } from "./providers/mt-rews.js";
import { load as loadAustria } from "./providers/at-ladestellen.js";
import { load as loadTurkey } from "./providers/tr-epdk.js";
import { load as loadUK } from "./providers/gb-eco-movement.js";
import { load as loadMFG } from "./providers/gb-mfg.js";
import { load as loadFastnedUK } from "./providers/gb-fastned.js";
import { load as loadBeEV } from "./providers/gb-be-ev.js";
import { load as loadOspreyUK } from "./providers/gb-osprey.js";
import { load as loadGridserveUK } from "./providers/gb-gridserve.js";
import { load as loadNoNobil } from "./providers/no-nobil.js";
import { sourceForProvider, tierForProvider } from "./source-meta.js";

/**
 * We map DC fast chargers: the dataset keeps sites that (a) have at least
 * one DC connector and (b) report a max power of MIN_KW or more. AC-only
 * sites (type 2, Schuko, …) and sites with unknown power are dropped.
 * Connector names below are normalized by the providers; raw OCPI
 * standards are listed too as a backstop.
 */
export const MIN_KW = 300;
const AC_CONNECTORS = new Set([
  "type2",
  "type2_socket",
  "type2_cable",
  "type1",
  "domestic_f",
  "domestic_b",
  "type_j",
  "iec_62196_t2",
  "iec_62196_t2_socket",
  "iec_62196_t2_cable",
  "iec_62196_t1",
]);

export function isDCCapable(c) {
  const cs = c.connectors;
  if (!cs || !cs.length) return false;
  return cs.some((p) => !AC_CONNECTORS.has(String(p).toLowerCase()));
}

/**
 * Per-country plausibility box [latMin, latMax, lonMin, lonMax] — generous
 * enough to hold the full country INCLUDING its islands and overseas
 * territories, tight enough to reject a corrupt coordinate. A national
 * register is authoritative for its own country, so a point far outside it is
 * a data error (issue-019: the E-Control file listed an Austrian charger at
 * 12.4°N 47.4°E = Saudi Arabia, which made the map's fitBounds zoom the whole
 * world out). Boxes verified against the live set: they drop exactly the one
 * bad point and keep every legitimate one (Azores, Madeira, Greek islands,
 * Istanbul, …).
 */
const EUROPE_BOX = {
  CH: [45.7, 48.1, 5.8, 10.6],
  FI: [58.8, 69.6, 19.5, 31.5],
  NL: [50.6, 53.7, 3.2, 7.5],
  BE: [49.4, 51.7, 1.8, 6.6],
  IE: [51.3, 55.6, -11, -5.8],
  FR: [41.3, 51.4, -5.3, 9.8],
  PL: [48.9, 55.2, 13.5, 24.5],
  LT: [53.8, 56.7, 20.8, 26.9],
  DE: [47.0, 55.2, 5.7, 15.2],
  SE: [55.1, 69.6, 10.7, 24.6],
  // DK: mainland S (Fyn ~55.0) to N (Frederikshavn ~57.75), W (Fyn/Funen
  //  ~8.0) to E (Bornholm 15.2); margin covers all the islands.
  DK: [54.7, 57.9, 7.8, 15.4],
  CY: [34.3, 35.9, 31.8, 34.8],
  PT: [32.4, 42.3, -31.6, -6.1], // mainland + Azores + Madeira
  // ES: mainland (36–43.8N, -9.3E..4.3E) + Balearics (lon to 4.3E) + Canaries
  // (27.7–28.5N, -18E..-13.4E). Generous to hold the isles, like the PT box.
  ES: [27.4, 43.9, -18.4, 4.6], // mainland + Balearics + Canaries
  GR: [34.7, 42.0, 19.1, 27.6], // + Ionian/Aegean islands
  MT: [35.7, 36.1, 14.0, 14.7],
  AT: [46.2, 49.2, 9.1, 17.4],
  TR: [35.7, 42.3, 25.4, 45.1],
  // GB: Great Britain (Shetland ~60.8N, Scilly Isles ~49.9N) + Northern
  // Ireland, generous to hold the isles, tight enough to drop a corrupt point.
  GB: [49.9, 60.9, -8.6, 1.8],
  // NO: measured extent of the NOBIL register (mainland: Lindesnes 58.0N
  // to Nordkapp 71.0N, 4.9E to 31.1E) with a margin. No Svalbard/Jan Mayen
  // charging points are in the feed; the box still holds the full country.
  NO: [57.4, 71.7, 4.2, 31.8],
};

/** True if a charger's coordinates are plausible for its country (no box -> no opinion). */
export function isPlausible(c) {
  const box = EUROPE_BOX[c.country];
  if (!box || c.lat == null || c.lon == null) return true;
  return c.lat >= box[0] && c.lat <= box[1] && c.lon >= box[2] && c.lon <= box[3];
}

/**
 * The full dataset rule (applied identically by the merge layer and the
 * per-country worker so both modes produce the same map): DC-capable, known
 * power ≥ MIN_KW, and a geographically plausible coordinate for its country.
 */
export function passesDataRule(c) {
  return c.max_kw >= MIN_KW && isDCCapable(c) && isPlausible(c);
}

/**
 * Collapse a list of chargers to one marker per ~11 m coordinate point, keeping
 * the STRONGEST (highest max_kw) charger at each point. Used both by the single
 * container merge and by the per-country sync worker, so both modes produce the
 * same map — otherwise the micro-service path would leave overlapping markers
 * (e.g. a 300 kW charger next to a 400 kW one at the same address).
 * @param {Array} chargers
 * @returns {Array} the de-duplicated list, sorted by power (desc)
 */
export function dedupeChargers(chargers) {
  const byPoint = new Map(); // country|lat|lon -> charger
  for (const c of chargers) {
    const key = `${c.country}|${c.lat.toFixed(4)}|${c.lon.toFixed(4)}`; // ~11 m
    const prev = byPoint.get(key);
    if (!prev || c.max_kw > prev.max_kw) byPoint.set(key, c);
  }
  return [...byPoint.values()].sort((a, b) => b.max_kw - a.max_kw);
}

/**
 * Guarantee every charger carries a UNIQUE id — the invariant the whole
 * rest of the system relies on: the client keeps its markers in a `Map`
 * keyed by `id` and the Go API keys the per-country Redis hash on `id`, so
 * a duplicate id silently overwrites one station with another
 * (last-write-wins). That is how a Shell station ended up inside the IONITY
 * filter (issue-064, NL: NDW's loc.id is per-party, not global).
 * Providers are expected to mint unique ids themselves (e.g. ndw-ocpi uses
 * `party_id:loc.id`); this is the backstop so a future provider that ships
 * colliding ids can never again make one CPO render another's stations.
 * Collisions get a `-2`, `-3`, … suffix (deterministic: input order) and a
 * warning names the provider so the root cause can be fixed at the source.
 * @param {Array} chargers
 * @returns {Array} the same chargers with unique ids (reassigned in place)
 */
export function ensureUniqueIds(chargers) {
  const seen = new Map(); // id -> count
  const offenders = []; // providers of the chargers that had to be renamed
  for (const c of chargers) {
    const n = seen.get(c.id) || 0;
    seen.set(c.id, n + 1);
    if (n > 0) { c.id = `${c.id}-${n + 1}`; offenders.push(c.provider); }
  }
  if (offenders.length) {
    const byProv = {};
    for (const p of offenders) byProv[p] = (byProv[p] || 0) + 1;
    console.warn(`merge: ${offenders.length} duplicate charger id(s) disambiguated ${JSON.stringify(byProv)} — fix the provider's id generation (issue-064)`);
  }
  return chargers;
}

/**
 * One country can have more than one provider — GB does: the Eco-Movement
 * PCPR (operator fleets, token-gated) and MFG EV Power's keyless open-data
 * feed (issue-067), Fastned UK's own OCPI API (gb-fastned, issue-069) and
 * Be.EV via the Fuuse open-data proxy (gb-be-ev, issue-070). OWNERSHIP names the PRIMARY owner per country: it keys
 * the per-country sync worker (providerForCountry / COUNTRY_TO_PROVIDER),
 * the per-country Redis hashes in micro-service mode, and the Go API's
 * country list. Secondary providers join the same country slice in
 * single-container mode, and in micro-service mode the owner's sync worker
 * loads every provider registered for its country (see sync-country.js).
 */
export const OWNERSHIP = {
  CH: "swiss-ocpi",
  FI: "finland-afir",
  NL: "ndw-ocpi",
  BE: "be-eco-nap", // Eco-Movement Belgian NAP (Bearer token; the AFIR Article 20 register, replaces the road.io OCPI snapshot)
  DK: "dk-danish-nap", // Eco-Movement Danish NAP (Bearer token; unblocks the old SSO-gated du-portal path)
  IE: "ie-tii",
  FR: "fr-irve",
  PL: "pl-eipa",
  LT: "lt-vialietuva",
  DE: "de-bundesnetz",
  SE: "se-nobil",
  CY: "cy-traffic4cyprus",
  PT: "pt-mobie",
  ES: "es-ripree", // MITECO RIPREE national register (datos.gob.es, keyless daily export)
  GR: "gr-ypfahi",
  MT: "mt-rews",
  AT: "at-ladestellen",
  TR: "tr-epdk",
  GB: "gb-eco-movement",
  NO: "no-nobil",
};

export const PROVIDERS = {
  "swiss-ocpi": { load: loadSwiss, countries: ["CH"] },
  "finland-afir": { load: loadFinland, countries: ["FI"] },
  "ndw-ocpi": { load: loadNetherlands, countries: ["NL"] },
  "be-eco-nap": { load: loadBelgium, countries: ["BE"] },
  "dk-danish-nap": { load: loadDenmark, countries: ["DK"] },
  "ie-tii": { load: loadIreland, countries: ["IE"] },
  "fr-irve": { load: loadFrance, countries: ["FR"] },
  "pl-eipa": { load: loadPoland, countries: ["PL"] },
  "lt-vialietuva": { load: loadLithuania, countries: ["LT"] },
  "de-bundesnetz": { load: loadGermany, countries: ["DE"] },
  "se-nobil": { load: loadSweden, countries: ["SE"] },
  "cy-traffic4cyprus": { load: loadCyprus, countries: ["CY"] },
  "pt-mobie": { load: loadPortugal, countries: ["PT"] },
  "es-ripree": { load: loadSpain, countries: ["ES"] },
  "gr-ypfahi": { load: loadGreece, countries: ["GR"] },
  "mt-rews": { load: loadMalta, countries: ["MT"] },
  "at-ladestellen": { load: loadAustria, countries: ["AT"] },
  "tr-epdk": { load: loadTurkey, countries: ["TR"] },
  "gb-eco-movement": { load: loadUK, countries: ["GB"] },
  "gb-mfg": { load: loadMFG, countries: ["GB"] },
  "gb-fastned": { load: loadFastnedUK, countries: ["GB"] },
  "gb-be-ev": { load: loadBeEV, countries: ["GB"] },
  "gb-osprey": { load: loadOspreyUK, countries: ["GB"] },
  "gb-gridserve": { load: loadGridserveUK, countries: ["GB"] },
  "no-nobil": { load: loadNoNobil, countries: ["NO"] },
};

/**
 * Every provider name that supplies chargers in a given country (the owner
 * plus any secondaries, e.g. GB → gb-eco-movement + gb-mfg + gb-fastned +
 * gb-be-ev). The ownership
 * backstop below admits all of them; the Go API uses this to know a country
 * can carry several `metadata:sources:*` rows.
 */
export function providersForCountry(country) {
  const cc = String(country || "").toUpperCase();
  return Object.keys(PROVIDERS).filter((name) => PROVIDERS[name].countries.includes(cc));
}

export function providerNames() {
  return Object.keys(PROVIDERS);
}

/** Country code -> owner provider (inverse of OWNERSHIP). */
export const COUNTRY_TO_PROVIDER = Object.fromEntries(
  Object.entries(OWNERSHIP).map(([country, provider]) => [country.toUpperCase(), provider]),
);

/**
 * Resolve an ISO-2 country code to its owner provider.
 * Returns { name, provider } or null if nothing is registered for that
 * country. Used by the per-country sync worker (app/sync-country.js).
 */
export function providerForCountry(country) {
  const name = COUNTRY_TO_PROVIDER[String(country || "").toUpperCase()];
  return name ? { name, provider: PROVIDERS[name] } : null;
}

// CPO brand normalization — module scope (not inside mergeAll) so BOTH merge
// paths apply it: the single-container merge (mergeAll) and the k8s per-country
// sync worker (sync-country.js), which writes the Redis hashes the Go API
// serves. The k8s path originally skipped this step and wrote raw operator
// names ("circle k", "mercedes-benz high-power charging") into Redis, so the
// Go shape diverged from the Node shape and half the CPO Top 20 / many logos
// never matched a data key (issue-125).

const CPO_ALIASES = { edri: "e.on", vincharge: "eliso", bilkraft: "eviny", q8h: "q8", power: "powerdot", iberdrola: "charging", "charg-electra": "electra", "gridserve-grd": "gridserve", lir: "z-kw", heavy: "q8", eon: "e.on", "re&amp;go": "re&go", zes: "electrip" }; // "GRIDSERVE-GRD" (party id) = Gridserve (issue-140); SE NOBIL spells the Z-kW brand (lirteknik.se) as "LIR Teknik AB / Z-kW …" (first word lir) (issue-143); "Heavy Duty OKQ8 SE" (first word heavy) is Q8's truck arm in SE — one q8 row (issue-143). "BEV_R CHARGE" is its own CPO (bevr.se) — no alias; the register lists one E.ON site as bare "Eon" (Norrköping Importgatan 2) while the rest say "E.ON" (issue-143). TR: the EPDK register renamed the ZES operator to Electrip (electripglobal.com) in a 2026 rebrand — the alias collapses any pre-rebrand raw value at write time onto the one current key. Like the other rebrands, a client still holding a pre-rebrand payload shows a letter badge for those rows until it refetches; the manifest entry is pruned once no live data carries the key.

/**
 * Normalise a CPO/operator name to its canonical first-word brand key:
 * lowercase, drop a trailing ISO-2 country token, keep the brand word
 * (re-joining hyphenated continuations), strip glued punctuation, remove
 * diacritics, then apply CPO_ALIASES. Idempotent — safe to run at write
 * time (sync) and again at merge time without drift. Falsy input passes
 * through; an operator named after a country ("AT") keeps its own key.
 */
export const normalizeCPO = (cpo) => {
  if (!cpo) return cpo;
  // Lower‑case the whole string and strip any trailing country/region token.
  let parts = cpo.toLowerCase().split(/\s+/);
  const possibleCountry = parts[parts.length - 1].toUpperCase();
  // Drop the last token if it matches a known ISO‑2 country code — but only
  // when there is a brand word left (an operator named after a country,
  // e.g. "AT", must keep its key rather than collapse to undefined).
  if (Object.keys(OWNERSHIP).includes(possibleCountry) && parts.length > 1) {
    parts = parts.slice(0, -1);
  }
  let first = parts[0];
  // Some feeds break hyphenated brands on the space ("Mercedes- Benz AG")
  // — re-join continuation tokens while the brand word is pending them.
  for (const t of parts.slice(1)) {
    if (first.endsWith("-")) first += t;
    else break;
  }
  // "Eleport, UAB" leaves a trailing comma glued to the first word — strip
  // it so "eleport" and "eleport," collapse to one CPO.
  first = first.replace(/[;,]+$/, "");
  // Normalize Unicode: decompose (NFD) and remove combining diacritical marks.
  // This handles Turkish dotted İ (U+0130) which lowercases to i+combining dot,
  // and other accented characters (ö, ü, ş, ç, etc.) -> o, u, s, c.
  first = first.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  // Return the first word (brand) – this collapses "Allego FR" and "Allego".
  first = CPO_ALIASES[first] || first;
  return first;
};

/**
 * @param {Object} opts
 * @param {Object} opts.retained  retained state from previous refresh:
 *   { "<provider>": { retained: {...} }, ... }
 * @param {Array} [opts.prevChargers] last merged charger list, used so a
 *   provider that fails this round still re-serves its country's chargers
 * @param {Object} [opts.prevSourceInfo] previous per-source freshness map
 *   (from the last refresh), used to decide which sources are due
 * @param {number|null} [opts.maxAgeMs] override the per-source refresh
 *   interval; `0` forces a full re-fetch of every source
 * @returns {Promise<{chargers: Array, retained: Object, stats: Object, sourceInfo: Object}>}
 */
export async function mergeAll({ retained = {}, prevChargers = [], prevSourceInfo = null, maxAgeMs = null } = {}) {
  const chargers = [];
  const retainedOut = {};
  const stats = {};
  // Carry the previous run's per-source freshness in so `isDue` can compare
  // against the last time each source was actually fetched (not this run).
  // Drop entries for providers that no longer exist in the registry (a rename /
  // replacement, e.g. be-roadio -> be-eco-nap): the old key would otherwise
  // survive in the cache and surface as a ghost row on the sources page.
  const sourceInfo = { ...(prevSourceInfo || {}) };
  for (const k of Object.keys(sourceInfo)) {
    if (!PROVIDERS[k]) delete sourceInfo[k];
  }

  // Some operator names in the raw feeds are brand aliases of another CPO we
  // already track — map them to the canonical key so one company shows up once
  // in the CPO filter. Applied AFTER the first-word chop (see normalizeCPO).
  // edri: "E.ON Drive" (issue-021) — "EDRI Poland" in the PL register is
  //   E.ON's EV-charging brand (edri.com), same company as its German stations.
  // vincharge: the BNetzA register lists "VINCharge 1/2/3 GmbH" as separate
  //   operators — sub-brands of eliso GmbH (issue-054), so they collapse into
  //   the existing "eliso" CPO (which already covers eliso GmbH et al.).
  // bilkraft: the DE register still spells Eviny by its pre-rebrand name
  //   "Bilkraft" while NOBIL (NO) says "Eviny" — one company, two first words
  //   (issue-075). DE keeps its own website (eviny.de) and NO links to
  //   hurtiglading.eviny.no; the manifest carries both via `domains`.
  // q8h: the Danish NAP spells one truck station "Q8H" where its siblings
  //   say "Q8" — same company (Q8 Danmark A/S), one first-word drift
  //   (issue-093). The manifest keeps a `q8h` entry so a stale pre-alias
  //   cache still resolves to a logo.
  // power: the PT/FR/PL registers spell the operator "Power Dot" (a space),
  //   whose first word is "power"; the Belgian NAP spells it "Powerdot" (no
  //   space) -> key "powerdot". Same company (issue-098) — fold "power" into
  //   "powerdot" so one filter row covers all its stations. Cannot catch the
  //   distinct powercharge/powergo/powerpal/powerup keys (different first
  //   words). The manifest keeps a `power` entry for stale pre-alias caches.
  //   iberdrola: the ES RIPREE register spells IBERDROLA's retail charging as
  //   "IBERDROLA CLIENTES" (key "iberdrola"); its BP-Pulse arm is the "CHARGING
  //   TOGETHER" operator (key "charging"), already branded "IBERDROLA | BP
  //   PULSE". One company (issue-099) — fold iberdrola into charging so the
  //   filter shows one row with one logo/site link. Cannot catch the distinct
  //   iberdrola-prefixed keys of other operators.
  // "charg-electra": the ES register spells the Electra brand "CHARG-ELECTRA
  //   SPAIN SL" — the first-word chop keeps the hyphenated "charg-electra",
  //   which the electra manifest entry (key "electra") never matches. Alias it
  //   to "electra" so the merged dataset only ever carries the "electra" key
  //   and the filter shows one row with the logo + go-electra.com (issue-099).

  // Refresh cadence: by default re-fetch only the sources whose tier says it
  // is due (live feeds every 6 h, static registers every 24 h) and reuse the
  // last merged data for the rest — so the big daily feeds are NOT re-pulled
  // just because a live feed is fresh. `maxAgeMs: 0` (forced) re-fetches
  // everything.
  const isDue = (name) => {
    if (maxAgeMs === 0) return true;
    const prevInfo = sourceInfo[name];
    if (!prevInfo?.fetchedAt) return true; // never fetched (first run) -> due
    const interval = (maxAgeMs != null ? maxAgeMs : tierForProvider(name).intervalMs);
    return Date.now() - new Date(prevInfo.fetchedAt).getTime() > interval;
  };

  // Backoff periods (milliseconds) for different error types.
  const BACKOFF = {
    rateLimit: 5 * 60 * 60 * 1000,  // 5 hours for 429
    serverError: 2 * 60 * 60 * 1000, // 2 hours for 5xx
    notFound: 24 * 60 * 60 * 1000,   // 24 hours for 404 (backend may be gone)
    default: 2 * 60 * 60 * 1000,     // 2 hours for other errors
  };

  // Helper to wrap provider.load() with a timeout so a slow/hanging provider
  // doesn't block others. The timeout is generous (90s) to accommodate large
  // feeds (FR ~54k, NL ~90k) but prevents indefinite blocking.
  const withTimeout = async (name, loadFn) => {
    const timeoutMs = 90_000;
    const timeout = new Promise((_, reject) =>
      setTimeout(() => reject(new Error(`timeout after ${timeoutMs / 1000}s`)), timeoutMs)
    );
    return Promise.race([loadFn(), timeout]);
  };

  // Helper to determine backoff period based on error type.
  const getBackoffMs = (errorMsg) => {
    if (!errorMsg) return BACKOFF.default;
    if (errorMsg.startsWith("RATE_LIMIT:")) return BACKOFF.rateLimit;
    if (errorMsg.includes("404")) return BACKOFF.notFound;
    if (errorMsg.includes("5") && errorMsg.includes(" after ")) return BACKOFF.serverError;
    return BACKOFF.default;
  };

  for (const [name, provider] of Object.entries(PROVIDERS)) {
    const prev = retained[name] || {};
    const prevInfo = sourceInfo[name];
    
    // Check for backoff due to persistent errors (rate-limit, 404, 5xx, etc.).
    // If the previous fetch failed, calculate if we're still in the backoff window.
    if (prevInfo?.error) {
      const backoffMs = getBackoffMs(prevInfo.error);
      const lastFetch = prevInfo.fetchedAt ? new Date(prevInfo.fetchedAt).getTime() : 0;
      const backoffUntil = lastFetch + backoffMs;
      
      if (Date.now() < backoffUntil) {
        const minsLeft = Math.round((backoffUntil - Date.now()) / 60000);
        const hoursLeft = Math.round((backoffUntil - Date.now()) / 3600000 * 10) / 10;
        console.log(`provider ${name}: backoff due to "${prevInfo.error}", skipping for ${minsLeft < 60 ? minsLeft + ' min' : hoursLeft + ' h'} more`);
        // Keep the cached data and mark as backing off.
        const allowed = new Set(provider.countries);
        const mine = prevChargers
          .filter((c) => c.provider === name && allowed.has(c.country))
          .map((c) => {
            c.cpo = normalizeCPO(c.cpo);
            if (c.cpo === "borenco") c.cpo = "5sarj";
            return c;
          });
        sourceInfo[name] = {
          ...prevInfo,
          error: `backing off (${minsLeft < 60 ? minsLeft + ' min' : hoursLeft + ' h'} left): ${prevInfo.error}`,
        };
        stats[name] = { kept: mine.length, backingOff: true, error: prevInfo.error };
        retainedOut[name] = prev.retained ? { retained: prev.retained } : {};
        chargers.push(...mine.filter((c) => passesDataRule(c)));
        continue;
      }
      console.log(`provider ${name}: backoff expired for "${prevInfo.error}", will retry`);
    }
    
    // Reuse the last good data for this source if it was fetched recently and
    // we are not doing a full refresh. Keeps the heavy daily feeds quiet while
    // the live feeds turn over on their own (shorter) schedule.
    if (maxAgeMs !== 0 && prevInfo?.fetchedAt && prevInfo.error == null && !isDue(name)) {
      const allowed = new Set(provider.countries);
      const mine = prevChargers
        .filter((c) => c.provider === name && allowed.has(c.country))
        .map((c) => {
          c.cpo = normalizeCPO(c.cpo);
          // Same post-normalization fix-up for reused data.
          if (c.cpo === "borenco") c.cpo = "5sarj";
          return c;
        });
      const good = mine.filter((c) => passesDataRule(c));
      // Carry the source's existing freshness forward (its real fetchedAt /
      // publishedAt), so per-source staleness is reported honestly.
      sourceInfo[name] = {
        country: prevInfo.country,
        publisher: prevInfo.publisher,
        source: prevInfo.source,
        url: prevInfo.url,
        desc: prevInfo.desc,
        tier: prevInfo.tier || "daily",
        fetchedAt: prevInfo.fetchedAt,
        publishedAt: prevInfo.publishedAt || null,
        fetched: prevInfo.fetched ?? good.length,
        kept: good.length,
        error: null,
      };
      stats[name] = { kept: good.length, reused: true };
      retainedOut[name] = prev.retained ? { retained: prev.retained } : {};
      chargers.push(...good);
      continue;
    }

    try {
      const result = await withTimeout(name, () => provider.load({ retained: prev.retained || {}, prevChargers }));
      const allowed = new Set(provider.countries);
      const mine = result.chargers.filter((c) => allowed.has(c.country));
      stats[name] = { fetched: result.chargers.length, kept: mine.length };
      // Per-source freshness metadata for the data-sources page / status API:
      // fetchedAt = when WE last pulled it; publishedAt = when the publisher
      // last refreshed the data (if the feed carries a stamp).
      const src = sourceForProvider(name) || {};
      sourceInfo[name] = {
        country: src.country,
        publisher: src.publisher,
        source: src.source,
        url: src.url,
        desc: src.desc,
        tier: src.tier || "daily",
        fetchedAt: new Date().toISOString(),
        publishedAt: result.publishedAt || null,
        fetched: result.chargers.length,
        kept: mine.length,
        error: null,
      };
      // Only cross-refresh state (e.g. status maps) is retained; the charger
      // list itself lives once, in the server's merged cache.
      retainedOut[name] = { retained: result.retained || {} };
      // Filter immediately (not after all providers ran): a provider's raw
      // list (NL ~90k, FR ~54k) must not stay resident while the next one
      // downloads — the peak is one raw list, not their sum.
      const good = mine
        .filter((c) => passesDataRule(c))
        .map((c) => {
          // Normalise the CPO field so identical operators from different feeds map to one.
          c.cpo = normalizeCPO(c.cpo);
          return c;
        });
      stats[name] = { ...stats[name], kept: good.length };
      if (sourceInfo[name]) sourceInfo[name].kept = good.length;
      chargers.push(...good);
    } catch (err) {
      // A provider failure must not blank its country: re-serve the last
      // good copy of that country's chargers (from the merged list).
      console.error(`provider ${name} failed: ${err.message}`);
      // One in-pass retry before giving up: a large feed (FR's 54k-row
      // national base) can lose the race for bandwidth when all sources pull
      // at once, and a transient abort would otherwise drop a country from
      // the map until the next scheduled run.
      let result = null;
      if (!prev.retained || !prevChargers.some((c) => c.provider === name)) {
        try {
          console.log(`provider ${name}: retrying after failure`);
          await new Promise((r) => setTimeout(r, 2000));
          const r2 = await withTimeout(name, () => provider.load({ retained: prev.retained || {}, prevChargers }));
          const allowedR = new Set(provider.countries);
          if (r2.chargers.some((c) => allowedR.has(c.country))) result = r2;
        } catch (err2) {
          console.error(`provider ${name} retry failed: ${err2.message}`);
        }
      }
      if (result) {
        const allowed = new Set(provider.countries);
        const mine = result.chargers.filter((c) => allowed.has(c.country));
        stats[name] = { fetched: result.chargers.length, kept: mine.length };
        const src = sourceForProvider(name) || {};
        sourceInfo[name] = {
          country: src.country,
          publisher: src.publisher,
          source: src.source,
          url: src.url,
          desc: src.desc,
          tier: src.tier || "daily",
          fetchedAt: new Date().toISOString(),
          publishedAt: result.publishedAt || null,
          fetched: result.chargers.length,
          kept: mine.length,
          error: null,
        };
        retainedOut[name] = { retained: result.retained || {} };
        const good = mine
          .filter((c) => passesDataRule(c))
          .map((c) => {
            c.cpo = normalizeCPO(c.cpo);
            // Post-normalization fixes: some operators use multiple CPO keys
            // in practice but should be unified (e.g. Türkiye's Borusan = 5 Şarj).
            if (c.cpo === "borenco") c.cpo = "5sarj";
            return c;
          });
        stats[name] = { ...stats[name], kept: good.length };
        sourceInfo[name].kept = good.length;
        chargers.push(...good);
        continue;
      }
      stats[name] = { error: err.message };
      const src = sourceForProvider(name) || {};
      sourceInfo[name] = {
        country: src.country,
        publisher: src.publisher,
        source: src.source,
        url: src.url,
        desc: src.desc,
        tier: src.tier || "daily",
        fetchedAt: null,
        publishedAt: null,
        fetched: 0,
        kept: 0,
        error: err.message,
      };
      const allowed = new Set(provider.countries);
      const mine = prevChargers
        .filter((c) => c.provider === name && allowed.has(c.country))
        .map((c) => {
          c.cpo = normalizeCPO(c.cpo);
          return c;
        });
      if (mine.length) {
        chargers.push(...mine);
        stats[name] = { stale: mine.length, error: err.message };
      }
      if (prev.retained) retainedOut[name] = { retained: prev.retained };
    }
  }

  // Final DC ≥ MIN_KW filter over the combined set (each provider's output
  // was already filtered per-provider above, so the resident set stays small
  // and this is a cheap pass). dcOnly counts are reported from these final
  // sets so they stay honest no matter which sources were re-fetched vs
  // reused this round.
  const kept = chargers.filter((c) => passesDataRule(c));

  // Ownership backstop: in each owned country only points from that
  // country's registered providers survive (the owner plus any secondaries —
  // GB has two, issue-067); a foreign provider's points in an owned country
  // are dropped. Then collapse each country's points to the strongest charger
  // per ~11 m coordinate point.
  const allowedProviders = new Map(
    Object.keys(OWNERSHIP).map((cc) => [cc, new Set(providersForCountry(cc))]),
  );
  const owned = kept.filter((c) => {
    const allowed = allowedProviders.get(c.country);
    return !allowed || allowed.has(c.provider);
  });
  const chargersOut = ensureUniqueIds(dedupeChargers(owned));
  stats.dcOnly = { before: kept.length, after: chargersOut.length, minKw: MIN_KW };
  // F/E/G (issue-095): mark HDV sites so the single-container /api/chargers and
  // /api/status carry the same flag the k8s worker stamps in sync-country.js.
  // Providers set c.hdv from structured fields (E) before this; the stamper
  // adds name/address (A), 1 MW MCS cabling, the mislabel power anomaly (D)
  // and the HDV-only CPO tier (G). Idempotent.
  stampHdvCpoTiers(chargersOut);

  return {
    chargers: chargersOut,
    retained: retainedOut,
    stats,
    sourceInfo,
  };
}
