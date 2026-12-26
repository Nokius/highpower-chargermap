#!/usr/bin/env node
/**
 * CPO enrichment audit — the detection half of the CPO enrichment pipeline
 * (issue 144/146, GitHub #218/#220).
 *
 * What it does (offline, deterministic, read-only):
 *   1. NEW CPOs   — present in the dataset, absent from public/js/cpo-logos.js.
 *      For each: marker count, providers/countries, sample names, and a
 *      likely-domain SUGGESTION (candidate list — always verify by hand; the
 *      tool guesses, the human decides).
 *   2. HYGIENE    — manifest rows whose display name looks like a raw data
 *      key, or carries HTML-entity leftovers / double spaces (the issue-143
 *      class).
 *   3. GAPS       — per CPO, which enrichments could apply given the S0
 *      field matrix (which of its providers carry connector count / pricing /
 *      availability today).
 *
 * What it NEVER does: no network, no writes outside its own output, no
 * commits, no pushes. The loop is: run this → read the report → edit the
 * research files (or run --patch to preview the exact diff) → human reviews
 * the PR. The manifest generator (gen-cpo-manifest.mjs) is intentionally NOT
 * called here: it keys off the local cache and its orphan-prune deletes logo
 * files — running it against a partial cache dropped a live CPO (ZES, 152
 * markers) on 2026-12-25.
 *
 * Usage:
 *   node tools/cpo-enrichment-audit.mjs                # report to stdout
 *   node tools/cpo-enrichment-audit.mjs --patch        # also write a preview patch
 *   node tools/cpo-enrichment-audit.mjs --json         # machine-readable report
 *   HPCM_CACHE=data/cache.json node tools/cpo-enrichment-audit.mjs
 */

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE_FILE = process.env.HPCM_CACHE || join(ROOT, "data/cache.json");
const MANIFEST_FILE = join(ROOT, "public/js/cpo-logos.js");
const RESEARCH_REST = join(ROOT, "tools/research/cpo-rest.json");
const PATCH_OUT = join(ROOT, "tools/.cpo-enrichment.patch");

const wantPatch = process.argv.includes("--patch");
const wantJson = process.argv.includes("--json");

// ---- load ------------------------------------------------------------------
const data = JSON.parse(readFileSync(CACHE_FILE, "utf8"));
const chargers = Array.isArray(data.chargers) ? data.chargers : [];

// manifest: window.CPO_LOGOS = { key: {display, file, domain}, … }
const manifestSrc = readFileSync(MANIFEST_FILE, "utf8");
const CPO_LOGOS = {};
{
  const m = manifestSrc.match(/window\.CPO_LOGOS\s*=\s*\{([\s\S]*?)\n\};/);
  if (!m) throw new Error("could not locate window.CPO_LOGOS in the manifest");
  const block = m[1];
  for (const line of block.split("\n")) {
    const km = line.match(/^\s*["']?([a-z0-9_&.\-]+)["']?\s*:\s*\{([^}]*)\}/i);
    if (!km) continue;
    const get = (name) => {
      const r = km[2].match(new RegExp(name + '":\\s*"([^"]*)"'));
      return r ? r[1] : "";
    };
    CPO_LOGOS[km[1]] = { display: get("display"), file: get("file"), domain: get("domain") };
  }
}

// research file (existing enrichment rows — so the audit knows what was
// already decided and does not re-propose it)
let research = { cpoMap: {} };
try {
  const r = JSON.parse(readFileSync(RESEARCH_REST, "utf8"));
  if (r.cpoMap) research = r;
} catch (e) { /* optional in this tool */ }

// ---- aggregate the dataset by CPO ------------------------------------------
// cpo keys are already normalizeCPO'd (written at sync time), so they line up
// with the manifest keys directly.
const byCpo = new Map();
for (const c of chargers) {
  const key = String(c.cpo || "").trim().toLowerCase();
  if (!key) continue;
  let e = byCpo.get(key);
  if (!e) {
    e = { key, count: 0, providers: new Set(), countries: new Set(), samples: [] };
    byCpo.set(key, e);
  }
  e.count += 1;
  if (c.provider) e.providers.add(c.provider);
  if (c.country) e.countries.add(c.country);
  if (e.samples.length < 5 && c.name && c.name !== c.cpo) e.samples.push(c.name);
}
const entries = [...byCpo.values()].sort((a, b) => b.count - a.count);

// ---- 1. NEW CPOs (in data, not in manifest) ---------------------------------
const NEW = entries.filter((e) => !CPO_LOGOS[e.key] && !research.cpoMap[e.key]);
// research row exists but no manifest row (logo missing) — a different fix
const RESEARCH_ONLY = entries.filter((e) => research.cpoMap[e.key] && !CPO_LOGOS[e.key]);

// Conservative domain SUGGESTION from the key: the key as-is (and with
// suffixes stripped) across common EU TLDs. Candidates only — the report
// says "verify manually". Resolving them is the human's job in v1 (a
// network-enabled verify mode is a later stage, deliberately not built).
//
// Two cases where NO candidates are produced (a wrong guess is worse than
// none):
//  - the key carries diacritics (ø å ä ö ü …): domains cannot, so the raw
//    name is a person/local business name (NO farm charger "haukebøe"), and
//    the ASCII-folded guess (haukeboe.com) is a coin-flip. The report then
//    suggests searching by the full name instead.
//  - the key is a generic trade term, not a brand ("maskinentreprenor" =
//    "machine contractor"): TLDs appended to a generic word land on
//    directories, not the operator.
const TLDs = ["com", "eu", "net", "org", "de", "se", "dk", "nl", "fr", "es", "fi", "ch", "be", "at", "no", "pt", "it", "pl", "tr", "gr"];
const GENERIC_WORDS = new Set([
  "maskinentreprenor", "maskinentreprenor", "elektriker", "lader", "ladning",
  "energi", "energie", "energy", "elektrisk", "el", "auto", "bil", "park",
  "parkerende", "parkering", "ladestasjon", "ladepunkt", "fastned",
]);
function fold(s) { return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ø/g, "o").replace(/å/g, "a").replace(/ä/g, "a").replace(/ö/g, "o").replace(/ü/g, "u").replace(/ß/g, "ss"); }
function suggestDomains(key) {
  if (/[\u0080-\uffff]/.test(key)) return []; // diacritics → personal/local name, no domain guess
  const base = key
    .replace(/^united kingdom/i, "")
    .replace(/[-_ ]+(charging|charger|charge|ev|energy|electric|mobility|network|group|gmbh|ab|as|aps|oy|srl|sl|sarl|bv|nv|ltd|plc)$/i, "")
    .replace(/[-_ ]+$/i, "")
    .toLowerCase();
  if (!base || GENERIC_WORDS.has(fold(base)) || GENERIC_WORDS.has(fold(base).replace(/[-_ ]/g, ""))) return [];
  const names = [base, base.replace(/[-_ ]/g, "")];
  const out = [];
  for (const n of [...new Set(names)]) {
    if (!n || n.length < 2) continue;
    for (const t of TLDs) {
      out.push(n + "." + t);
      if (out.length > 12) return out;
    }
  }
  return out;
}

// ---- 2. HYGIENE (manifest rows that smell raw) ------------------------------
const HYGIENE = [];
for (const e of entries) {
  const row = CPO_LOGOS[e.key];
  if (!row) continue;
  const disp = row.display || "";
  const problems = [];
  if (disp === e.key) problems.push("display equals the data key");
  if (/&amp;|&lt;|&gt;|&quot;|&#39;|&nbsp;/.test(disp)) problems.push("HTML entity left in display name");
  if (/  /.test(disp)) problems.push("double space in display name");
  if (problems.length) HYGIENE.push({ key: e.key, display: disp, count: e.count, problems });
}

// ---- 3. GAPS (enrichments per CPO from the S0 matrix) ------------------------
// Provider -> capabilities, mirrored from tools/research/field-matrix.md
// (S = extracted today, R = in the raw payload, to be extracted). Hand-synced
// on purpose: the matrix is small and this keeps the audit self-contained.
// "?" providers are absent here and reported as "check field matrix".
const PROVIDER_CAPS = {
  "gb-eco-movement": { cc: "R", price: "N", avail: "S" },
  "gb-mfg":          { cc: "R", price: "N", avail: "S" },
  "gb-fastned":      { cc: "R", price: "R", avail: "S" },
  "gb-be-ev":        { cc: "R", price: "N", avail: "S" },
  "gb-osprey":       { cc: "R", price: "R", avail: "S" },
  "gb-gridserve":    { cc: "R", price: "R", avail: "S" },
  "de-bundesnetz":   { cc: "R", price: "N", avail: "N" },
  "fr-irve":         { cc: "R", price: "N", avail: "S" },
  "se-nobil":        { cc: "R", price: "N", avail: "R" },
  "no-nobil":        { cc: "R", price: "N", avail: "R" },
};
const GAPS = [];
for (const e of entries) {
  const caps = [...e.providers].map((p) => ({ p, c: PROVIDER_CAPS[p] || null }));
  const has = (f) => caps.some((x) => x.c && x.c[f] === "S");
  const can = (f) => caps.some((x) => x.c && x.c[f] === "R");
  const unknown = caps.some((x) => !x.c);
  const applies = [];
  if (has("cc") || can("cc")) applies.push("connector count/breakdown");
  if (has("price")) applies.push("adhoc price (live)");
  else if (can("price")) applies.push("adhoc price (extraction to add)");
  if (has("avail")) applies.push("live availability (shown)");
  if (unknown) applies.push("check field matrix (unverified providers)");
  if (applies.length) GAPS.push({ key: e.key, count: e.count, providers: [...e.providers], applies });
}
const GAPS_TOP = GAPS.filter((g) => g.count >= 10).slice(0, 25);

// ---- report ------------------------------------------------------------------
function fmt(e) {
  return [
    e.key + "  (" + e.count + " markers)",
    "    providers: " + [...e.providers].join(", "),
    "    countries: " + [...e.countries].join(", "),
    "    sample names: " + (e.samples.slice(0, 3).map((s) => '"' + s + '"').join("  ") || "(none)"),
    (suggestDomains(e.key).length
      ? "    domain candidates (VERIFY): " + suggestDomains(e.key).slice(0, 6).join(", ")
      : (/[\u0080-\uffff]/.test(e.key)
          ? "    domain: none suggested — name carries diacritics (person/local business); search the full name manually"
          : "    domain: none suggested (generic or unguessable name) — search manually"))
      + (e.key === "unknown" ? "  ← 'unknown' bucket: fix provider name extraction first" : ""),
  ].join("\n");
}

const report = [];
report.push("# CPO enrichment audit — " + new Date().toISOString().slice(0, 10));
report.push("");
report.push("Dataset: " + chargers.length + " chargers, " + byCpo.size + " distinct CPOs · Manifest: " + Object.keys(CPO_LOGOS).length + " rows");
report.push("");
report.push("## 1. New CPOs to enrich — " + NEW.length);
report.push(NEW.length === 0 ? "(none — every CPO in the data has a manifest row)" : NEW.map(fmt).join("\n\n"));
if (RESEARCH_ONLY.length) {
  report.push("");
  report.push("## 1b. Research row exists but no manifest/logo row — " + RESEARCH_ONLY.length);
  report.push("Run `node tools/gen-cpo-manifest.mjs` (full mode) against a COMPLETE cache — never a partial one (its orphan-prune deletes logos of any data key missing from the input; that deleted ZES once):");
  report.push(RESEARCH_ONLY.map((e) => "  " + e.key + " (" + e.count + " markers, research row present)").join("\n"));
}
report.push("");
report.push("## 2. Name hygiene — " + HYGIENE.length);
report.push(HYGIENE.length === 0 ? "(none flagged)" : HYGIENE.map((h) => "  " + h.key + ": \"" + h.display + "\" — " + h.problems.join("; ")).join("\n"));
report.push("");
report.push("## 3. Enrichment opportunities (top CPOs by volume) — from the S0 matrix");
report.push(GAPS_TOP.length === 0 ? "(none)" : GAPS_TOP.map((g) => "  " + g.key + " (" + g.count + "): " + g.applies.join(" + ")).join("\n"));
report.push("");
report.push("Next step: review the new-CPO list, verify the domain candidates manually,");
report.push("then apply the accepted edits to tools/research/cpo-rest.json (display/domain/");
report.push("confidence + note) — or run --patch to preview the exact diff — and open a PR.");

// ---- optional patch preview --------------------------------------------------
if (wantPatch) {
  const lines = ["diff --git a/tools/research/cpo-rest.json b/tools/research/cpo-rest.json",
    " (PREVIEW — generated by cpo-enrichment-audit.mjs; review before applying)"];
  for (const e of NEW) {
    const d = suggestDomains(e.key).slice(0, 3);
    lines.push('+   "' + e.key + '": {');
    lines.push('+     "display": "TODO ' + e.key + '",');
    lines.push('+     "domain": "' + (d[0] || "TODO") + '",');
    lines.push('+     "file": "logos/' + e.key + '.png",');
    lines.push('+     "confidence": "low",');
    lines.push('+     "note": "enrichment-audit suggestion (' + new Date().toISOString().slice(0, 10) + '): ' + e.count + " markers from " + [...e.providers].join(", ") + "; domain candidates " + d.join(" / ") + " — verify and fetch the favicon" + '"');
    lines.push("+   }");
  }
  readFileSync(RESEARCH_REST, "utf8"); // throws if the target file is missing
  writeFileSync(PATCH_OUT, lines.join("\n") + "\n");
  report.push("");
  report.push("Patch preview written to tools/.cpo-enrichment.patch (git-ignored).");
}

if (wantJson) {
  console.log(JSON.stringify({ generated: new Date().toISOString(), newCpos: NEW, researchOnly: RESEARCH_ONLY, hygiene: HYGIENE, gaps: GAPS_TOP }, null, 1));
} else {
  console.log(report.join("\n"));
}
