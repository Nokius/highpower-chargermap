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

// Pull the shipped regex literals out of app.js and build equivalent Regexps
// from the same source text so the tested behaviour is exactly the shipped
// behaviour. (Group 1 = pattern, group 2 = flags.)
function reFrom(src) {
  const mm = appJs.match(new RegExp("const " + src + " = (\\/.*\\/)([a-z]*);"));
  assert.ok(mm, src + " must be a single-line literal in public/js/app.js");
  return new RegExp(mm[1].slice(1, -1), mm[2] || "i");
}
const TRUCK = reFrom("TRUCK_NAME_RE");
const ADDR_DEDICATED = reFrom("TRUCK_ADDR_DEDICATED");
const ADDR_AREA = reFrom("TRUCK_ADDR_AREA");
const ADDR_ZONE = reFrom("TRUCK_ADDR_ZONE");
const ADDR_NOT = reFrom("TRUCK_ADDR_NOT");
// The same predicate the shipped app.js uses (kept in lockstep by the test).
function hasTruckSignal(c) {
  if (TRUCK.test(c.name || "")) return true;
  const ad = (c.address || "") + " " + (c.city || "");
  if (ADDR_DEDICATED.test(ad)) return true;
  if (ADDR_AREA.test(ad) && ADDR_ZONE.test(ad) && !ADDR_NOT.test(ad)) return true;
  return false;
}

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
    // Swedish truck family (issue-143): lastbil + its compounds. lastbil\w*
    // catches the plural and the "truck charger" / "truck charging" words the
    // NOBIL SE register uses; a bare \b(lastbil)\b missed all of these.
    "Lecab | Lastbilar",
    "Toveks Lastbilar Falköping snabbladdare",
    "Börjessons Lastbilar AB Alingsås HPC",
    "Alecta F - Norrtälje Lastbilsladdning",
    "LIR TEKNIK Z-kW Lastbilsladdare - STRÖMSUND",
    "kWatt Umeå Lastbil",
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
    // "transporter" was REMOVED from the name list (issue-095 precision rule):
    // in German it means VAN (VW Transporter) — a van site must not be truck.
    "Transporter Depot Ladepunkt",
    // a street name containing the letters l-k-w must not match (word boundary)
    "Laden an der Melkweg",
    // a car/van site whose name merely contains the letters l-a-s-t in another
    // word must not be truck ("lastbil" only counts from the word start)
    "Allego - Solna Lasta 4",
  ];
  for (const name of notTruck) assert.ok(!TRUCK.test(name), `expected NOT truck: ${name}`);
});

test("address fallback marks only DEDICATED truck areas, never capability notes", () => {
  const mk = (name, address, city) => hasTruckSignal({ name, address, city, cpo: "x", connectors: [] });
  // dedicated truck-area addresses mark (name is a bare operator label)
  assert.ok(mk("Milence", "Alexander-von-Humboldt-Str. 1, LKW Parkplatz SVG", "Homburg"), "LKW Parkplatz marks");
  assert.ok(mk("E.ON Drive Infrastructure", "Altenwerder Hauptdeich 0, LKW Parkplatz Hafen", "Hamburg"), "LKW Parkplatz Hafen marks");
  assert.ok(mk("Shell Deutschland GmbH", "Georgswerder Bogen 12, LKW Parkplatz", "Hamburg"), "LKW Parkplatz marks (2)");
  // a truck + zone word in the address marks when the name is clean
  assert.ok(mk("Some Operator", "Truck depot zone 4", "Rotterdam"), "truck + depot marks");
  // capability notes must NOT mark: "a truck could fit" != "designed for trucks"
  assert.ok(!mk("Den Ouden Vlagheide - CP2", "Vlagheide 6b (trucks possible)", "Schijndel"), "trucks possible is rejected");
  assert.ok(!mk("Beste Lader", "Truck möglich, Parkplatz B", "München"), "truck möglich is rejected");
  // a bare parking with no truck word must NOT mark
  assert.ok(!mk("Shell Recharge", "Parkplatz A, Gewerbering 12", "Olching"), "plain parking is not truck");
});
