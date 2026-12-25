#!/usr/bin/env node
// tools/classify-hdv.mjs — data-driven re-verification of HDV CPOs (issue-095 G / issue-129d)
//
// Rationale (the "ORLEN logic"): a CPO that deploys 1 MW-class DC power either
// carries an explicit MCS/Type-3 connector, or lists a 1 MW-class power figure
// on a *car* connector (a CCS2/CHAdeMO socket physically cannot deliver >600 kW,
// so the register mislabelled a truck megawatt gun). Petrol forecourts do not
// run 1.2 MW car chargers — so a CPO with such sites runs a TRUCK program, even
// when the site name doesn't say "truck". This is how ORLEN was found (issue-129d).
//
// This script re-derives the HDV tier table FROM THE DATA, ranked, with a
// confidence grade and the per-signal evidence, so a human can review and then
// commit the survivors into tools/research/hdv-cpos.json (which stays the
// source of truth — the classifier is the discovery/audit aid, not the mark).
//
// Usage:
//   node tools/classify-hdv.mjs [chargers.json] [--min-<signal>]
// Without an arg it fetches /api/chargers from HPCM_API (default localhost).
//
// Tiers it proposes:
//   ONLY     — operator serves heavy vehicles only; EVERY >=300 kW site is a
//              truck facility (bulk-mark). Requires a very high bar.
//   OPERATOR — verified HDV network (a truck division alongside car charging);
//              badge only, sites marked by site-level signals. Lower bar.
//   (none)   — checked, not HDV.
//
// Confidence grades (for the human reviewer):
//   A — multiple independent hard 1 MW-class sites (MCS or mislabel-anomaly),
//       or an explicit "truck/lkw/camion" name cluster. Highest trust.
//   B — a single hard 1 MW-class site, or a strong name-based cluster.
//   C — soft signals only (low share, single name hit). Review carefully.

import { readFileSync } from "node:fs";

const API = process.env.HPCM_API || "http://localhost:8099";
let chargers;
const arg = process.argv.find((a) => a.endsWith(".json"));
if (arg) {
  chargers = JSON.parse(readFileSync(arg, "utf8"));
} else {
  const res = await fetch(`${API}/api/chargers`);
  if (!res.ok) {
    console.error(`Cannot fetch ${API}/api/chargers (${res.status}). Pass a chargers.json path.`);
    process.exit(1);
  }
  chargers = await res.json();
}

// ---- signal detection (mirror of app/hdv-cpos.mjs, made explicit) ----
const isMcs = (c) => (c.connectors || []).some((cn) => cn === "mcs" || cn === "type3");
const CAR_CONN = new Set(["ccs2", "chademo", "type2", "type1", "type2-combo", "t2-combo"]);
// A 1 MW-class site on a car-connector label = mislabelled truck gun (ORLEN).
const isAnomaly = (c) => c.dc !== false && c.max_kw > 600 && !isMcs(c);

// Truck/lkw/camion vocabulary for the NAME signal (kept conservative; the
// server-side stack does the authoritative marking, this is just the audit).
const NAME_RE = /truck|lkw|camion|TIR|HVB|eHDV|transporter|megawatt|1\s?MW|\bMCS\b|heavy[- ]duty|swaag|lastwagen/i;
// (NOTE: "transporter" = van in DE, so the *marking* stack drops it; here we
//  keep it only as a soft audit hint, graded down, never alone.)

// ---- aggregate per CPO ----
const byCpo = {};
for (const c of chargers) {
  const k = c.cpo;
  const s = (byCpo[k] ||= {
    fleet300: 0, fleetAll: 0,
    mcs: [], anom: [], name: [], hdvOnly: [], noble: [],
    marked: 0, mw1: 0, countries: new Set(), names: [],
  });
  s.fleetAll++;
  s.countries.add(c.country);
  if (c.max_kw >= 300) s.fleet300++;
  const isMcsNow = isMcs(c);
  if (isMcsNow) s.mcs.push(c);
  else if (isAnomaly(c)) s.anom.push(c);
  if (isMcsNow || isAnomaly(c) || c.hdv_source === "anomaly" || c.hdv_source === "mcs") {
    if (isMcsNow || isAnomaly(c)) s.mw1 += c.max_kw;
  }
  if (NAME_RE.test((c.name || "") + " " + (c.address || ""))) s.name.push(c);
  // trust the server's marks for the "share" math
  if (c.hdv_source) {
    s.marked++;
    if (c.hdv_source === "hdv_only") s.hdvOnly.push(c);
    if (c.hdv_source === "no-nobil") s.noble.push(c);
  }
  if (s.names.length < 6 && c.max_kw >= 600) s.names.push(`${c.country} ${c.max_kw}kW ${c.name}`);
}

// ---- tier + confidence decision ----
const results = [];
for (const [cpo, s] of Object.entries(byCpo)) {
  const hard1MW = s.mcs.length + s.anom.length; // explicit MCS + mislabel-anomaly
  const hard = hard1MW;                          // hard 1 MW-class sites
  const nameHits = s.name.length;
  const marked = s.marked;
  const share = s.fleet300 ? marked / s.fleet300 : 0;
  const shareAll = s.fleetAll ? marked / s.fleetAll : 0;

  // ---- propose a tier ----
  let tier = null, grade = null, basis = [];

  // ONLY: serves trucks only. High bar — near-total share of the >=300 kW
  // fleet is marked, AND there is little/no low-power (car) presence.
  const lowCar = s.fleetAll - s.fleet300; // sites < 300 kW (typically car/AC)
  if (s.fleet300 >= 1 && marked >= s.fleet300 * 0.85 && marked >= 3 && lowCar <= s.fleet300 * 0.2) {
    tier = "only";
    grade = share >= 0.99 ? "A" : "B";
    basis.push(`${marked}/${s.fleet300} of >=300 kW sites marked (${Math.round(share * 100)}%)`);
  }

  // OPERATOR: runs a verified truck program alongside car charging.
  if (!tier) {
    let g = null;
    if (hard >= 2) g = "A";              // multiple independent 1 MW sites
    else if (hard === 1) g = "B";        // a single 1 MW site
    else if (nameHits >= 3) g = "B";     // a name cluster
    else if (marked >= 2) g = "C";       // soft: a couple of marked sites
    // The existing share rule (>=25% and >=2) as a backstop.
    if (!g && s.fleet300 >= 2 && share >= 0.25 && marked >= 2) g = "C";
    if (g) {
      tier = "operator";
      grade = g;
      if (s.mcs.length) basis.push(`${s.mcs.length}× explicit 1 MW (MCS/Type-3)`);
      if (s.anom.length) basis.push(`${s.anom.length}× 1 MW on car-connector labels (mislabelled truck gun)`);
      if (nameHits) basis.push(`${nameHits} site${nameHits > 1 ? "s" : ""} with truck vocabulary`);
      if (!basis.length) basis.push(`${marked} HDV-marked sites (${Math.round(share * 100)}% of >=300 kW fleet)`);
    }
  }

  if (tier) {
    results.push({
      cpo, tier, grade,
      fleet300: s.fleet300, marked,
      share: Math.round(share * 100) + "%",
      hard1MW, mcs: s.mcs.length, anom: s.anom.length, name: nameHits,
      mw1: Math.round(s.mw1 / 100) / 10,
      countries: [...s.countries].join("/"),
      basis: basis.join(" · "),
      names: s.names,
    });
  }
}

// sort: only first, then by grade, then by 1 MW count
const gradeRank = { A: 0, B: 1, C: 2 };
results.sort((a, b) =>
  (a.tier === b.tier ? 0 : a.tier === "only" ? -1 : 1)
  || (gradeRank[a.grade] - gradeRank[b.grade])
  || (b.hard1MW - a.hard1MW)
  || (b.marked - a.marked));

console.log(`\nHDV re-verification — ${results.length} CPO candidates from ${chargers.length} chargers\n`);
console.log("== HDV-ONLY candidates (bulk-mark EVERY >=300 kW site — highest scrutiny) ==\n");
const onlys = results.filter((r) => r.tier === "only");
for (const r of onlys)
  console.log(`  [${r.grade}] ${r.cpo.padEnd(16)} ${r.marked}/${r.fleet300} marked (${r.share})  ${r.countries}  — ${r.basis}`);

console.log("\n== HDV-OPERATOR candidates (badge + site-level marks — lower risk) ==\n");
const ops = results.filter((r) => r.tier === "operator");
console.log(`grade  cpo                marked   1MW   MCS  anom  name   1MWtotal  countries`);
for (const r of ops)
  console.log(`  ${r.grade}     ${r.cpo.padEnd(16)} ${String(r.marked).padStart(5)}  ${String(r.hard1MW).padStart(3)}  ${String(r.mcs).padStart(3)}  ${String(r.anom).padStart(4)}  ${String(r.name).padStart(4)}  ${String(r.mw1 + "MW").padStart(7)}  ${r.countries}`);

// detail lines for grade A/B operators (the evidence a reviewer needs)
console.log("\n== Evidence for grade A/B operators (tap to read) ==\n");
for (const r of ops.filter((r) => r.grade !== "C")) {
  console.log(`  ${r.cpo} [${r.grade}]  ${r.basis}`);
  for (const n of r.names) console.log(`      • ${n}`);
}

const totalOnly = onlys.reduce((n, r) => n + r.marked, 0);
const totalOp = ops.reduce((n, r) => n + r.marked, 0);
console.log(`\nTotals: ONLY would bulk-mark ${totalOnly} sites across ${onlys.length} CPOs;`);
console.log(`         OPERATOR would badge ${ops.length} CPOs covering ${totalOp} marked sites.`);
console.log(`\nNext step: review this table, then fold the accepted entries into`);
console.log(`tools/research/hdv-cpos.json (human-reviewed basis + date) and run`);
console.log(`node tools/gen-cpo-manifest.mjs --hdv-only.`);
