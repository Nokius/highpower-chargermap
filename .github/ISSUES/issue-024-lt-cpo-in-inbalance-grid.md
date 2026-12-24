# Issue 024 — LT CPO displayed as "In": correct name is In Balance grid (+ logo)

> **GitHub:** #83 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Fix:** `public/js/cpo-logos.js`, `tools/research/cpo-rest.json`, `tools/reference-manifest.js`, new logo `public/logos/inbalance-grid.png`

## Problem

In the LT source (`lt-vialietuva.js`, DATEX II from ev.vialietuva.lt) the
station provider is **"In Balance grid, UAB"** — Lithuania's main grid
operator. The CPO normaliser keeps only the **first word** of the operator
name, so all 7 stations got the key `in` and the UI displayed the CPO as
**"In"** (and with no logo, a letter badge).

## Fix

- **Display name corrected** — the manifest entry for the `in` key now
  carries `display: "In Balance grid"` (the operator's official brand
  spelling, confirmed against the site's own logo: `alt="In Balance grid"`).
  The key stays `in` — the filter still matches on the raw data key, and the
  normaliser behaviour (first word) is shared with every other feed, so only
  the display layer was wrong.
- **Logo added** — `public/logos/inbalance-grid.png` (32×32 PNG, repo
  standard), the official orange "i"-in-a-circle mark from the site's own
  32×32 favicon link
  (`/wp-content/uploads/2022/01/cropped-inbalance-symbol-orange-1-32x32.png`),
  domain `inbalancegrid.com`.
- **Source-of-truth files** updated to match: the `in` research entry
  (cpo-rest.json) now pins display/domain/file at high confidence, and
  `reference-manifest.js` gained an "in balance grid" entry so the generator
  round-trips it.

## Verified

- Manifest lookup for key `in` → display "In Balance grid", logo
  `logos/inbalance-grid.png`; the 7 LT stations render the orange icon
  instead of a letter badge (Playwright, 1 logo / 0 badges on the row).
- All changed files pass syntax/JSON validation.
