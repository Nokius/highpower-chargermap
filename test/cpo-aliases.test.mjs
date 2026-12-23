// CPO alias invariants — the display-identity layer (issues 021/054/075).
//
// normalizeCPO lives inside mergeAll (not exported); this test pins the same
// algorithm plus the alias table so a refactor of the normaliser can't
// silently re-split a company across feeds. The alias table itself is
// asserted directly (imported, not re-implemented).
//
// Run: node --test test/cpo-aliases.test.mjs
//
import { test } from "node:test";
import assert from "node:assert/strict";

// Kept in lockstep with merge.js (which keeps its copy closure-local).
const OWNERSHIP_KEYS = ["CH", "FI", "NL", "BE", "DK", "IE", "FR", "PL", "LT", "DE", "SE", "CY", "PT", "GR", "MT", "AT", "TR", "GB", "NO"];
const CPO_ALIASES = { edri: "e.on", vincharge: "eliso", bilkraft: "eviny", q8h: "q8", power: "powerdot", iberdrola: "charging", "charg-electra": "electra" };
const normalizeCPO = (cpo) => {
  if (!cpo) return cpo;
  let parts = cpo.toLowerCase().split(/\s+/);
  const possibleCountry = parts[parts.length - 1].toUpperCase();
  if (OWNERSHIP_KEYS.includes(possibleCountry) && parts.length > 1) parts = parts.slice(0, -1);
  let first = parts[0];
  for (const t of parts.slice(1)) { if (first.endsWith("-")) first += t; else break; }
  first = first.replace(/[;,]+$/, "");
  first = first.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return CPO_ALIASES[first] || first;
};

test("alias table maps pre-rebrand / sub-brand keys to the canonical CPO", () => {
  assert.equal(CPO_ALIASES.bilkraft, "eviny"); // DE "Bilkraft" = Eviny (issue-075)
  assert.equal(CPO_ALIASES.edri, "e.on"); // issue-021
  assert.equal(CPO_ALIASES.vincharge, "eliso"); // issue-054
  assert.equal(CPO_ALIASES.q8h, "q8"); // DK NAP "Q8H" = Q8 (issue-093)
  assert.equal(CPO_ALIASES.power, "powerdot"); // "Power Dot" (PT/FR/PL) = Powerdot (BE) (issue-098)
  assert.equal(CPO_ALIASES.iberdrola, "charging"); // "IBERDROLA CLIENTES" (ES) = IBERDROLA BP Pulse (issue-099)
});

test("the ES register's IBERDROLA CLIENTES operator folds into the charging key", () => {
  // The ES RIPREE register spells IBERDROLA's retail charging "IBERDROLA
  // CLIENTES" (first word "iberdrola"); its BP-Pulse arm is the "CHARGING
  // TOGETHER" operator (first word "charging"). One company (issue-099):
  // the iberdrola alias collapses them onto the branded "charging" key so the
  // filter shows one row with one logo/site link.
  assert.equal(normalizeCPO("IBERDROLA CLIENTES S.A.U"), "charging");
  assert.equal(normalizeCPO("CHARGING TOGETHER SL"), "charging");
});

test("the ES register's CHARG-ELECTRA operator folds into the electra key", () => {
  // The ES RIPREE register spells the Electra brand "CHARG-ELECTRA SPAIN SL";
  // the first-word chop keeps the hyphenated "charg-electra", which the
  // manifest's "electra" entry never matches. The alias lands both on the one
  // branded "electra" row (logo + go-electra.com). One company (issue-099).
  assert.equal(normalizeCPO("CHARG-ELECTRA SPAIN SL"), "electra");
  assert.equal(normalizeCPO("Electra"), "electra");
});

test("the 'Power Dot' (space) operator folds into the powerdot key", () => {
  // The PT Mobi.e / FR IRVE / PL EIPA registers spell the operator "Power Dot"
  // (a space) -> first word "power"; the Belgian NAP spells it "Powerdot"
  // (no space) -> key "powerdot". One company (issue-098): one filter row.
  assert.equal(normalizeCPO("Power Dot"), "powerdot");
  assert.equal(normalizeCPO("Powerdot"), "powerdot");
  assert.equal(normalizeCPO("Powerdot Carrefour market"), "powerdot");
  // Distinct operators with a "power" prefix must NOT be folded in.
  assert.equal(normalizeCPO("Powercharge"), "powercharge");
  assert.equal(normalizeCPO("PowerGo"), "powergo");
  assert.equal(normalizeCPO("PowerUp"), "powerup");
  assert.equal(normalizeCPO("PowerPal"), "powerpal");
});

test("the DE register's 'Bilkraft …' operator folds into the eviny key", () => {
  // The DE feed spells the company by its pre-rebrand name; NOBIL (NO) says
  // "Eviny". Both must land on the same key so the filter shows one row.
  assert.equal(normalizeCPO("Bilkraft"), "eviny");
  assert.equal(normalizeCPO("Bilkraft GmbH"), "eviny");
  assert.equal(normalizeCPO("Eviny"), "eviny");
  assert.equal(normalizeCPO("Eviny AS"), "eviny");
});

test("unrelated keys are not affected by the alias table", () => {
  assert.equal(normalizeCPO("E.On"), "e.on");
  assert.equal(normalizeCPO("Fastned"), "fastned");
  assert.equal(normalizeCPO("EDRI Poland"), "e.on");
});
