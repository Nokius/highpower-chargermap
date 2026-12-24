# Issue 093 — DK Q8 had no logo; the register spells one station "Q8H"

> **GitHub:** #155 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23)
**Source:** user report (the Q8 rows in the CPO filter were letter discs)

## Problem

The Danish NAP spells Denmark's Q8 stations as "Q8 Danmark A/S" — 6 of them
normalise to the key `q8`, but one truck station (Horsens Kai) comes in as
**"Q8H"** → key `q8h`. Neither key had a manifest entry, so both rows rendered
as generic discs.

## Fix

1. **Logo**: `public/logos/q8.png` — q8.dk's favicon (`/favicon-dk.ico`, a
   32×32 Q8 wordmark), converted to PNG.
2. **Manifest**: both keys get entries in `cpo-logos.js` → display "Q8",
   website `q8.dk` (the dual-key convention: the manifest carries every key a
   cache can contain).
3. **Alias**: `q8h → q8` in `CPO_ALIASES` (app/merge.js + the cpo-aliases
   test copy). One company, one row from the next sync on — same mechanism as
   bilkraft→eviny (issue-075). The `q8h` manifest entry stays as a fallback
   for stale pre-alias caches.
4. **Research mirror**: both keys added to `tools/research/cpo-rest.json`
   (issue-022 convention).

Verified in Chromium: the Q8 row(s) render with the Q8 wordmark; the detail
card links q8.dk.
