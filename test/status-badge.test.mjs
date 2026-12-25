#!/usr/bin/env node
// status-badge test (issue-121).
//
// The live (Go API) /api/status carries no top-level `mode` (it has
// cacheBuiltAt/countries instead). The old app.js `switch (status.mode)`
// therefore fell to its `default:` branch and the production site rendered
// "sample data" to every visitor. This test pins the shared, shape-agnostic
// derivation: the Go shape must never be classified as "sample" when it
// carries real per-source data, and the Node shape's labels must be
// unchanged.
//
// The helper (public/js/status-badge.js) is a classic script with a UMD
// tail; it assigns `statusBadge` to the global object, so importing it for
// its side effect exposes the API to this test.

import test from "node:test";
import assert from "node:assert/strict";

await import("../public/js/status-badge.js");
const { state } = globalThis.statusBadge;

const TIERS = {
  live: { label: "live", intervalMs: 6 * 3600 * 1000 },
  daily: { label: "daily", intervalMs: 24 * 3600 * 1000 },
};
const H = 3600 * 1000;

// The ACTUAL recorded Go-API shape (no `mode`): cacheBuiltAt + countries +
// per-source rows. Used for the regression assertion.
const goFixture = JSON.parse(
  (await import("node:fs")).readFileSync(new URL("./fixtures/status-go.json", import.meta.url), "utf8"),
);

test("Go shape (no `mode`) with real sources is NOT 'sample' (the live bug)", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const s = state(goFixture, now);
  assert.notEqual(s.state, "sample", "a Go shape with real data must not be classified as sample");
  assert.doesNotMatch(s.label, /sample data/i, "label must not say 'sample data'");
  // Two sources in the fixture errored (gb-fastned, gb-osprey) -> stale.
  assert.equal(s.state, "stale");
  assert.match(s.label, /^sources cached /);
  assert.equal(s.sample, true); // stale real data still gets the sample class
});

test("Go shape, every source fresh -> 'fresh', no sample class", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const status = {
    cacheBuiltAt: new Date(now).toISOString(),
    tiers: TIERS,
    sources: {
      CH: { country: "CH", tier: "live", fetchedAt: new Date(now - 1 * H).toISOString(), error: null },
      DE: { country: "DE", tier: "daily", fetchedAt: new Date(now - 2 * H).toISOString(), error: null },
    },
  };
  const s = state(status, now);
  assert.equal(s.state, "fresh");
  assert.equal(s.sample, false);
  assert.match(s.label, /^Data updated /);
});

test("Go shape, a source outside its tier window -> 'stale'", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const status = {
    tiers: TIERS,
    sources: {
      CH: { country: "CH", tier: "live", fetchedAt: new Date(now - 7 * H).toISOString(), error: null }, // 7h > 6h live
      DE: { country: "DE", tier: "daily", fetchedAt: new Date(now - 1 * H).toISOString(), error: null },
    },
  };
  const s = state(status, now);
  assert.equal(s.state, "stale");
  assert.equal(s.sample, true);
  assert.match(s.label, /^sources cached /);
});

test("Go shape, a failed source (no fetchedAt) -> 'stale'", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const status = {
    tiers: TIERS,
    sources: {
      CH: { country: "CH", tier: "live", fetchedAt: new Date(now - 1 * H).toISOString(), error: null },
      "gb-fastned": { country: "GB", tier: "daily", fetchedAt: null, error: "no credentials" },
    },
  };
  const s = state(status, now);
  assert.equal(s.state, "stale");
  assert.equal(s.sample, true);
});

test("Go shape with no sources at all -> 'sample'", () => {
  const now = Date.parse("2026-12-23T12:00:00Z");
  const s = state({ cacheBuiltAt: new Date(now).toISOString(), tiers: TIERS, sources: {} }, now);
  assert.equal(s.state, "sample");
  assert.equal(s.sample, true);
});

test("Node shape mode=cache stays 'fresh', label unchanged", () => {
  const fetchedAt = "2026-12-23T11:00:00Z";
  const now = Date.parse("2026-12-23T12:00:00Z");
  const s = state({ mode: "cache", refreshing: false, fetchedAt, sources: {}, tiers: TIERS }, now);
  assert.equal(s.state, "fresh");
  assert.equal(s.sample, false);
  assert.match(s.label, /^Data updated /);
});

test("Node shape mode=stale-cache -> 'stale', sample class", () => {
  const s = state({ mode: "stale-cache", refreshing: false, fetchedAt: "2026-12-23T11:00:00Z", tiers: TIERS }, Date.parse("2026-12-23T12:00:00Z"));
  assert.equal(s.state, "stale");
  assert.equal(s.sample, true);
  assert.match(s.label, /^sources cached /);
});

test("Node shape mode=sample -> 'sample'", () => {
  const s = state({ mode: "sample", refreshing: false, sources: {}, tiers: TIERS }, Date.parse("2026-12-23T12:00:00Z"));
  assert.equal(s.state, "sample");
  assert.equal(s.sample, true);
  assert.match(s.label, /sample data/i);
});

test("null status -> 'unknown', loading label, no sample class", () => {
  const s = state(null);
  assert.equal(s.state, "unknown");
  assert.equal(s.label, "loading…");
  assert.equal(s.sample, false);
});
