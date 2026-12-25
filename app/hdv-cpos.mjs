/**
 * HDV CPO tiers — server side (issue-095 G).
 *
 * Two tiers, two effects (see tools/research/hdv-cpos.json — the committed,
 * human-reviewed research this module loads):
 *   "only"     the operator serves heavy vehicles ONLY (Milence, ElectroFleet,
 *              nanuq). Every >=300 kW site of that CPO is designed for HDV by
 *              definition — mark them all, whatever their name says. This is
 *              what turns "19 of 33" into the truth (33 of 33).
 *   "operator" the CPO runs a verified HDV division / product line (G&V, Uno-X,
 *              Q8, St1, Kempower) alongside car charging. No blanket marking
 *              — a Q8 corner-store charger is a car charger even at a truck CPO
 *              (the grocery-store trap). Only site-level signals mark sites;
 *              the tier just carries a "verified HDV network" badge on the CPO
 *              detail card and the popup reason line.
 *
 * The tier table is data (committed JSON, generated into app/hdv-cpos.mjs),
 * never hardcoded in logic, so adding/reclassifying a CPO is a research
 * review + regenerate, not a code change.
 */
import { HDV_CPO_TIERS } from "./hdv-cpos-data.mjs";
import { hasTruckSignal, isMcs } from "./hdv-history.js";

const HDV_KW_MIN = 300;

/** CPO key normalisation: lower-case, non-alphanumerics collapsed ("G&V" == "G-V"). */
export function normCpoKey(s) {
  return String(s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/**
 * Resolve a data CPO key to its tier entry. Tries the raw key, then the
 * normalised form, then any aliases the research listed (the register data
 * carries both "g-v" and "g&v" for the same operator).
 * @returns {{hdv:"only"|"operator", display:string, verified:string, basis:string, url?:string}|undefined}
 */
export function hdvTierForCpo(key) {
  if (!key) return undefined;
  const table = HDV_CPO_TIERS;
  const tryKey = (k) => (k ? table[k] || table[String(k).toLowerCase()] : undefined);
  let t = tryKey(key);
  if (!t) t = tryKey(normCpoKey(key));
  // First-word pass: some registers carry the full operator name in c.cpo
  // ("Q8 Danmark A/S") while the tier table is keyed by the brand first word ("q8").
  if (!t) t = tryKey(normCpoKey(String(key).trim().split(/\s+/)[0]));
  if (t) return t;
  // alias pass: "g&v" -> norm "gv" === "g-v" -> norm "gv"
  for (const k of Object.keys(table)) {
    const entry = table[k];
    if (normCpoKey(k) === normCpoKey(key)) return entry;
    for (const a of entry.aliases || []) if (normCpoKey(a) === normCpoKey(key)) return entry;
  }
  return undefined;
}

export const isHdvOnlyCpo = (key) => hdvTierForCpo(key)?.hdv === "only";
export const isHdvOperatorCpo = (key) => hdvTierForCpo(key)?.hdv === "operator";

/**
 * Power-anomaly detector (issue-095 D): the feed labels a point with a
 * connector whose physical ceiling cannot deliver the recorded per-site
 * power — a CCS2 socket tops out near 500 kW, so a "CCS2" point at 1.2 MW is
 * a 1 MW (MCS) truck gun the operator mislabelled (verified in the raw EIPA
 * feed: 1200 kW points labelled CHADEMO / T2-COMBO at ORLEN hubs). In this
 * domain that combination means DESIGNED for HDV. 600 kW is a real CCS2 car
 * spec, so it is NOT flagged — "a truck could fit" ≠ "for trucks".
 */
// A passenger car's DC connector realistically tops out near 600 kW (CCS2
// 500–600; CHAdeMO far lower). A DC site above that is physically impossible
// on a car gun — the feed mislabelled a 1 MW (MCS) heavy-vehicle gun as a car
// connector (verified in the raw EIPA feed: 1200 kW points labelled CHADEMO /
// T2-COMBO at ORLEN hubs). 600 kW itself is a real CCS2 car spec, so it is NOT
// flagged — "a truck could fit" ≠ "for trucks". One global ceiling, not
// per-connector: a low-ceiling label (CHAdeMO) on a 400 kW car charger must
// not look anomalous. Explicit MCS / Type 3 labels are the isMcs signal, not
// the anomaly.
const CAR_DC_MAX_KW = 600;
const DC_CONNECTORS = new Set(["ccs1", "ccs2", "chademo", "dc"]);

export function hasPowerAnomaly(c) {
  const conns = c.connectors || [];
  if (!conns.length) return false;
  if (conns.some((cn) => cn === "mcs" || cn === "type3")) return false; // MCS label => the isMcs signal, not a mislabel
  if (!conns.some((cn) => DC_CONNECTORS.has(cn))) return false; // only AC sockets reported — car site
  return (c.max_kw || 0) > CAR_DC_MAX_KW;
}

/**
 * The complete HDV predicate as applied by the sync: operator vehicle-class
 * field (E, set by providers) OR name/address (A) OR 1 MW MCS cabling OR a
 * power anomaly (D) OR the CPO serves heavy vehicles only (G).
 * Returns {hdv:boolean, source:string|null} — `source` names the FIRST signal
 * that fired (priority: operator > name/addr > mcs > anomaly > hdv-only),
 * which is exactly what the client renders as the popup reason line, so the
 * stored flag and the visible explanation can never disagree.
 */
export function hdvDecision(c) {
  if (c.hdv && c.hdv_source) return { hdv: true, source: c.hdv_source }; // E: provider
  if (hasTruckSignal(c)) return { hdv: true, source: "name" }; // A (name or dedicated address)
  if (isMcs(c)) return { hdv: true, source: "mcs" };
  if (hasPowerAnomaly(c)) return { hdv: true, source: "anomaly" };
  const tier = hdvTierForCpo(c.cpo);
  if (tier && tier.hdv === "only" && (c.max_kw || 0) >= HDV_KW_MIN) return { hdv: true, source: "hdv_only" };
  return { hdv: false, source: null };
}

/** Stamp hdv/hdv_source onto a merged charger list. Idempotent; runs after dedupe. */
export function stampHdvCpoTiers(chargers) {
  for (const c of chargers) {
    const d = hdvDecision(c);
    if (d.hdv) {
      c.hdv = true;
      if (!c.hdv_source) c.hdv_source = d.source;
    }
  }
  return chargers;
}
