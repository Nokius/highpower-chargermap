import test from "node:test";
import assert from "node:assert/strict";
import { classifySyncRun } from "../app/sync-outcome.js";

// issue-158/#237: the pre-S4 check was `!good.length` -> exit 1. That is
// correct for "every provider really failed" but wrong for "every provider
// was correctly tier-skipped" (its 30-min/daily window has not elapsed) —
// the v0.7.11 deploy-kick of the daily countries crash-looped because of it.

test("all providers tier-skipped -> success (nothing advanced), not a failure", () => {
  const r = classifySyncRun([
    { name: "de-bundesnetz", skipped: true, error: null, final: [] },
  ]);
  assert.equal(r.ok, true, "all-skipped must not be a failure");
  assert.equal(r.nothingAdvanced, true, "…and nothing advanced");
});

test("one fresh provider + one skipped -> success", () => {
  const r = classifySyncRun([
    { name: "gb-eco-movement", skipped: false, error: null, final: [{ id: 1 }] },
    { name: "gb-mfg", skipped: true, error: null, final: [] },
  ]);
  assert.equal(r.ok, true);
  assert.equal(r.nothingAdvanced, false);
});

test("any real failure -> failure", () => {
  const r = classifySyncRun([
    { name: "gb-eco-movement", skipped: false, error: null, final: [{ id: 1 }] },
    { name: "gb-mfg", skipped: false, error: "CERT_HAS_EXPIRED", final: [] },
  ]);
  assert.equal(r.ok, false);
  assert.match(r.message, /gb-mfg/);
});

test("all providers failed -> failure", () => {
  const r = classifySyncRun([
    { name: "a", skipped: false, error: "timeout", final: [] },
    { name: "b", skipped: false, error: "403", final: [] },
  ]);
  assert.equal(r.ok, false);
});

test("pulled but kept nothing (under the dataset minimum) -> healthy steady state", () => {
  const r = classifySyncRun([
    { name: "mt-rews", skipped: false, error: null, final: [] }, // 0 kept (MIN_KW)
  ]);
  assert.equal(r.ok, true);
  assert.equal(r.nothingAdvanced, true);
});
