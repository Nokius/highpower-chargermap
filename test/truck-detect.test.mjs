// Truck-pad detection (issue-095)
//
// The sources flag trucks only in the site NAME ("Milence Truck Charging
// Station …", "AGROLA … LKW", "Vattenfall - Lastbil - …") — no feed exposes a
// vehicle class — so the client detects truck pads from the name with
// TRUCK_NAME_RE in app.js. That regex is the single source of truth: this test
// reads it back out of the shipped app.js (like coverage-strings reads the
// tagline) so the tested behaviour is exactly the shipped behaviour, and pins
// the known truck / non-truck names from the 2026-12-23 dataset.
//
// Run: node --test test/truck-detect.test.mjs
//
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const appJs = readFileSync(`${root}/public/js/app.js`, "utf8");

// Pull the shipped regex literal out of app.js and build an equivalent RegExp
// from the same source text (group 1 = the pattern, group 2 = the flags).
const m = appJs.match(/const TRUCK_NAME_RE = (\/.*\/)([a-z]*);/);
assert.ok(m, "TRUCK_NAME_RE must be a single-line literal in public/js/app.js");
const TRUCK = new RegExp(m[1].slice(1, -1), m[2] || "i");

test("the shipped TRUCK_NAME_RE detects the known truck names", () => {
  const truck = [
    "Milence Truck Charging Station Zwolle",
    "Uno-X Truck Alvdal EL",
    "St1 Lading Truck Sollibrua",
    "Neste-lataus TRUCK Janakkala Linnatuuli Itä",
    "DCB CHARGE Distripark 3 (E-Truck)",
    "Q8 Danmark A/S Q8 Truck Padborg Thorsvej 1",
    "Circle K Truck Sdr Borup",
    "AGROLA Konolfingen LKW",
    "Messe Fabrik LKW",
    "Vattenfall - Lastbil - Iduns väg 102",
  ];
  for (const name of truck) assert.ok(TRUCK.test(name), `expected TRUCK: ${name}`);
});

test("the shipped TRUCK_NAME_RE does not false-match ordinary station names", () => {
  const notTruck = [
    "Clever Skånevej 1",
    "Allego - Burger King - Erhvervsparken Klank 2B Galten",
    "Eviny DK Drejebænken",
    "Q8 Himmerland Motorvej Øst",
    "Shell Recharge Transport Rd", // "transport" alone is not a truck token
    "Allego - Go'on Taulov E20",
    "Spirii Logistikanpuisto", // a logistics park, not a truck pad by name
  ];
  for (const name of notTruck) assert.ok(!TRUCK.test(name), `expected NOT truck: ${name}`);
});
