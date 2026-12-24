# Issue 100 — Mobile panel reads as non-interactive (first CPO rows below the fold)

> **GitHub:** #162 — mirrors this file (imported 2026-12-24).

Status: FIXED (CSS, this branch)

## Symptom

On a 390×664 phone (iPhone 13, the reference size for the ≤700px map-first
layout), the filter panel below the map showed the power slider + the CPO card
header + search + the "All / Top 20" chips — and then stopped. The first
actual operator row (Tesla) started **22px below the bottom of the screen**,
inside the list's own scroll box. There was no visual cue that the list
scrolls, so the panel looked like a dead, truncated box. This is the "not
really interactive" feeling.

Verified with Playwright (real touch, iPhone 13 emulation) before the fix:
`label[data-cpo]` rows at y=686.. on a 664px viewport → **0 of 581 rows
within the viewport**.

## Root cause

The ≤700px layout gives the map `55vh` (≈365px), leaving the panel ≈250px.
That panel is consumed by fixed chrome before any operator row:
power card (80px) + CPO heading (13) + search box (54) + the "All/Top 20"
row (51) + section label (23) ≈ 220px. Two things made it worse:

1. The 44px mobile touch-target rule was written as
   `#panel .cpo-card .filter-list label { min-height: 44px }`. The
   "All"/"Top 20" chips are also `label`s inside the list, so they were each
   inflated to 44px tall (~30px of dead space) instead of staying compact.
2. The panel carried the desktop `padding: 14px` + `gap: 18px` (~32px of
   dead space) even on phones.

## Fix (all inside the `@media (max-width: 700px)` block — desktop untouched)

- Scoped the 44px row rule to `label[data-cpo]` (operator rows only), so the
  "All"/"Top 20" chips stay compact (~25px) while the rows keep their
  finger-friendly height.
- Tightened the mobile panel padding/gap 14/18 → 8/6px.
- Compacted the card chrome on phones: card padding, masters-chip padding,
  section-label padding, heading margin.
- Shrunk the power card's mobile footprint (80px → ~64px: tighter card
  padding, 12px heading, 20px track, tighter labels) — the M2-2 look is
  preserved (bands, thumb, labels all present), only the surrounding air
  gets smaller.
- Added a soft fade at the operator list's bottom edge (`.filter-list::after`)
  as a "more below, swipe to scroll" affordance.

## Result (Playwright, iPhone 13, after)

- First operator row (Tesla) top at **y=621** of 664 → clearly in view.
- Tap operator name → CPO detail card opens; X closes it.
- "Filters" toggle collapses/expands the panel (map grows 365→616px).
- Power slider responds to a touch drag (value 2→6).
- **Desktop unchanged:** panel still 300px at x=0, map fills the rest
  (1140px at 1440 wide), power track still 24px.

## Not changed (out of scope)

- Map height stays 55vh on phones (the map-first decision).
- The desktop layout, the M2-2 power-card design, and the 44px operator-row
  touch target are all preserved.
- Country-badges-at-map-edge (some are partially off-screen at the default
  zoom) is a separate, lower-priority item — see note below.

### Note: map-edge country badges

At the default EU zoom, several country badges (FR, BE, GB, IE, PT, ES, TR)
sit partly outside the map's right/left edge and can't be tapped without
panning. Only ~3 are fully tappable. This is inherent to the badge placement
at that zoom, not the panel fix; a follow-up could (a) clamp badge positions
to the map's visible bounds or (b) rely on the panel's per-country list as
the tap path. Tracked here so it isn't forgotten, but it does not block the
"panel feels dead" fix.
