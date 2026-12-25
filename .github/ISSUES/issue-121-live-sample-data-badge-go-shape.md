> **GitHub:** #189 — mirrors this file.

# Issue 121 — Live site shows "sample data" badge to every visitor: the Go API /api/status has no `mode`

* Status: resolved (2026-12-24) — badge derivation is now shape-agnostic (public/js/status-badge.js); tested against the recorded Go fixture
* Owner: Nokius
* Area: `public/js/app.js`, `public/js/status-badge.js` (new), `public/index.html`, `test/status-badge.test.mjs`

## Symptom

Found by the live-vs-dev Playwright comparison (live = Go API + Redis shape,
dev = Node single-container shape): the index page badge on
`hpcm.nokius.net` reads **"sample data"** (with the `badge-sample` class)
permanently, while the local dev server correctly shows "updating…" /
"Data updated …". Production was telling every visitor it displays sample
data while serving the real national registers.

## Root cause

`setStatusBadge()` in app.js switches on `status.mode`:

```js
switch (status.mode) {
  case "cache": …        // Node shape only
  case "stale-cache": …  // Node shape only
  default: … "sample data"  // ← the Go shape lands here
}
```

The Node server emits `mode: "cache" | "stale-cache" | "sample"` at the top
level. The **Go API emits no `mode` key** — its shape is
`{cacheBuiltAt, countries, sources, tiers}` (see `buildStatusResponse`,
api/main.go). So `status.mode` is `undefined`, the switch falls to
`default:`, and the badge reads "sample data" forever.

Issue-032 documents that the two top-level shapes **deliberately differ**
("the Node shape carries a strict superset … the Go shape carries
cacheBuiltAt/countries; neither side of that difference is part of the
shared contract") and that **the front end handles both** — which
`version-footer.js` already does (missing `version` → "dev"). The badge was
the one consumer that assumed the Node shape. The contract test
(`test/status-contract.mjs`) pins the per-source fields and `sources`/
`tiers` but not the badge inputs, so the gap is invisible to CI.

## Why the fix is in the front end, not the Go API

1. The documented contract says shape differences are the front end's
   problem (same as the version footer).
2. There is no Go toolchain in the working environment; a Go change would
   be unverifiable here and the front-end fix is fully testable.
3. Deriving the state from the **shared-contract fields** (per-source
   `fetchedAt` + `tier`, present in both shapes) also future-proofs the
   badge: any new backend shape that honors the per-source contract renders
   correctly.

Deliberately **not** derived from `cacheBuiltAt`: that timestamp is set when
the API pod last *rebuilt its in-memory cache* (main.go `cacheTS =
time.Now()`), i.e. at pod startup / on the refresh event — not when the data
was actually fetched. It would misreport staleness.

## Fix

- **`public/js/status-badge.js`** (new, classic script + UMD tail, loaded
  before app.js): `statusBadge.state(status, now)` → `{state, label,
  sample}`.
  - `status.mode` present (Node shape) → trusted as before; label strings
    unchanged.
  - no `mode` (Go shape) → derived from per-source rows with the **same
    rule as server.js `isFresh()`**: fresh iff every source is within its
    tier window (6 h live / 24 h daily, from `tiers` in the status body)
    and none has failed (missing `fetchedAt` or `error` ⇒ stale).
    Labels: fresh → `Data updated <date>`; stale → `sources cached
    <date time>`. No sources at all → "sample data".
- **`app.js`**: `setStatusBadge` calls `window.statusBadge.state(status)`
  and toggles `badge-sample` from the result; the dead `fmtDate` helper
  (only the old badge used it) is removed.
- **`index.html`**: `<script src="js/status-badge.js">` before `app.js`
  (classic scripts — no import/export, so the test loads it for its side
  effect and reads `statusBadge` off the global object).
- **`test/status-badge.test.mjs`** (9 tests): the **actual recorded Go
  fixture** (`test/fixtures/status-go.json`) must not classify as "sample"
  (the regression itself: two errored rows → stale, not sample); fresh /
  stale / failed-source / empty cases; Node-shape label regression guard
  (cache → "Data updated …", stale-cache → "sources cached …", sample →
  "sample data"); null → "loading…".

## Close conditions

* `test/status-badge.test.mjs` green; full suite green (66/66). ✅
* Live verification after the next image ships: the badge on
  hpcm.nokius.net no longer says "sample data" (with the fixture state it
  will read "sources cached …" — the two errored secondary rows make it
  stale; when those credentials land it reads "Data updated …").
* PR merged.

## Sibling

The comparison also found issue-122 (live UK fleet dark — malformed
`GB_ECO_MOVEMENT_TOKENS` in the cluster secret). Both come from the same
live-vs-dev pass.
