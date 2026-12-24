#!/usr/bin/env node
// version-footer test (issue-124).
//
// The Go-API shape has no version/commit/buildDate at the top level, so the
// old footer logic rendered the literal string "dev" on every tagged release
// — the production site advertised itself as a development build. The new
// logic prefers the (Node-shape) /api/status values and falls back to the
// version.json baked into the front-end image at build time. This test pins
// that precedence on the pure display() core.

import test from "node:test";
import assert from "node:assert/strict";

await import("../public/js/version-footer.js");
const { display } = globalThis.versionFooter;

test("Node-shape status wins: version + short commit", () => {
  const d = display({
    status: { version: "0.7.3", commit: "bcd91b4deadbeef", buildDate: "2026-12-23T10:00:00Z" },
    baked: { version: "0.7.3", commit: "fb2e369" },
  });
  assert.equal(d.text, "0.7.3 (bcd91b4)");
  assert.match(d.title, /Version: 0.7\.3/);
  assert.match(d.title, /Commit: bcd91b4deadbeef/);
  assert.match(d.title, /Built:/);
});

test("v-prefixed version is stripped (the old app.js behaviour)", () => {
  const d = display({ status: { version: "v0.7.4", commit: "abc1234" }, baked: null });
  assert.equal(d.text, "0.7.4 (abc1234)");
});

test("Go shape (no version fields) falls back to the baked file — the live bug", () => {
  // The recorded Go shape: cacheBuiltAt/countries/sources/tiers, no version.
  const d = display({
    status: { cacheBuiltAt: "2026-12-23T12:00:00Z", countries: {}, sources: {} },
    baked: { version: "0.7.3", commit: "fb2e369a007e5273dd03472bfef6916fdead019d", buildDate: "2026-12-24T21:00:00Z" },
  });
  assert.notEqual(d.text, "dev", "a tagged image with a baked version must not show 'dev'");
  assert.equal(d.text, "0.7.3 (fb2e369)");
  assert.match(d.title, /Built:/);
});

test("status has version but no commit -> version only, no parentheses", () => {
  const d = display({ status: { version: "0.7.3" }, baked: null });
  assert.equal(d.text, "0.7.3");
  assert.equal(d.title, "Version: 0.7.3");
});

test("nothing anywhere -> 'dev' fallback (unchanged)", () => {
  const d = display({ status: null, baked: null });
  assert.equal(d.text, "dev");
  assert.match(d.title, /no version info/);
});

test("unknown/empty fields are treated as absent, not displayed", () => {
  const d = display({ status: { version: "unknown", commit: "unknown" }, baked: null });
  assert.equal(d.text, "dev");
});
