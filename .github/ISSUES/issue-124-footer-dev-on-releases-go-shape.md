# Issue 124 — Footer advertises "dev" on tagged release images (Go-API shape has no version)

> **GitHub:** #192 — mirrors this file.

* Status: resolved (fix on dev, ships with the next image deploy)
* Owner: Nokius
* Area: front-end footer / image build

## Symptom

Found by the live-vs-dev UI comparison. The footer shows
`© 2026 | dev` on `hpcm.nokius.net` while the local (Node-served) instance
shows `© 2026 | 0.7.3 (bcd91b4)`. A production site built from a release tag
advertises itself as a development build.

## Root cause

Same class as issue 121 (shape mismatch), different symptom. The footer reads
`/api/status` for `version`/`commit`/`buildDate`:

- the **Node** server (local, compose) returns all three → `0.7.3 (bcd91b4)`.
- the **Go API** (k8s) returns none of them (top level is only
  `cacheBuiltAt`, `countries`, `sources`, `tiers`) → the code's fallback
  writes the literal string `"dev"`.

The version information simply does not exist in the Go shape, and there was
no other source to read from.

## Fix

1. `public/js/version-footer.js` now takes two inputs and applies a clear
   precedence: `version/commit/buildDate` from `/api/status` win (Node shape,
   behaviour unchanged), then the **baked** `/version.json`, then `dev`. The
   logic is a pure `display()` core (UMD tail, classic script — same pattern
   as `status-badge.js`) with tests in `test/version-footer.test.mjs`,
   including the recorded Go shape.
2. The build bakes the version into the **front-end** image: the CI workflow
   computes `{version, commit, buildDate}` (tag name on tag events, short sha
   otherwise), validates it as parseable JSON, and passes it as the
   `BAKED_VERSION_JSON` build arg; `frontend/Dockerfile` writes it to
   `/version.json`. No Go toolchain needed, and it works for both API shapes.
3. `index.html` loads `version-footer.js` (it had its own inline copy in
   `app.js`, which is removed — one implementation, four static pages plus
   the map page).
4. The Node server serves `/version.json` too (generated from the same
   `versionInfo` it reports in `/api/status`), so the endpoint exists with
   real data in both environments — the k8s image bakes the file, the Node
   server generates it. No committed placeholder, no `.dockerignore` trickery.

## Verification

* Unit: `test/version-footer.test.mjs` (6 tests) — Go shape + baked file must
  render `0.7.3 (fb2e369)`, never `dev`; Node-shape output is unchanged.
* Live-vs-dev re-run after the fix: local footer `0.7.3 (5b62ffd)` on both
  pages, **zero console 404s on both sides**; the only remaining footer
  difference is live still showing `dev` because the deployed image predates
  this fix (clears on the next deploy).
* After the next image deploy: the live footer shows the tag, not `dev`.

## Close conditions

* `npm test` green including the new suite.
* Next tagged image deploy: `https://hpcm.nokius.net/` footer shows
  `X.Y.Z (shortsha)` instead of `dev`.

## Sibling

Issue 121 (the "sample data" badge) is the same live-vs-dev shape mismatch,
different consumer. Both are fixed front-end-side against the shared contract
fields.
