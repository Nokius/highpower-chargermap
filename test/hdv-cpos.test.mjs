// HDV CPO tiers + power anomaly + full decision stack (issue-095 G/D)
//
// The tier table is data (tools/research/hdv-cpos.json -> app/hdv-cpos-data.mjs,
// mirrored to public/js/hdv-cpos.js by tools/gen-cpo-manifest.mjs). These tests
// pin: key normalisation (g&v == g-v), the power-anomaly detector (a "CCS2"
// point at 1.2 MW is a mislabelled 1 MW truck gun; a real 600 kW CCS2 car
// charger is NOT), the decision priority (operator field > name > MCS >
// anomaly > HDV-only tier), idempotent stamping, and the two-way parity of the
// generated tier tables so the sync stamp and the browser badge can't drift.
//
// Run: node --test test/hdv-cpos.test.mjs
//
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { hdvTierForCpo, hasPowerAnomaly, hdvDecision, stampHdvCpoTiers, normCpoKey } =
  await import(`${root}/app/hdv-cpos.mjs`);

// ---- tier table ------------------------------------------------------------
test("tier table: committed HDV-only and HDV-operator CPOs resolve", () => {
  assert.equal(hdvTierForCpo("milence")?.hdv, "only");
  assert.equal(hdvTierForCpo("electrofleet")?.hdv, "only");
  assert.equal(hdvTierForCpo("nanuq")?.hdv, "only");
  assert.equal(hdvTierForCpo("g&v")?.hdv, "operator");
  assert.equal(hdvTierForCpo("g-v")?.hdv, "operator"); // register variant of the same CPO
  assert.equal(hdvTierForCpo("uno-x")?.hdv, "operator");
  assert.equal(hdvTierForCpo("q8")?.hdv, "operator");
  assert.equal(hdvTierForCpo("st1")?.hdv, "operator");
  assert.equal(hdvTierForCpo("kempower")?.hdv, "operator");
});

test("tier table: delisting / reclassifying is a data change, not a code change", () => {
  // CPOs that were checked and found NOT to be HDV must not carry a tier —
  // they must not blanket-mark their fleets.
  assert.equal(hdvTierForCpo("esg"), undefined);
  assert.equal(hdvTierForCpo("posten"), undefined);
  // ORLEN DOES carry a tier now (issue-129): its 1.2 MW "HUB ładowania ORLEN
  // MOP" megawatt hubs are a verified truck program (the anomaly rule flags
  // them), so it needs the badge + Heavy-duty filter membership. Still a
  // mixed "operator", not "only" — its car forecourts stay unmarked.
  assert.equal(hdvTierForCpo("orlen")?.hdv, "operator");
});

test("resolver: full operator names and register spelling variants hit the same entry", () => {
  // The normaliser alone can't bridge "q8" and "q8danmarkas" — that is the
  // resolver's job: raw key, normalised key, first word, aliases.
  assert.equal(hdvTierForCpo("Q8 Danmark A/S")?.hdv, "operator");
  assert.equal(hdvTierForCpo("g&v")?.hdv, hdvTierForCpo("g-v")?.hdv);
  assert.equal(hdvTierForCpo("G&V")?.hdv, hdvTierForCpo("g-v")?.hdv);
  assert.ok(normCpoKey("Q8 Danmark A/S") !== normCpoKey("q8"), "sanity: the resolver, not the normaliser, does this");
});

// ---- power anomaly (D) ------------------------------------------------------
test("anomaly: a car-connector label carrying beyond its ceiling = mislabelled MCS", () => {
  // Verified in the raw EIPA feed (2026-12-25): 1200 kW points labelled
  // CHADEMO / T2-COMBO at the ORLEN hubs — a CCS2 socket cannot deliver 1.2 MW.
  assert.equal(hasPowerAnomaly({ connectors: ["ccs2", "chademo"], max_kw: 1200 }), true);
  assert.equal(hasPowerAnomaly({ connectors: ["ccs2"], max_kw: 1000 }), true);
  assert.equal(hasPowerAnomaly({ connectors: ["ccs2", "chademo"], max_kw: 640 }), true);
});

test("anomaly: a mislabelled CAR charger (400 kW on a CHAdeMO label) is NOT a truck", () => {
  // NL: "Content Autogroep II" (a Kia dealer) lists 396 kW under CHAdeMO. The
  // label is wrong, but it is a car charger — a per-connector ceiling would
  // flag it, so the rule is a single DC ceiling (600 kW) above all car guns.
  assert.equal(hasPowerAnomaly({ connectors: ["chademo"], max_kw: 396 }), false);
  assert.equal(hasPowerAnomaly({ connectors: ["chademo"], max_kw: 400 }), false);
});

test("anomaly: a real 600 kW CCS2 car charger is NOT flagged (a truck could fit)", () => {
  // 600 kW is a genuine CCS2 car spec — the ~200 DK/AT/BE/FR car sites at
  // exactly 600 kW must stay unmarked (the 98 % rule).
  assert.equal(hasPowerAnomaly({ connectors: ["ccs2"], max_kw: 600 }), false);
  assert.equal(hasPowerAnomaly({ connectors: ["ccs2", "type2"], max_kw: 400 }), false);
  assert.equal(hasPowerAnomaly({ connectors: ["type2"], max_kw: 22 }), false);
});

test("anomaly: an explicit MCS label is the MCS signal, not the anomaly", () => {
  assert.equal(hasPowerAnomaly({ connectors: ["ccs2", "mcs"], max_kw: 1200 }), false);
});

test("anomaly: no connector info or AC-only => no anomaly (no false marks)", () => {
  assert.equal(hasPowerAnomaly({ connectors: [], max_kw: 1200 }), false);
  assert.equal(hasPowerAnomaly({ max_kw: 1200 }), false);
});

// ---- decision priority -------------------------------------------------------
test("decision: operator vehicle-class field (E) beats everything", () => {
  const c = { cpo: "milence", name: "x", connectors: ["ccs2"], max_kw: 400, hdv: true, hdv_source: "no-nobil" };
  assert.deepEqual(hdvDecision(c), { hdv: true, source: "no-nobil" });
});

test("decision: name (A) beats MCS (C) and anomaly (D)", () => {
  assert.equal(hdvDecision({ cpo: "orlen", name: "Milence Truck Charging Station Zwolle", connectors: ["mcs"], max_kw: 1200 }).source, "name");
  assert.equal(hdvDecision({ cpo: "orlen", name: "some site", connectors: ["ccs2", "chademo"], max_kw: 1200 }).source, "anomaly");
});

test("decision: MCS cabling marks even when the name says nothing", () => {
  assert.deepEqual(hdvDecision({ cpo: "plugit", name: "PRO Kotka satama", connectors: ["ccs2", "mcs"], max_kw: 1200 }), { hdv: true, source: "mcs" });
});

test("decision: HDV-only CPO (G) marks its 400 kW CCS2 sites; 250 kW stays out", () => {
  assert.deepEqual(hdvDecision({ cpo: "milence", name: "Milence Charging Hub Gondreville", connectors: ["ccs2"], max_kw: 400 }), { hdv: true, source: "hdv_only" });
  assert.deepEqual(hdvDecision({ cpo: "milence", name: "Milence home charger", connectors: ["type2"], max_kw: 22 }), { hdv: false, source: null });
});

test("decision: a mixed HDV-operator CPO does NOT blanket-mark (the grocery-store trap)", () => {
  // Q8 runs truck facilities among 60 car forecourts: only the truck-named
  // sites mark; a plain forecourt stays a car charger.
  assert.deepEqual(hdvDecision({ cpo: "q8", name: "Q8 Truck Horsens Kai Lindberg", connectors: ["ccs2"], max_kw: 300 }), { hdv: true, source: "name" });
  assert.deepEqual(hdvDecision({ cpo: "q8", name: "Q8 Tagensvej 90", connectors: ["ccs2"], max_kw: 300 }), { hdv: false, source: null });
});

test("decision: an ordinary car site matches nothing and stays unmarked", () => {
  assert.deepEqual(hdvDecision({ cpo: "ionity", name: "IONITY GmbH", connectors: ["ccs2"], max_kw: 300 }), { hdv: false, source: null });
});

// ---- stamping ----------------------------------------------------------------
test("stamping: idempotent, provider flags win, source is set once", () => {
  const list = [
    { cpo: "milence", name: "Milence Charging Hub Reims", connectors: ["ccs2"], max_kw: 400 },
    { cpo: "orlen", name: "HUB ORLEN Obroki", connectors: ["ccs2", "chademo"], max_kw: 1200 },
    { cpo: "evn", name: "Elnettstedet", connectors: ["ccs2"], max_kw: 150, hdv: true, hdv_source: "no-nobil" },
  ];
  stampHdvCpoTiers(list);
  assert.equal(list[0].hdv, true);
  assert.equal(list[0].hdv_source, "hdv_only");
  assert.equal(list[1].hdv, true);
  assert.equal(list[1].hdv_source, "anomaly");
  assert.equal(list[2].hdv, true);
  assert.equal(list[2].hdv_source, "no-nobil"); // provider flag untouched
  const again = stampHdvCpoTiers(list).map((c) => [c.hdv, c.hdv_source]);
  assert.deepEqual(again, [[true, "hdv_only"], [true, "anomaly"], [true, "no-nobil"]]);
});

// ---- parity: server table == browser table (both generated from one file) ----
test("tier parity: app/hdv-cpos-data.mjs and public/js/hdv-cpos.js carry the same tiers", () => {
  const serverSrc = readFileSync(`${root}/app/hdv-cpos-data.mjs`, "utf8");
  const browserSrc = readFileSync(`${root}/public/js/hdv-cpos.js`, "utf8");
  const extract = (src) => src.match(/HDV_CPO_TIERS = (\{[\s\S]*\});/)?.[1] ?? src.match(/HDV_CPOS = (\{[\s\S]*\});/)?.[1];
  const s = extract(serverSrc);
  const b = extract(browserSrc);
  assert.ok(s && b, "both generated tier tables must exist");
  // Same entries with the same fields (JSON.stringify both, order-insensitive).
  const keysOf = (t) => Object.keys(eval("(" + t + ")"));
  const sk = keysOf(s).sort();
  const bk = keysOf(b).sort();
  assert.deepEqual(bk, sk, "the browser table must list exactly the server tiers");
  const so = eval("(" + s + ")");
  const bo = eval("(" + b + ")");
  for (const k of sk) {
    assert.equal(bo[k].hdv, so[k].hdv, `tier ${k} must agree`);
  }
});
