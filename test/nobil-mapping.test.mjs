// NOBIL (Norway) mapper contract — pins the datadump → charger mapping
// without needing the live API key (issue-074).
//
// NOBIL's records are "typed attributes": one object per connector, each
// holding its own type + power in the same attr group. The mapping that
// matters for the map is (a) pairing a connector's type with its power
// 1:1, (b) Norwegian decimal commas, (c) dropping corrupt coordinates, and
// (d) keeping only DC ≥300 kW. test/fixtures/nobil-nor.json holds a small
// representative dump covering all of those.
//
// Run: node --test test/nobil-mapping.test.mjs
//
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import {
  toCharger,
  parsePosition,
  capacityKw,
  plugFromNobil,
  availability,
} from "../app/providers/no-nobil.js";
import { passesDataRule } from "../app/merge.js";

const root = fileURLToPath(new URL("..", import.meta.url));

// A minimal in-memory record builder so the tests don't depend on the exact
// fixture contents for the unit-level checks. `availability` (a typed
// attribute value, e.g. "By appointment") sets the NOBIL access attribute
// when given.
function record({ id, name, operator, position, connectors, availability }) {
  const conn = {};
  connectors.forEach((c, i) => {
    conn[String(i + 1)] = {
      a1: { id: 1, trans: c.plug, attrname: "Connector" },
      a2: { id: 2, trans: c.cap, attrname: "Charging capacity" },
      a3: c.evse ? { id: 3, trans: "EVSE UID", attrname: "EVSE UID", attrval: c.evse } : undefined,
    };
  });
  const st = {};
  if (availability) st.avail = { attrname: "Availability", trans: availability };
  return {
    csmd: { id, name, Operator: operator, Position: position, International_id: `NOR_${id}`, Zipcode: "0000", City: "OSLO" },
    attr: { conn, st },
  };
}

test("parsePosition handles the decimal-point form", () => {
  assert.deepEqual(parsePosition("(59.9139,10.7514)"), { lat: 59.9139, lon: 10.7514 });
});

test("parsePosition repairs a decimal comma in the longitude", () => {
  // NOBIL sometimes writes "(59.9139,10,7514)" — the longitude's decimal
  // point is a comma. Split on the first comma, join the rest with '.'.
  assert.deepEqual(parsePosition("(59.9139,10,7514)"), { lat: 59.9139, lon: 10.7514 });
});

test("parsePosition drops corrupt / out-of-globe coordinates", () => {
  assert.equal(parsePosition("not a position"), null);
  assert.equal(parsePosition("((999,999)"), null); // lat 999 is out of range
  assert.equal(parsePosition("(abc,10)"), null);
});

test("capacityKw reads the first number and normalises a decimal comma", () => {
  assert.equal(capacityKw("400 kW DC"), 400);
  assert.equal(capacityKw("62,5 kW DC"), 62.5);
  assert.equal(capacityKw("22 kW - 400V 3-phase max 32A"), 22);
  assert.equal(capacityKw("LBG"), 0); // biogas column — no electric power
});

test("plugFromNobil maps NOBIL connector labels to plug names", () => {
  assert.equal(plugFromNobil("CCS/Combo"), "ccs2");
  assert.equal(plugFromNobil("CHAdeMO"), "chademo");
  assert.equal(plugFromNobil("Type 2"), "type2");
  assert.equal(plugFromNobil("MCS"), "mcs");
  assert.equal(plugFromNobil("Tesla Connector Model"), "tesla");
});

test("toCharger keeps the strongest DC connector and filters AC-only power", () => {
  // A site with 10× 22 kW AC + 6× 400 kW DC + 2× 62.5 kW CHAdeMO must
  // report 400 kW (the max DC) and carry every connector type it has.
  const rec = record({
    id: 5907, name: "Skedsmo Senter", operator: "Uno-X",
    position: "(59.999966,11.040278)",
    connectors: [
      { plug: "Type 2", cap: "22 kW - 400V 3-phase max 32A" },
      { plug: "CCS/Combo", cap: "400 kW DC" },
      { plug: "CHAdeMO", cap: "62,5 kW DC", evse: "14409" },
    ],
  });
  const c = toCharger(rec);
  assert.equal(c.max_kw, 400, "must be the max DC power, not the AC 22");
  assert.ok(c.connectors.includes("ccs2") && c.connectors.includes("chademo") && c.connectors.includes("type2"));
  assert.deepEqual(c.evse_ids, ["14409"]);
  assert.equal(c.id, "no:nobil:NOR_5907");
  assert.equal(c.country, "NO");
  assert.equal(c.provider, "no-nobil");
  assert.ok(passesDataRule(c), "a 400 kW DC CCS site must pass the 300 kW rule");
});

test("toCharger marks an AC-only site as max_kw 0 (filtered by the rule)", () => {
  const rec = record({
    id: 86544, name: "Agathe", operator: "Some CPO",
    position: "(59.936458,10.767498)",
    connectors: [{ plug: "Type 2", cap: "7,4 kW - 230V 1-phase max 32A" }],
  });
  const c = toCharger(rec);
  assert.equal(c.max_kw, 0, "no DC column → no power attributed");
  assert.ok(!passesDataRule(c), "an AC-only site must not reach the map");
});

test("toCharger drops a station whose coordinates are unusable", () => {
  const rec = record({
    id: 1, name: "Corrupt", operator: "X",
    position: "((999,999)",
    connectors: [{ plug: "CCS/Combo", cap: "400 kW DC" }],
  });
  assert.equal(toCharger(rec), null);
});

test("the shipped NOBIL fixture maps cleanly (DC kept, AC + corrupt dropped)", async () => {
  const raw = await readFile(`${root}test/fixtures/nobil-nor.json`, "utf8");
  const stations = JSON.parse(raw).chargerstations;
  const mapped = stations.map(toCharger).filter(Boolean);
  // The fixture is 10 stations; one carries corrupt coordinates and is
  // dropped, leaving 9 mappable. One of the survivors carries a non-public
  // Availability value ("Employees" — issue-076) and must surface an access
  // flag; the public ones must not.
  assert.equal(mapped.length, 9);
  const flagged = mapped.filter((c) => c.access);
  assert.equal(flagged.length, 1, "the non-public fixture station is flagged");
  assert.deepEqual(flagged[0].access, { public: false, note: "Employees" });
  assert.ok(mapped.every((c) => c.access === undefined || c.access.public === false));
  const passing = mapped.filter(passesDataRule);
  // Exactly the 400 kW CCS/CHAdeMO multi-connector site reaches the map;
  // the 250 kW DC and the AC-only sites sit below the 300 kW rule.
  assert.ok(passing.length >= 1, "at least one DC ≥300 kW station must pass");
  for (const c of passing) {
    assert.ok(c.lat >= 57.4 && c.lat <= 71.7, `lat ${c.lat} is outside the NO plausibility box`);
  }
});

test("availability: the generic access flag (issue-076)", () => {
  // Public or no attribute at all -> nothing to flag.
  assert.equal(availability(record({ id: 1, name: "P", operator: "X", position: "(59,10)", connectors: [{ plug: "CCS", cap: "350 kW DC" }], availability: "Public" })), null);
  assert.equal(availability(record({ id: 2, name: "P", operator: "X", position: "(59,10)", connectors: [{ plug: "CCS", cap: "350 kW DC" }] })), null);
  // The four non-public NOBIL values all flag, keeping the register's word.
  for (const v of ["By appointment", "Visitors", "Employees"]) {
    const a = availability(record({ id: 3, name: "P", operator: "X", position: "(59,10)", connectors: [{ plug: "CCS", cap: "350 kW DC" }], availability: v }));
    assert.deepEqual(a, { public: false, note: v });
  }
  // toCharger carries the flag onto the charger (and omits it when null).
  const c = toCharger(record({ id: 4, name: "Depot", operator: "X", position: "(59,10)", connectors: [{ plug: "CCS", cap: "350 kW DC" }], availability: "Employees" }));
  assert.deepEqual(c.access, { public: false, note: "Employees" });
  assert.equal(toCharger(record({ id: 5, name: "Public", operator: "X", position: "(59,10)", connectors: [{ plug: "CCS", cap: "350 kW DC" }], availability: "Public" })).access, undefined);
});
