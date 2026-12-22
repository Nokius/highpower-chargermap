// /api/status contract test (issue-032, S5)
//
// The app is deployed in two shapes that share one front end:
//   1. single container — the Node server (app/server.js)
//   2. multi container — the Go API (api/main.go) in front of Redis
// The front end (public/js/sources-freshness.js, version-footer.js, and the
// map-app status badge in app.js) must read the same fields off /api/status
// in both shapes. This test pins the *shared* subset so a change to either
// shape that breaks the front end is caught here, not in production.
//
// The live Node shape is checked against a real server; the Go shape is
// checked against a recorded fixture of what api/main.go emits (the Go side
// needs a Go toolchain + a Redis to run for real, which the image-build CI
// does not have — see the Go test in api/status_test.go).
//
// Run: node --test test/status-contract.mjs
//
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));

// The fields the front end reads off /api/status. Both deployment shapes must
// carry these. (The Node shape carries a strict superset — version/commit/
// mode/count/stats/providers — and the Go shape carries cacheBuiltAt/countries;
// neither side of that difference is part of the shared contract.)
const CONTRACT = {
  topLevel: ["sources", "tiers"],
  tiersKeys: ["live", "daily"],
  // Structural: must be present AND non-null. `tier` must also be one of the
  // tiers keys so the freshness page's tiers[s.tier] lookup can't miss.
  perSourceRequired: ["country", "tier"],
  // Present (key must exist) but a legitimate "no data yet" value may be null
  // (the front end guards `s.fetchedAt &&` / `fmtAbs(iso) => iso ? … : "–"`).
  // When non-null, fetchedAt/publishedAt must be an ISO string new Date() parses.
  perSourcePresent: ["country", "tier", "fetchedAt", "publishedAt", "error"],
};

function isParseableIso(v) {
  if (v === null || v === undefined || v === "") return false;
  const d = new Date(v);
  return !(Number.isNaN(d.getTime()));
}

function checkStatus(status, label) {
  assert.ok(status && typeof status === "object", `${label}: body must be an object`);
  for (const key of CONTRACT.topLevel) {
    assert.ok(key in status, `${label}: missing top-level "${key}"`);
    assert.equal(typeof status[key], "object", `${label}: "${key}" must be an object`);
    assert.ok(status[key] !== null, `${label}: "${key}" must not be null`);
  }
  for (const t of CONTRACT.tiersKeys) {
    assert.ok(t in status.tiers, `${label}: tiers missing "${t}"`);
    assert.equal(typeof status.tiers[t].label, "string", `${label}: tiers.${t}.label must be a string`);
    assert.equal(typeof status.tiers[t].intervalMs, "number", `${label}: tiers.${t}.intervalMs must be a number`);
  }
  const srcKeys = Object.keys(status.sources);
  assert.ok(srcKeys.length > 0, `${label}: sources must not be empty`);
  for (const key of srcKeys) {
    const s = status.sources[key];
    assert.equal(typeof s, "object", `${label}: sources.${key} must be an object`);
    assert.ok(s !== null, `${label}: sources.${key} must not be null`);
    // Every field the front end reads must exist.
    for (const f of CONTRACT.perSourcePresent) {
      assert.ok(f in s, `${label}: sources.${key} missing "${f}"`);
    }
    // Structural fields must be present and non-null.
    for (const f of CONTRACT.perSourceRequired) {
      assert.notEqual(s[f], null, `${label}: sources.${key}.${f} must not be null`);
      assert.notEqual(s[f], undefined, `${label}: sources.${key}.${f} must not be undefined`);
    }
    // tier must map into tiers (the freshness page keys off tiers[s.tier]).
    assert.ok(
      s.tier in status.tiers,
      `${label}: sources.${key}.tier "${s.tier}" is not a known tier (${CONTRACT.tiersKeys.join(", ")})`
    );
    // Timestamps must be an ISO string parseable by new Date() when non-null.
    for (const f of ["fetchedAt", "publishedAt"]) {
      if (s[f] !== null && s[f] !== undefined && s[f] !== "") {
        assert.equal(typeof s[f], "string", `${label}: sources.${key}.${f} must be a string when present`);
        assert.ok(isParseableIso(s[f]), `${label}: sources.${key}.${f} "${s[f]}" is not a parseable timestamp`);
      }
    }
  }
}

// --- Live Node shape -------------------------------------------------------
test("node /api/status satisfies the shared contract", async () => {
  const port = 8671;
  const proc = spawn("node", ["app/server.js"], { cwd: root, env: { ...process.env, PORT: String(port) } });
  let started = false;
  try {
    await waitUntil(async () => {
      const r = await fetch(`http://127.0.0.1:${port}/api/status`).catch(() => null);
      if (!r) return false;
      const j = await r.json().catch(() => null);
      started = true;
      return j && j.sources && Object.keys(j.sources).length > 0;
    }, 30000, 500);
    assert.ok(started, "node server did not serve /api/status within timeout");
    const status = await (await fetch(`http://127.0.0.1:${port}/api/status`)).json();
    checkStatus(status, "node");
  } finally {
    proc.kill("SIGTERM");
  }
}, { timeout: 45000 });

// --- Documented Go shape (fixture) ----------------------------------------
test("documented Go /api/status shape satisfies the shared contract", async () => {
  const status = JSON.parse(await readFile(new URL("./fixtures/status-go.json", import.meta.url), "utf8"));
  checkStatus(status, "go");
});

async function waitUntil(fn, timeoutMs, intervalMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(`timeout after ${timeoutMs}ms`);
}
