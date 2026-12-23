// Coverage-string tracker — keeps the human-readable country counts in
// sync with app/source-meta.js (the single source of truth).
//
// The coverage is stated in prose in several places (the map tagline, the
// app's COUNTRY_NAMES comment, the README, and the /sources lead). Those
// prose strings are NOT generated; they are written by hand. This test
// re-derives the numbers from source-meta.js and fails if a hand-written
// string drifts from the truth — e.g. Switzerland is not an EU member
// (issue-087), so the tagline is "14 EU + Switzerland, UK, Norway +
// Türkiye", not "15 EU + …".
//
// Adding a new country to source-meta.js will fail this test until the
// affected prose is updated. For a NEW non-EU country you must also add its
// prose form to NON_EU_PROSE below.
//
// Run: node --test test/coverage-strings.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { SOURCES } from "../app/source-meta.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");

// EU-27 member states (ISO alpha-2). Stable; a country leaving the EU is a
// political event, not a data change — update deliberately if it happens.
const EU_MEMBERS = new Set([
  "AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR",
  "HR", "HU", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO",
  "SE", "SI", "SK",
]);

// How each NON-EU live country is written in the human-facing prose. Add an
// entry here when a new non-EU country goes live.
const NON_EU_PROSE = {
  CH: "Switzerland",
  GB: "UK",
  NO: "Norway",
  TR: "Türkiye",
};

const live = Object.values(SOURCES);
const liveCountries = [...new Set(live.map((s) => s.country))];
const euLive = liveCountries.filter((c) => EU_MEMBERS.has(c));
const nonEuLive = liveCountries.filter((c) => !EU_MEMBERS.has(c));

test("sanity: the split is coherent (EU + non-EU = total)", () => {
  assert.equal(euLive.length + nonEuLive.length, liveCountries.length);
});

test("every non-EU live country has a prose form", () => {
  for (const c of nonEuLive) {
    assert.ok(NON_EU_PROSE[c], `add a prose form for non-EU country ${c} in test/coverage-strings.test.mjs`);
  }
});

test("/sources lead: country total, EU count, source count and non-EU names", () => {
  const lead = (read("public/sources.html").match(/<p class="lead">[\s\S]*?<\/p>/) || [])[0]
    .replace(/<[^>]+>/g, " "); // strip tags, keep text
  assert.match(lead, /countries/i, "lead must state a country total");
  assert.equal(parseInt(lead.match(/(\d+)\s+countries/)[1], 10), liveCountries.length, "lead country total");
  assert.equal(parseInt(lead.match(/(\d+)\s+EU member states/)[1], 10), euLive.length, "lead EU count");
  assert.equal(parseInt(lead.match(/(\d+)\s+sources/)[1], 10), live.length, "lead source count");
  for (const c of nonEuLive) assert.ok(lead.includes(NON_EU_PROSE[c]), `lead must name ${NON_EU_PROSE[c]}`);
});

test("index.html tagline: EU count and non-EU names", () => {
  const tag = (read("public/index.html").match(/class="tagline">([^<]+)</) || [])[1] || "";
  assert.ok(tag, "tagline not found");
  assert.equal(parseInt(tag.match(/(\d+)\s+EU/)[1], 10), euLive.length, "tagline EU count");
  for (const c of nonEuLive) assert.ok(tag.includes(NON_EU_PROSE[c]), `tagline must name ${NON_EU_PROSE[c]}`);
});

test("app.js COUNTRY_NAMES comment: EU count and total", () => {
  const m = read("public/js/app.js").match(/countries are listed \((\d+) EU[^\n]*?=\s*(\d+)\)/);
  assert.ok(m, "COUNTRY_NAMES count comment not found");
  assert.equal(parseInt(m[1], 10), euLive.length, "comment EU count");
  assert.equal(parseInt(m[2], 10), liveCountries.length, "comment total");
});

test("README: EU count and non-EU names", () => {
  const m = read("README.md").match(/(\d+) EU \+ Switzerland/);
  assert.ok(m, "README coverage line not found");
  assert.equal(parseInt(m[1], 10), euLive.length, "README EU count");
  for (const c of nonEuLive) assert.ok(read("README.md").includes(NON_EU_PROSE[c]), `README must name ${NON_EU_PROSE[c]}`);
});
