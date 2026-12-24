# Issue 116 — NOBIL dump "completeness" check was inverted: NO synced zero markers everywhere

> **GitHub:** #184 — mirrors this file (imported 2026-12-24).

**Status:** FIXED in dev (fix + hermetic test); takes effect with the next
image build (the v0.7.3 image still carries the bug — until the next tag
the cluster logs "full dump and all date chunks failed" on every NO run,
gracefully: the rest of the map is unaffected)
**Priority:** high (entire country empty)

## Root cause

`app/providers/no-nobil.js` decided whether a datadump body was complete with:

```js
const looksComplete = trimmed.endsWith("}") && trimmed.lastIndexOf("]") > trimmed.lastIndexOf("}");
```

A real dump is `{"chargerstations":[…]}` — it ends in `]}`, i.e. the final
`]` sits **before** the final `}`. The comparison is the **reverse** of that,
so it is false for **every valid body**: the complete ~39 MB dump was
rejected as "truncated", and the date-chunk fallback (same body shape, same
check) rejected every chunk too. `byId` stayed empty → the provider threw
"full dump and all date chunks failed" — the exact log the first live
deployment showed, with HTTP 200 on every request (auth was fine).

Introduced in `5ab20b0` (v0.7.3) — so NO has never produced data in any
deployment, compose included. The "egress truncated a 39 MB" comment
described an old local box and masked the real cause.

## Fix

- Extracted `parseDump(text)` (exported): `endsWith("}")` + JSON.parse +
  `Array.isArray(chargerstations)` + `lastIndexOf("]") < lastIndexOf("}")`.
  Truncated / empty / wrong-shape bodies return `null` as before.
- New hermetic test `test/nobil-parse-dump.test.mjs` (8 cases) pins the
  exact bytes: valid dumps accepted, truncations at `]` and mid-object
  rejected, empty and arrayless bodies rejected. In the test suite
  (`npm test`).

## Note for the next release

No image-level change needed in the chart — the same `vX.Y.Z`-tagged flow
builds the app image from the fixed source. Until that tag is cut, operators
on v0.7.3 will see the NO job fail each round with the same message; nothing
else breaks (stale-cache rule).
