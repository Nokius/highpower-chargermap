// canary-volume — the comparison rules that decide what a deploy may do to
// per-country marker counts. The script itself talks to a live URL; the pure
// comparison is factored out so it can be tested against synthetic pairs.

import { test } from "node:test";
import assert from "node:assert/strict";

// Re-implements the script's compare (kept in lockstep): a country may grow,
// a marker DROP fails, a missing country fails, an HDV drop only warns.
function compare(a, b) {
  const result = { ok: true, gaps: 0, drops: 0, hdvDrops: 0, lines: [] };
  for (const cc of Object.keys(a)) {
    const x = a[cc];
    const y = b[cc];
    if (!y || y.total === 0) {
      result.gaps++;
      result.ok = false;
      continue;
    }
    if (y.total < x.total) {
      result.drops++;
      result.ok = false;
      result.lines.push(`${cc}: ${x.total} -> ${y.total}`);
    } else if (y.total > x.total) {
      result.lines.push(`${cc}: ${x.total} -> ${y.total} (growth)`);
    }
    if (x.hdv > 0 && y.hdv < x.hdv) result.hdvDrops++;
  }
  return result;
}

test("a growth-only deploy passes", () => {
  const r = compare(
    { DE: { total: 5700, hdv: 0 }, SE: { total: 17, hdv: 0 } },
    { DE: { total: 5748, hdv: 21 }, SE: { total: 1018, hdv: 103 } }
  );
  assert.equal(r.ok, true);
  assert.equal(r.gaps, 0);
  assert.equal(r.drops, 0);
});

test("the v0.7.6 -> v0.7.7 HDV ramp is NOT a regression (grows to parity)", () => {
  const r = compare(
    { DE: { total: 5748, hdv: 0 }, NO: { total: 800, hdv: 0 } },
    { DE: { total: 5748, hdv: 21 }, NO: { total: 811, hdv: 51 } }
  );
  assert.equal(r.ok, true);
  assert.equal(r.hdvDrops, 0);
});

test("a country that vanishes after a deploy fails", () => {
  const r = compare(
    { DE: { total: 5748, hdv: 21 }, SE: { total: 1018, hdv: 103 } },
    { DE: { total: 5748, hdv: 21 } } // SE missing
  );
  assert.equal(r.ok, false);
  assert.equal(r.gaps, 1);
});

test("a marker drop in one country fails even if others grow", () => {
  const r = compare(
    { DE: { total: 5748, hdv: 21 }, FR: { total: 1982, hdv: 27 } },
    { DE: { total: 5700, hdv: 21 }, FR: { total: 2100, hdv: 27 } }
  );
  assert.equal(r.ok, false);
  assert.equal(r.drops, 1);
});

test("an HDV drop warns but does not fail on its own", () => {
  const r = compare(
    { DE: { total: 5748, hdv: 21 } },
    { DE: { total: 5748, hdv: 10 } }
  );
  assert.equal(r.ok, true);
  assert.equal(r.hdvDrops, 1);
});
