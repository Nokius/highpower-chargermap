#!/usr/bin/env node
// no-nobil parseDump test (issue-116).
//
// NOBIL's datadump is { "chargerstations": [ … ] }. A complete body ends in
// "]}" — the array closes, then the wrapper object closes — so the final "]"
// precedes the final "}". The original inline check tested the reverse, so
// every valid body was rejected as "truncated" and NO synced zero markers on
// every deployment. parseDump is the single place that decides "is this body
// complete?", so pin it here: valid bodies are accepted, truncated/empty or
// wrong-shape bodies are rejected.

import test from "node:test";
import assert from "node:assert/strict";
import { parseDump } from "../app/providers/no-nobil.js";

const valid = (n = 3) =>
  JSON.stringify({
    chargerstations: Array.from({ length: n }, (_, i) => ({
      csmd: { id: 100 + i },
      name: "Station " + i,
    })),
  });

test("accepts a well-formed dump (the case that was broken)", () => {
  const body = parseDump(valid());
  assert.ok(body, "a complete dump must be accepted");
  assert.equal(body.chargerstations.length, 3);
});

test("accepts a dump surrounded by whitespace", () => {
  assert.ok(parseDump("  \n" + valid(1) + "\n  "));
});

test("accepts an empty-but-valid dump (no stations since date)", () => {
  const body = parseDump(JSON.stringify({ chargerstations: [] }));
  assert.ok(body);
  assert.deepEqual(body.chargerstations, []);
});

test("rejects a body truncated mid-array", () => {
  const good = valid(5);
  assert.equal(parseDump(good.slice(0, good.length - 4)), null);
});

test("rejects a body truncated mid-object", () => {
  const good = valid(5);
  // cut everything after the first station's id
  const idx = good.indexOf('"Station"');
  assert.equal(parseDump(good.slice(0, idx + 8)), null);
});

test("rejects empty / whitespace-only bodies", () => {
  assert.equal(parseDump(""), null);
  assert.equal(parseDump("   \n\t  "), null);
});

test("rejects a body with no chargerstations array", () => {
  assert.equal(parseDump(JSON.stringify({ foo: 1 })), null);
  assert.equal(parseDump(JSON.stringify({ chargerstations: "nope" })), null);
});

test("rejects unparseable JSON", () => {
  assert.equal(parseDump("{ not json ]}"), null);
});
