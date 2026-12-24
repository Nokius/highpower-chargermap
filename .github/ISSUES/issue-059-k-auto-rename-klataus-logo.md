# Issue 059 — FI CPO "k" (K-Auto): rename to K-Lataus, add a real logo

> **GitHub:** #118 — mirrors this file (imported 2026-12-24).

**Area:** CPO branding
**Status:** FIXED
**Reported by:** user (2026-07-13)

## Problem

The Finnish CPO keyed `k` (28 chargers in the AFIR/IRVE feed) displayed
as "K-Auto" with a blurry red-circle favicon as its logo. The user asked
for the operator's charging brand name **K-Lataus** ("lataus" =
"charging" in Finnish) and a proper icon.

## Fix

- **Display name:** `K-Auto` → **`K-Lataus`** in `cpo-logos.js` and the
  research JSON (`cpo-top60.json`). The data key `k` is untouched — the
  first-word normaliser is the dedup mechanism (issue-025), only the
  displayed brand changes.
- **Logo:** the old asset was a blurry red disc. Replaced with the
  operator's own `favicon-32x32.png` from `k-auto.fi` — the crisp orange
  "K" brand mark (rendered clean at 32×32; the square mask/apple-touch
  variants were rejected: one was a black stencil, the other a bordered
  square). File name `logos/k-auto-oy.png` kept; source of truth now
  matches the manifest.
- **Domain:** `kauto.fi` → `k-auto.fi` (the live site; `kauto.fi` is
  stale). Updated in the manifest, the research JSON, and the generator's
  reference seed so a `gen-cpo-manifest.mjs` rebuild stays consistent.

## Verified

- `k-auto.fi` resolves (200) and serves the favicon.
- The row now reads "K-Lataus" with the orange K mark; the disc on the
  map uses the same asset.
