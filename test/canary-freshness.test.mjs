/**
 * tools/canary-freshness.mjs — the slot-aware staleness budgets.
 *
 * The budget for a tier is "hours since the most recent scheduled slot
 * (today's, or — before today's first slot — yesterday's last one) + cap +
 * drift". These tests pin that arithmetic, including the edges that matter:
 * before today's first slot, and the boundary just past a slot. The final
 * test documents WHY the drift is 1.5h (the IONOS control plane runs
 * Europe/Berlin, so the UTC-labeled slots fire ~1h early; the drift absorbs
 * that offset plus real controller/clock skew).
 */
import { test } from "node:test";
import assert from "node:assert/strict";

const { SLOTS, CAP_H, DRIFT_H, maxAgeAt } = await import("../tools/canary-freshness.mjs");

// hourNow as a float in hours; e.g. 11.6 = 11:36.
test("slots mirror the chart's cron expressions", () => {
  assert.deepEqual(SLOTS.live, [3, 9, 15, 21]); // "0 3/6 * * *"
  assert.deepEqual(SLOTS.daily, [3]); // "0 3 * * *"
});

test("live at 11:36 UTC: last slot 09:00 -> 2.6h + cap + drift", () => {
  const expected = (11.6 - 9) + CAP_H + DRIFT_H;
  assert.ok(Math.abs(maxAgeAt(11.6) - expected) < 1e-9, `got ${maxAgeAt(11.6)}, want ${expected}`);
});

test("live just after the 03:00 slot: budget tolerates the previous slot's data", () => {
  // The 03:00 job may still be RUNNING right after the slot (it runs at most
  // CAP_H, plus DRIFT of controller lag). While it is, the data legitimately
  // still reflects the PREVIOUS slot — up to one full interval old. So the
  // budget here must be ~one interval, not a small "fresh window" — the old
  // small budget is exactly what false-breach'd the 09:00 run in v0.7.11.
  const b = maxAgeAt(3.02);
  assert.ok(b >= 6 - 0.5 && b <= 6.5, `expected ~1 interval budget in the grace window, got ${b}h`);
});

test("regression (issue-158): the 09:00 FI run — a still-running slot must not false-breach", () => {
  // v0.7.11, 09:03 UTC: the 09:00 FI job was still running (finished 09:06)
  // and the data was from the 03:00 run (6.01h old). The old budget was
  // since+cap+drift = 2.3h < 6.01h -> red run for a healthy feed. With the
  // in-slot grace the budget is ~since+interval = 6.06h > 6.01h -> healthy.
  const b = maxAgeAt(9 + 3.8 / 60); // 09:03:48
  assert.ok(b > 6.01, `expected the grace budget to exceed 6.01h, got ${b}h`);
});

test("live before the first slot (02:00): last slot was yesterday 21:00 -> 5h + cap + drift", () => {
  const expected = (2.0 - (21 - 24)) + CAP_H + DRIFT_H; // 2.0 - (-3) = 5
  assert.ok(Math.abs(maxAgeAt(2.0) - expected) < 1e-9, `got ${maxAgeAt(2.0)}, want ${expected}`);
});

test("live just before the last slot (20:59): last slot 15:00 -> ~6h + cap + drift", () => {
  const expected = (20.98 - 15) + CAP_H + DRIFT_H;
  assert.ok(Math.abs(maxAgeAt(20.98) - expected) < 1e-9, `got ${maxAgeAt(20.98)}, want ${expected}`);
});

test("daily at 02:00 UTC (before the 03:00 slot): last run was yesterday 03:00 -> 23h + cap + drift", () => {
  const expected = (2.0 - (3 - 24)) + CAP_H + DRIFT_H; // 2.0 - (-21) = 23
  assert.ok(Math.abs(maxAgeAt(2.0, "daily") - expected) < 1e-9, `got ${maxAgeAt(2.0, "daily")}, want ${expected}`);
});

test("daily at 11:59 UTC (just before the next slot): 8.98h + cap + drift", () => {
  const expected = (11.98 - 3) + CAP_H + DRIFT_H;
  assert.ok(Math.abs(maxAgeAt(11.98, "daily") - expected) < 1e-9, `got ${maxAgeAt(11.98, "daily")}, want ${expected}`);
});

test("the drift covers the IONOS control plane running one hour ahead of UTC", () => {
  // The live cluster fires the "0 3/6" slots at ~02:00/08:00/14:00/20:00
  // UTC (the control plane is Europe/Berlin, UTC+1). Modeling the slots at
  // their UTC-labeled times makes "since last slot" up to 1h too small right
  // after a fire; the drift must absorb that, plus the 15-min job cap and
  // clock skew. 1.5h does exactly that while a genuinely missed slot still
  // trips the check within ~4.5h for the live tier.
  assert.ok(DRIFT_H >= 1 && DRIFT_H + CAP_H >= 1.75, `DRIFT_H=${DRIFT_H}, CAP_H=${CAP_H}`);
});
