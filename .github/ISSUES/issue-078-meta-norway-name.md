# Issue 078 — `#meta` line shows "NO" instead of "Norway"

> **GitHub:** #137 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

When Norway is focused (badge click), the `span#meta` line in the panel
header reads:

> ⚡ 603 of 11 840 stations · **NO**

Expected: **`· Norway`** — same human-readable convention as every other
country (Germany, Sweden, …) and as the back chip.

## Root cause

`COUNTRY_NAMES` in `public/js/app.js` (line 53) predates the Norway rollout
(issue-074) and has **no `NO` entry**. `countryName()` does
`COUNTRY_NAMES[cc] || cc`, so the missing key falls back to the ISO code.

The map badge *bubble* was already fine because it shows the flag glyph;
only the meta line / detail tooltip surface the name text. (The
data-freshness page carries its own copy of the country map in
`sources-freshness.js`, which **does** include NO — which is exactly why the
bug is easy to miss: only the map's meta line is affected.)

## Fix

- `public/js/app.js` — add `NO: "Norway"` to `COUNTRY_NAMES` and update the
  stale "All 14 dataset countries" comment (the live dataset is 18:
  15 EU + UK + NO + TR).
- While there: the `<meta name="description">` and `og:description` say
  "across 17 European countries" — the live dataset is **18** (the same
  stale number the tagline already corrected to "15 EU + UK + Norway +
  Türkiye"). Corrected to 18 so the header text doesn't contradict the
  tagline.

## Verified

- Focusing Norway: `#meta` reads **"… · Norway"** (was "… · NO"); badge
  tooltip ("Norway (469 stations)") and the back chip were already correct —
  they share the same `countryName()` path, now fed by the new entry.
  Other countries unaffected. No page errors.
