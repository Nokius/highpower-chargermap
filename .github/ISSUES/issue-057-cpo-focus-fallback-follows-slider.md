# Issue 057 — CPO focus: the band fallback ignores the slider after it moves

> **GitHub:** #116 — mirrors this file (imported 2026-12-24).

**Area:** Map view engine / power band
**Status:** FIXED
**Reported by:** user (2026-07-13)

## Problem

When a CPO is selected in the list and the CPO has no charger in the
selected band, the band correctly steps down to the CPO's next lower
band so the map is not empty (issue-048). **Bug:** once that CPO focus
is up, moving the slider to any other position (including the scale end)
still shows the CPO's chargers even though they are out of band — the
fallback kept re-firing from the new slider position. Dragging the slider
to 1200 kW on a 396 kW CPO showed its chargers instead of an empty map.

Example (VARO, 2 chargers at 396 kW, focus created at the default 400):

| Slider | Before | After |
|--------|--------|-------|
| 400 (entry) | 2 (fallback) | 2 (fallback) |
| 450 | 2 (wrong) | **0** |
| 1200 (end) | 2 (wrong) | **0** |

## Root cause

`passFor()` applied `cpoEffectiveBand.forCpo()` for **every** slider
position while a CPO focus was active. The fallback ("no charger in the
selected band → use the highest lower band the CPO has") was written to
fix the one position that produces an empty map (where the focus was
created); it then incorrectly also widened every *other* band the user
moved the slider to.

## Fix

The fallback is now armed only at the band the focus was **created** at.
`focusCpos` records `viewEngine.fallbackEntryBand` = current slider index
when a CPO focus is freshly created (not on compositions: adding/removing
CPOs while a focus is up, or the strongest-exit restore — the armed band
belongs to the focus, not to later edits). `passFor()` consults the
per-CPO histogram only while the slider sits at that band; at any other
band the filter is strict (`c.max_kw >= band`), so out-of-band chargers
disappear and the map can go empty. The view is a pure function of
(selection, slider position): moving the slider back to the entry band
re-engages the fallback — no latching.

## What this keeps

- issue-048: a CPO with nothing in the band it was selected at never
  shows an empty map *at that band* (fallback to its highest lower band).
- issue-052: one selection = one number at every zoom, **at the entry
  band**; moving the slider changes the number consistently at all zooms.
- issue-053: the Top 20 view stays a strict band across its operators
  (the fallback was already excluded there).
- Compositions and the strongest-mode restore don't move the armed band
  (verified: IONITY+VARO armed at 400 → 86 at 400, 0 at 1200).

## Verified

- New suite 057 (VARO spotlighted at 400: 2 at 400 / 0 at 450,600,800,1200
  / 2 again when moved back; IONITY 84 at 400, 0 at 1200; composition
  doesn't re-arm) — all pass.
- 048/052 suites updated to the new contract (fallback only at the entry
  band) — all pass.
- Full Playwright regression 041–055 + 057, zero console errors.
