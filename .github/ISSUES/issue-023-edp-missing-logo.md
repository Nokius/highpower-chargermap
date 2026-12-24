# Issue 023 — EDP (Portugal): add the missing logo from the edp.pt favicon

> **GitHub:** #82 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Fix:** new `public/logos/edp.png`; `tools/research/cpo-top60.json` (pinned `file`); `tools/reference-manifest.js`; `public/js/cpo-logos.js`

## Problem

EDP — Portugal's national grid operator and the largest CPO in the PT source
(26 high-power stations via `pt-mobie.js`) — had **no logo**: the manifest
entry was `{ display: "EDP", file: "", domain: "edp.pt" }`, so the UI showed a
letter badge. The CPO is present in the data, its brand/domain are known
(high confidence in the research JSONs) — only the icon was missing.

## Fix

- **`public/logos/edp.png`** (32×32 PNG, the repo's logo standard) — taken
  from the **edp.pt favicon**. edp.pt serves no PNG icon (only
  `/favicon.ico`, a multi-size 16/32/48 ICO with raw 32-bit DIB frames, no
  ImageMagick ICO delegate available), so the 32×32 frame was decoded
  directly (bottom-up BGRA + 1-bit AND mask) and re-encoded as a PNG with
  true alpha — the green/blue EDP spiral with transparent background.
- **`tools/research/cpo-top60.json`** — the `edp` entry now pins
  `"file": "logos/edp.png"` (the "explicit curation" slot), so a future
  generator run keeps the icon instead of re-downloading.
- **`tools/reference-manifest.js`** — `edp` entry added (`logos/edp.png`,
  `edp.pt`) so the generator's seed round-trips it.
- **`public/js/cpo-logos.js`** — the shipped manifest entry updated to
  `file: "logos/edp.png"`. (Hand edit mirroring the source of truth, per the
  issue-022 constraint: a full generator re-run is not safe yet. `edp` is a
  single word — slug == raw key — so no dual-key entry is needed, unlike the
  dotted-key E.ON case from issue-021.)

## Verified

- Logo served 200 from the running app; PNG signature valid, 32×32 RGBA.
- UI lookup `manifest["edp"]` resolves the file (single-word key, no dot).
- 26 PT chargers now carry the EDP spiral instead of a letter badge.
