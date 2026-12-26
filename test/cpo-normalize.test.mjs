#!/usr/bin/env node
// CPO key parity test (issue-125).
//
// The live map served by the Go API is assembled from Redis hashes written
// by the k8s sync worker (sync-country.js), while the local single-container
// shape is assembled by the Node merge (merge.js). The two paths merged the
// dataset the same way (dedupe + data rule) but the sync path skipped the
// CPO brand normalization, so the Go shape carried raw operator names
// ("circle k", "mercedes-benz high-power charging") where the Node shape
// carried canonical keys ("circle", "mercedes-benz"). The front end matches
// those keys EXACTLY against CPO_TOP20 and the logo manifest, so on the live
// site half the Top 20 list (and many logos) never matched a data key — the
// CPO panel read like an unsorted registry of 600+ near-duplicates.
//
// The fix normalizes at write time in sync-country.js (the Go API serves
// Redis verbatim; there is no merge step left to do it). These tests pin the
// shared helper and, with the coverage-strings pattern, guard that BOTH merge
// paths keep calling it — the original defect was exactly a path that forgot.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { normalizeCPO } from "../app/merge.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(HERE, "..", p), "utf8");

// Read the SHIPPED artifact (window.CPO_TOP20), not the curated input
// (tools/cpo-top20.json): the input is pre-filter, and the generator
// legitimately drops keys absent from the dataset (instavolt). A guard on
// the input would pass while the user-facing list is wrong — which is how
// the q8 loss slipped through (issue-125).
const CPO_TOP20 = JSON.parse(
  read("public/js/cpo-top20.js").match(/window\.CPO_TOP20 = (\[[\s\S]*?\]);/)[1],
);

test("aliases: the raw spellings that used to be missing from the live data", () => {
  assert.equal(normalizeCPO("Q8H"), "q8"); // DK NAP drift (issue-093)
  assert.equal(normalizeCPO("Power Dot"), "powerdot"); // PT/FR/PL spelling (issue-098)
  assert.equal(normalizeCPO("Bilkraft"), "eviny"); // DE pre-rebrand (issue-075)
  assert.equal(normalizeCPO("EDRI Poland"), "e.on"); // E.ON brand (issue-021)
  assert.equal(normalizeCPO("IBERDROLA CLIENTES"), "charging"); // BP Pulse arm (issue-099)
  assert.equal(normalizeCPO("CHARG-ELECTRA SPAIN SL"), "electra"); // (issue-099)
  assert.equal(normalizeCPO("ZES Şarj İstasyonları"), "electrip"); // TR rebrand: EPDK renamed ZES -> Electrip
});

test("first-word chop + country-token strip + diacritics", () => {
  assert.equal(normalizeCPO("Circle K"), "circle");
  assert.equal(normalizeCPO("Allego FR"), "allego");
  assert.equal(normalizeCPO("MERCEDes-BENZ HIGH-POWER CHARGING"), "mercedes-benz");
  assert.equal(normalizeCPO("Vattenfall - Max - Sambandsvägen 6"), "vattenfall");
  assert.equal(normalizeCPO("Eleport, UAB"), "eleport");
  assert.equal(normalizeCPO("AT"), "at"); // bare country-named operator keeps its key
  assert.equal(normalizeCPO(""), ""); // falsy passes through
});

test("idempotent — write-time (sync) and merge-time passes must not drift", () => {
  const samples = [
    "Q8H", "Power Dot", "Bilkraft", "Circle K", "EDRI Poland",
    "CHARG-ELECTRA SPAIN SL", "MERCEDes-BENZ HIGH-POWER CHARGING",
    "IBERDROLA CLIENTES", "eleport", "powerdot", "e.on",
    "ZES ŞARJ İSTASYONLARI A.Ş.", // TR rebrand -> electrip must be stable
  ];
  for (const s of samples) {
    const once = normalizeCPO(s);
    assert.equal(normalizeCPO(once), once, `normalizeCPO not idempotent for ${JSON.stringify(s)}`);
  }
});

test("the raw live spellings map onto CPO_TOP20 keys (the live regression)", () => {
  // What the live payload actually carried, and where it should land.
  const pairs = [
    ["power dot", "powerdot"], // the manifest key is the normalized one (issue-125)
    ["circle k", "circle"],
    ["q8h", "q8"],
    ["e.on drive", "e.on"],
    ["mercedes-benz high-power charging", "mercedes-benz"],
    ["charging together", "charging"],
  ];
  for (const [raw, expected] of pairs) {
    assert.equal(normalizeCPO(raw), expected, `${raw} should normalize to ${expected}`);
  }
  // And the shipped list carries the keys those should land on.
  for (const key of ["powerdot", "circle", "q8", "e.on", "charging"]) {
    assert.ok(CPO_TOP20.includes(key), `the shipped CPO_TOP20 must carry ${key}`);
  }
});

test("GUARD: both merge paths import and apply normalizeCPO (the issue-125 class)", () => {
  const merge = read("app/merge.js");
  const sync = read("app/sync-country.js");
  // Single-container path: merge.js owns the helper and applies it in its
  // per-provider passes.
  assert.match(merge, /export const normalizeCPO/, "merge.js must export the helper");
  // k8s path: the sync worker must import it from merge.js (not re-implement
  // a divergent copy) and apply it to the chargers it writes to Redis.
  assert.match(sync, /import\s*{[^}]*normalizeCPO[^}]*}\s*from\s*["']\.\/merge\.js["']/,
    "sync-country.js must import normalizeCPO from merge.js");
  assert.match(sync, /normalizeCPO\(c\.cpo\)/, "sync-country.js must normalize the cpo it writes");
});
