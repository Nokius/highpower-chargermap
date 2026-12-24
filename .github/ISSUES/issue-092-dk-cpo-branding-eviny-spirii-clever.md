# Issue 092 — Denmark CPO branding: Eviny.dk link, Spirii + Clever missing

> **GitHub:** #154 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23)

The first Danish NAP pull surfaced three branding gaps in the CPO manifest
(`public/js/cpo-logos.js`):

1. **Eviny (DK)** — one company across DE/NO/DK (issue-075 pattern), but the
   per-country `domains` map only has DE (`eviny.de`) and NO
   (`hurtiglading.eviny.no`). Denmark's site is **`eviny.dk`** — the DK
   stations must link there.
2. **Spirii** — 27 chargers ≥300 kW in DK, no manifest entry (generic disc,
   no name/logo/website). Website: **`spirii.com`** — take its favicon as the
   32×32 logo.
3. **Clever** — 215 chargers ≥300 kW in DK (the largest DK fleet), no
   manifest entry. Add website + favicon as the 32×32 logo.

## Fix

- `cpo-logos.js`: add `DK: "eviny.dk"` to the `eviny` entry's `domains`;
  add `spirii` and `clever` entries (display name, logo file, domain).
- `public/logos/spirii.png`, `public/logos/clever.png` — 32×32 favicons,
  normalised like the rest of `public/logos/`.
- Mirror the entries in `tools/research/cpo-rest.json` (the committed
  research the generator reads, so a future regen doesn't drop them —
  issue-022 convention: hand-mirror, don't re-run the generator).
- The first-word normaliser already keys "Spirii"→`spirii` and
  "Clever"→`clever`, so the existing `shell`/`eviny`/`fastned` rows keep
  working and the new rows light up without provider changes.
