/**
 * GB PCPR mapping contract test (issue-066).
 *
 * The Eco-Movement PCPR API is token-gated, so the live feed can't be fetched
 * in CI. This test pins the location→charger mapping against a representative
 * OCPI 2.2 sample, so a future change in the PCPR response shape (or in our
 * mapping) is caught here rather than silently producing 0 (or wrong) UK
 * markers once a real token is supplied.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { toCharger, readTokens } from "../app/providers/gb-eco-movement.js";
import { toCharger as toFastned, readAuth as readFastnedAuth } from "../app/providers/gb-fastned.js";
import { toCharger as toBeEV } from "../app/providers/gb-be-ev.js";
import { toCharger as toOsprey, extractToken as extractOspreyToken } from "../app/providers/gb-osprey.js";
import { toCharger as toGridserve, readKey as readGridserveKey } from "../app/providers/gb-gridserve.js";
import { passesDataRule } from "../app/merge.js";

// The provider is multi-token: one labeled token per CPO fleet. The mapping
// takes the fleet it belongs to (scopes the charger id).
const IONITY_FLEET = { label: "IONITY", slug: "ionity" };

// A representative slice of the PCPR /locations payload (OCPI 2.2).
const SAMPLE = [
  // Full-featured DC site: two EVSEs, CCS2 315 kW + AC type2 7.4 kW.
  {
    id: "L1",
    name: "IONITY M6",
    address: "Some Rd",
    city: "Bromley",
    postal_code: "BR1",
    country: "GBR",
    coordinates: { latitude: "51.39", longitude: "0.02" },
    operator: { party_id: "ION", name: "IONITY" },
    evses: [
      {
        uid: "0001",
        status: "AVAILABLE",
        connectors: [
          { id: "c1", standard: "IEC_62196_T2_COMBO", max_voltage: 900, max_amperage: 350, max_electric_power: 315000 },
        ],
      },
      {
        uid: "0002",
        status: "AVAILABLE",
        connectors: [{ id: "c2", standard: "IEC_62196_T2", max_electric_power: 7400 }],
      },
    ],
  },
  // Power field omitted — must be derived from max_voltage * max_amperage.
  {
    id: "L3",
    name: "Truck HPC",
    city: "Leeds",
    country: "GBR",
    coordinates: { latitude: "53.8", longitude: "-1.55" },
    operator: { name: "Shell Recharge" },
    evses: [
      {
        uid: "0009",
        status: "CHARGING",
        connectors: [{ id: "ca", standard: "IEC_62196_T2_COMBO", max_voltage: 1000, max_amperage: 400 }],
      },
    ],
  },
  // AC-only site — maps fine but must be dropped by the DC≥300 rule.
  {
    id: "L4",
    name: "AC only",
    city: "London",
    country: "GBR",
    coordinates: { latitude: "51.5", longitude: "0.1" },
    operator: { name: "Shell Recharge" },
    evses: [{ uid: "0011", status: "AVAILABLE", connectors: [{ id: "cc", standard: "IEC_62196_T2", max_electric_power: 22000 }] }],
  },
  // A stray non-GB record — must be excluded by the GBR guard.
  {
    id: "L5",
    name: "Stray DE",
    city: "Berlin",
    country: "DEU",
    coordinates: { latitude: "52.5", longitude: "13.4" },
    operator: { name: "X" },
    evses: [
      { uid: "0012", status: "AVAILABLE", connectors: [{ id: "cd", standard: "IEC_62196_T2_COMBO", max_electric_power: 350000 }] },
    ],
  },
];

test("toCharger maps a location to the app's charger schema (NDW shape)", () => {
  const c = toCharger(SAMPLE[0], IONITY_FLEET);
  assert.equal(c.id, "gb:eco:ionity:L1"); // fleet-scoped id
  assert.equal(c.country, "GB");
  assert.equal(c.cpo, "IONITY");
  assert.equal(c.max_kw, 315); // strongest connector (CCS2 315 kW)
  assert.ok(c.connectors.includes("ccs2"));
  assert.equal(c.status, "available");
  // The exact field set the merge layer + client rely on.
  for (const k of ["id", "name", "cpo", "address", "postal_code", "city", "country", "lat", "lon", "max_kw", "status", "connectors", "evse_ids", "provider", "source"]) {
    assert.ok(k in c, `missing field: ${k}`);
  }
  assert.equal(typeof c.lat, "number"); // string lat/lon coerced to number
});

test("a missing max_electric_power is derived from voltage * amperage", () => {
  const c = toCharger(SAMPLE[1], IONITY_FLEET);
  assert.equal(c.max_kw, 400); // 1000V * 400A = 400 000 W
});

test("a non-GB record is dropped by the country guard", () => {
  assert.equal(toCharger(SAMPLE[3], IONITY_FLEET), null);
});

test("only the DC-capable, >=300 kW sites survive the data rule", () => {
  const mapped = SAMPLE.map((loc) => toCharger(loc, IONITY_FLEET)).filter(Boolean);
  const kept = mapped.filter(passesDataRule);
  assert.deepEqual(
    kept.map((c) => c.id).sort(),
    ["gb:eco:ionity:L1", "gb:eco:ionity:L3"], // L4 (AC-only) is excluded
  );
});

test("readTokens parses the JSON token list, dedups the bare token, and tolerates blanks", () => {
  process.env.GB_ECO_MOVEMENT_TOKENS =
    '[{"label":"IONITY","token":"tok-1"},{"token":"tok-2"},{"label":"Shell Recharge","token":"tok-3"},{"label":"Empty","token":"  "}]';
  process.env.GB_ECO_MOVEMENT_TOKEN = "tok-1";
  const t = readTokens();
  // blank token dropped; the bare token equals IONITY's, so it is not added twice
  assert.deepEqual(t.map((x) => x.label), ["IONITY", "pcpr", "Shell Recharge"]);
  assert.deepEqual(t.map((x) => x.slug), ["ionity", "pcpr", "shell-recharge"]);

  // A distinct bare token is added as its own "pcpr" fleet.
  process.env.GB_ECO_MOVEMENT_TOKEN = "tok-4";
  assert.deepEqual(readTokens().map((x) => x.label), ["IONITY", "pcpr", "Shell Recharge", "pcpr"]);

  // Only the bare token (the pre-multi-token form) still works.
  delete process.env.GB_ECO_MOVEMENT_TOKENS;
  assert.deepEqual(readTokens(), [{ label: "pcpr", slug: "pcpr", token: "tok-4" }]);

  // Neither set -> empty list (the provider then throws the actionable error).
  delete process.env.GB_ECO_MOVEMENT_TOKEN;
  assert.deepEqual(readTokens(), []);
});

// ---------------------------------------------------------------------------
// Fastned UK (issue-069): a third provider for GB, token-gated, so it is
// pinned against a sample too. The operator string "Fastned UK" first-words
// to the same `fastned` key as the NL fleet — one operator in the app.
// ---------------------------------------------------------------------------
const FASTNED_SAMPLE = [
  {
    id: "F1",
    name: "Fastned M4 J6",
    city: "Bromley",
    country: "GBR",
    coordinates: { latitude: "51.37", longitude: "0.12" },
    operator: { name: "Fastned UK" },
    evses: [
      {
        uid: "u1",
        status: "AVAILABLE",
        connectors: [{ id: "fc1", standard: "IEC_62196_T2_COMBO", max_voltage: 900, max_amperage: 400, max_electric_power: 360000 }],
      },
    ],
  },
];

test("fastned: toCharger maps a location to the app's charger schema", () => {
  const c = toFastned(FASTNED_SAMPLE[0]);
  assert.equal(c.id, "gb:fastned:F1"); // country-scoped id, unique across feeds
  assert.equal(c.country, "GB");
  assert.equal(c.cpo, "Fastned UK"); // normalised to `fastned` in merge.js
  assert.equal(c.max_kw, 360);
  assert.equal(c.provider, "gb-fastned");
  assert.ok(passesDataRule(c)); // 360 kW DC passes
});

test("fastned: readAuth reads the header key + value pair (trimmed, empty when unset)", () => {
  const prevK = process.env.GB_FASTNED_HEADER_KEY;
  const prevV = process.env.GB_FASTNED_HEADER_VALUE;
  process.env.GB_FASTNED_HEADER_KEY = "  X-API-Key  ";
  process.env.GB_FASTNED_HEADER_VALUE = "  secret-abc  ";
  assert.deepEqual(readFastnedAuth(), { key: "X-API-Key", value: "secret-abc" });
  delete process.env.GB_FASTNED_HEADER_KEY;
  delete process.env.GB_FASTNED_HEADER_VALUE;
  // Either half missing -> the provider throws the actionable error.
  assert.deepEqual(readFastnedAuth(), { key: "", value: "" });
  if (prevK !== undefined) process.env.GB_FASTNED_HEADER_KEY = prevK;
  if (prevV !== undefined) process.env.GB_FASTNED_HEADER_VALUE = prevV;
});

// ---------------------------------------------------------------------------
// Be.EV (issue-070): a fourth provider for GB, keyless via the Fuuse
// open-data proxy. Same OCPI 2.2 envelope, so it reuses the shared mapper.
// The operator "Be.EV" is a dotted brand -> first-words to the key `be.ev`.
// Be.EV is mostly AC; only DC >=300 kW sites survive the data rule.
// ---------------------------------------------------------------------------
const BEEV_SAMPLE = [
  // A real DC site from the feed (Asda Express, Manchester, UUID id).
  {
    id: "84669bd4-80dc-4e7e-9d67-d2102a667145",
    name: "Asda Express Toller Lane",
    city: "Manchester",
    postal_code: "M19 5BA",
    country: "GBR",
    coordinates: { latitude: "53.4614", longitude: "-2.2247" },
    operator: { name: "Be.EV" },
    evses: [
      { uid: "a1", status: "AVAILABLE", connectors: [{ id: "c1", standard: "IEC_62196_T2_COMBO", max_voltage: 500, max_amperage: 600, max_electric_power: 300000 }] },
      { uid: "a2", status: "AVAILABLE", connectors: [{ id: "c2", standard: "CHADEMO", max_voltage: 500, max_amperage: 600, max_electric_power: 300000 }] },
    ],
  },
  // A real AC-only site (3-phase type2) — maps fine but must be dropped by the DC>=300 rule.
  {
    id: "178112",
    name: "CMMC MRI",
    city: "Manchester",
    country: "GBR",
    coordinates: { latitude: "53.4614", longitude: "-2.2247" },
    operator: { name: "Be.EV" },
    evses: [{ uid: "b1", status: "INOPERATIVE", connectors: [{ id: "c3", standard: "IEC_62196_T2", max_voltage: 415, max_amperage: 4, max_electric_power: 3000 }] }],
  },
  // A stray non-GB record — must be excluded by the GBR guard.
  {
    id: "999999",
    name: "Stray IE",
    city: "Dublin",
    country: "IRL",
    coordinates: { latitude: "53.34", longitude: "-6.25" },
    operator: { name: "Be.EV" },
    evses: [{ uid: "d1", status: "AVAILABLE", connectors: [{ id: "c4", standard: "IEC_62196_T2_COMBO", max_electric_power: 300000 }] }],
  },
];

test("be-ev: toCharger maps a location to the app's charger schema", () => {
  const c = toBeEV(BEEV_SAMPLE[0]);
  assert.equal(c.id, "gb:beev:84669bd4-80dc-4e7e-9d67-d2102a667145"); // country-scoped, UUID id kept
  assert.equal(c.country, "GB");
  assert.equal(c.cpo, "Be.EV"); // first-words to the `be.ev` key in merge.js
  assert.equal(c.max_kw, 300);
  assert.ok(c.connectors.includes("ccs2"));
  assert.ok(c.connectors.includes("chademo"));
  assert.equal(c.provider, "gb-be-ev");
  assert.ok(passesDataRule(c)); // 300 kW DC passes
});

test("be-ev: only the DC >=300 kW sites survive (AC-only + non-GB dropped)", () => {
  const mapped = BEEV_SAMPLE.map((loc) => toBeEV(loc)).filter(Boolean);
  const kept = mapped.filter(passesDataRule);
  assert.deepEqual(
    kept.map((c) => c.id),
    ["gb:beev:84669bd4-80dc-4e7e-9d67-d2102a667145"], // the 3-phase AC site + the IRL site are excluded
  );
});

// ---------------------------------------------------------------------------
// Osprey Charging (issue-073): a fifth provider for GB — its own OCPI 2.2.1
// open-data API behind Bearer-token auth (issued against a username/password).
// Same OCPI 2.2 envelope, so it reuses the shared mapper.
// ---------------------------------------------------------------------------
const OSPREY_SAMPLE = {
  id: "loc-42",
  name: "Osprey Rapid — Test Site",
  city: "London",
  country: "GBR",
  coordinates: { latitude: "51.5074", longitude: "-0.1278" },
  operator: { name: "Osprey Charging" },
  last_updated: "2026-12-22T09:00:00Z",
  evses: [
    { uid: "e1", status: "AVAILABLE", connectors: [{ id: "c1", standard: "IEC_62196_T2_COMBO", max_voltage: 500, max_amperage: 500, max_electric_power: 300000 }] },
  ],
};

test("osprey: toCharger maps a location to the app's charger schema", () => {
  const c = toOsprey(OSPREY_SAMPLE);
  assert.equal(c.id, "gb:osprey:loc-42"); // country-scoped
  assert.equal(c.country, "GB");
  assert.equal(c.cpo, "Osprey Charging"); // first-words to the `osprey` key
  assert.equal(c.max_kw, 300);
  assert.ok(c.connectors.includes("ccs2"));
  assert.equal(c.provider, "gb-osprey");
  assert.ok(passesDataRule(c));
});

test("osprey: extractToken finds the token in the common login-response shapes", () => {
  assert.equal(extractOspreyToken({ access_token: "abc123" }), "abc123");
  assert.equal(extractOspreyToken({ token: "tok-1" }), "tok-1");
  assert.equal(extractOspreyToken({ data: { token: "nested" } }), "nested");
  // A string body is treated as a raw (already-trimmed) token: load()
  // JSON-parses the response first, so a JSON-object body never reaches
  // extractToken still as a string.
  assert.equal(extractOspreyToken("  raw  "), "raw");
  assert.equal(extractOspreyToken({}), "");
});

// ---------------------------------------------------------------------------
// Gridserve (issue-140): a sixth provider for GB — its own OCPI open-data API
// (PCPR) behind a single `ec-subscription-key` header. Gridserve's envelope is
// {locations:[…]} rather than the OCPI-standard {data:[…]}, so the mapping is
// pinned here against the documented shape. The key gates the live endpoint;
// the mapping + key-reader are exercised without it.
// ---------------------------------------------------------------------------
const GRIDSERVE_SAMPLE = [
  // A DC HPC site straight from the doc's shape (UUID id, GBR, CCS2 350 kW).
  {
    id: "27b13b5e-77c1-4943-b209-d128b0fd3690",
    name: "Gridserve HPC — Example Location",
    address: "1 Example Street",
    city: "Example City",
    postal_code: "EC1A 1AA",
    country: "GBR",
    // The doc pairs the London post code EC1A 1AA with lon -126 (Alaska) — a
    // self-inconsistent example; a real record is plausibly located, so the
    // sample uses a genuine London coordinate to pass the isPlausible guard.
    coordinates: { latitude: 51.515, longitude: -0.092 },
    operator: { name: "Gridserve" },
    evses: [
      { uid: "g1", status: "AVAILABLE", connectors: [{ id: "c1", standard: "IEC_62196_T2_COMBO", max_voltage: 500, max_amperage: 700, max_electric_power: 350000 }] },
    ],
  },
  // AC-only site — maps fine but must be dropped by the DC>=300 rule.
  {
    id: "ac-1",
    name: "Gridserve AC",
    city: "London",
    country: "GBR",
    coordinates: { latitude: 51.5, longitude: 0.1 },
    operator: { name: "Gridserve" },
    evses: [{ uid: "a1", status: "AVAILABLE", connectors: [{ id: "ca", standard: "IEC_62196_T2", max_electric_power: 22000 }] }],
  },
];

test("gridserve: toCharger maps a location to the app's charger schema", () => {
  const c = toGridserve(GRIDSERVE_SAMPLE[0]);
  assert.equal(c.id, "gb:gridserve:27b13b5e-77c1-4943-b209-d128b0fd3690"); // country-scoped, UUID kept
  assert.equal(c.country, "GB");
  assert.equal(c.cpo, "Gridserve"); // first-words to the `gridserve` key
  assert.equal(c.max_kw, 350);
  assert.ok(c.connectors.includes("ccs2"));
  assert.equal(c.provider, "gb-gridserve");
  assert.ok(passesDataRule(c)); // 350 kW DC passes
});

test("gridserve: only the DC >=300 kW sites survive (AC-only dropped)", () => {
  const mapped = GRIDSERVE_SAMPLE.map((loc) => toGridserve(loc)).filter(Boolean);
  const kept = mapped.filter(passesDataRule);
  assert.deepEqual(
    kept.map((c) => c.id),
    ["gb:gridserve:27b13b5e-77c1-4943-b209-d128b0fd3690"], // the 22 kW AC site is excluded
  );
});

test("gridserve: readKey reads the subscription key (trimmed, empty when unset)", () => {
  const prev = process.env.GB_GRIDSERVE_API_KEY;
  process.env.GB_GRIDSERVE_API_KEY = "  gs-secret-123  ";
  assert.equal(readGridserveKey(), "gs-secret-123");
  delete process.env.GB_GRIDSERVE_API_KEY;
  // Unset -> blank; the provider then throws its actionable "set the key" error.
  assert.equal(readGridserveKey(), "");
  if (prev !== undefined) process.env.GB_GRIDSERVE_API_KEY = prev;
});


import { SOURCES, TIERS } from "../app/source-meta.js";

// issue-149/#223 (S4): GB runs a 30-min tick for its four live OCPI feeds and
// keeps its two rate-limited feeds daily. The split is a data decision — lock
// it here so a bulk tier rewrite (or the source-meta/chart drift of issue-015)
// cannot silently change what the sources page promises users.
test("GB: four frequent (30 min) feeds + two daily rate-limited feeds", () => {
  const frequent = ["gb-eco-movement", "gb-fastned", "gb-osprey", "gb-gridserve"];
  const daily = ["gb-mfg", "gb-be-ev"];
  for (const n of frequent) {
    assert.equal(SOURCES[n]?.tier, "frequent", `${n} should be the frequent (30 min) tier`);
  }
  for (const n of daily) {
    assert.equal(SOURCES[n]?.tier, "daily", `${n} stays daily (rate limit)`);
  }
  // the frequent tier must exist and be 30 min
  assert.equal(TIERS.frequent?.intervalMs, 30 * 60 * 1000);
});
