// Unique charger id invariant (issue-064)
//
// The client keeps its markers in a Map keyed by charger.id and the Go API
// keys the per-country Redis hash on it, so a duplicate id silently
// overwrites one station with another (last-write-wins) — which is how the
// IONITY filter rendered Shell stations (NDW's loc.id is per-party, not
// global). Providers are responsible for unique ids (ndw-ocpi now emits
// nl:ndw:<party_id>:<loc.id>); this test pins the invariant and the
// ensureUniqueIds() backstop that merge.js / sync-country.js apply.
//
// Run: node --test test/unique-ids.test.mjs
//
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { ensureUniqueIds } from "../app/merge.js";
import { ndwChargerId } from "../app/providers/ndw-ocpi.js";

const root = fileURLToPath(new URL("..", import.meta.url));

test("ensureUniqueIds keeps first occurrences and suffixes repeats", () => {
  const chargers = [
    { id: "nl:ndw:19", provider: "ndw-ocpi" },
    { id: "nl:ndw:19", provider: "ndw-ocpi" },
    { id: "nl:ndw:19", provider: "ndw-ocpi" },
    { id: "nl:ndw:50", provider: "ndw-ocpi" },
  ];
  ensureUniqueIds(chargers);
  assert.deepEqual(
    chargers.map((c) => c.id),
    ["nl:ndw:19", "nl:ndw:19-2", "nl:ndw:19-3", "nl:ndw:50"],
  );
  // ...and is a no-op on an already-unique list
  const clean = [{ id: "a:1" }, { id: "b:2" }];
  ensureUniqueIds(clean);
  assert.deepEqual(clean.map((c) => c.id), ["a:1", "b:2"]);
});

test("ndwChargerId is unique for colliding loc.id values from different parties", () => {
  // The real-world collision: NDW loc id 19 is IONITY's, Shell's and
  // Velian's at once. The party prefix must disambiguate.
  const a = ndwChargerId({ id: 19, party_id: "IOY" });
  const b = ndwChargerId({ id: 19, party_id: "TNM" });
  const c = ndwChargerId({ id: 19, party_id: "VLN" });
  assert.notEqual(a, b);
  assert.notEqual(a, c);
  assert.notEqual(b, c);
  // party_id missing from the top level (older feed shape) falls back to
  // the operator/suboperator party.
  assert.equal(
    ndwChargerId({ id: 50, operator: { party_id: "TNM" } }),
    "nl:ndw:TNM:50",
  );
});

test("the shipped dataset has no duplicate charger ids", async () => {
  let raw;
  try {
    raw = await readFile(`${root}data/cache.json`, "utf8");
  } catch {
    return; // no local cache (fresh clone) — nothing shipped to check
  }
  const ids = new Set();
  const dupes = [];
  for (const c of JSON.parse(raw).chargers) {
    if (ids.has(c.id)) dupes.push(c.id);
    ids.add(c.id);
  }
  assert.equal(dupes.length, 0, `duplicate charger ids: ${dupes.slice(0, 10).join(", ")}`);
});
