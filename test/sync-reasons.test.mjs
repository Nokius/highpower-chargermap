#!/usr/bin/env node
// sync-reasons test (issue-119).
//
// The per-country worker must never print "Sync <CC> failed (all providers):"
// with an empty reason. That happened when a provider loaded successfully
// (no exception) but every charger fell below the dataset rule (MT: 32
// pillars, strongest 60 kW, map keeps ≥300 kW) — the worker's failure branch
// then joined the `p.error` field, which was `null`.
//
// This pins the message helper the worker uses for the log line.

import test from "node:test";
import assert from "node:assert/strict";
import { failureReason } from "../app/sync-reasons.js";

test("a thrown load() keeps its original error text", () => {
  const msg = failureReason(
    { name: "mt-rews", error: "KML fetch failed: 429", chargers: 0, final: 0 },
    { country: "MT", minKw: 300 },
  );
  assert.equal(msg, "mt-rews: KML fetch failed: 429");
});

test("loaded but 0 kept produces a real, non-empty reason (the MT case)", () => {
  const msg = failureReason(
    { name: "mt-rews", error: null, chargers: 32, final: 0 },
    { country: "MT", minKw: 300 },
  );
  assert.ok(msg.length > 0, "reason must never be empty");
  assert.equal(msg, "mt-rews: loaded 32 chargers, none above 300 kW DC (the map's minimum)");
});

test("loaded 0 from source is distinguished from loaded-but-filtered", () => {
  const msg = failureReason(
    { name: "no-nobil", error: null, chargers: 0, final: 0 },
    { country: "NO", minKw: 300 },
  );
  assert.equal(msg, "no-nobil: loaded 0 chargers from the source");
});

test("the old failure mode is gone: null errors can no longer join to empty", () => {
  // Exactly what sync-country.js does in its failure branch.
  const perProvider = [
    { name: "mt-rews", error: null, chargers: 32, final: 0 },
  ];
  const line = perProvider
    .map((p) => failureReason(p, { country: "MT", minKw: 300 }))
    .join(" | ");
  assert.ok(line.trim().length > 0, "the logged reason must not be an empty string");
});
