# Issue 044 — "← CPO · all operators" chip is hidden with no way back while the "strongest" view is up

> **GitHub:** #103 — mirrors this file (imported 2026-12-24).

**Status:** DONE — see "Shipped"
**Severity:** medium (orphaned-feeling UI — the focus chip disappears and there is no visible way to get back)
**Found:** user re-report (2026): "the ← CPO all operators button is missing when
clicking N chargers and then strongest; also when a CPO is selected and the
slider gets moved the button is gone."

## Context / why this is a re-report of 043

Issue 043 fixed two real bugs (chip vanishing permanently after "strongest",
and a slider move dropping a CPO focus). Both are **verified fixed on `dev`**
(0.7.3, PR #59):

- N chargers → strongest → slider: chip hidden during strongest, **back** after
  the slider move. ✓
- select a CPO → move slider: chip **stays**. ✓ (all four exit paths —
  slider, box, search, another-strongest — restore the chip; see 043 suite)

Two things make the user still see "the button is gone":

1. **Deployment.** The 043 fix is only on `dev` (0.7.3). `main` is still v0.7.2
   (`dc2dda9`) and predates the fix, so a deployed instance shows the original
   broken behavior outright.

2. **A real flaw in the 043 fix (this issue).** The 043 design hides the chip
   for the *duration* of the strongest view ("strongest owns the map") and only
   restores it if the user *happens to* move the slider or edit a checkbox.
   Nothing on screen tells the user to do that, so while the strongest view is
   up the chip is invisible and the user has no visible way back — which reads
   as the reported bug even on the fixed build.

## Spec (supersedes 043's "hide the chip for the duration")

- **Do not hide the chip while a CPO focus is captured into strongest mode.**
  `showStrongest` must leave `#hm-back` visible (its label already names the
  captured CPO, "← IONITY · all operators"), so the focus is always one click
  away.
- **Clicking the chip during the strongest view exits strongest** and restores
  the captured CPO focus (selection, mirrored list, snapshot, chip, and a fly
  back to the pre-strongest view) — i.e. the same restore `clearStrongestFocus`
  performs on a slider/box/search exit, now also reachable directly from the
  chip. The chip becomes the explicit "back" control for the strongest view.
- Strongest entered with **no** prior CPO focus is unchanged (chip hidden; the
  existing "reset the list to all on the way out" still applies).
- Everything else from 043/041/042/039 is unchanged.

## Verification

Re-run the issue-043 suite (6 scenarios) plus:
- N chargers → strongest: chip **visible** ("← IONITY · all operators") during
  the strongest view (not hidden).
- Click the chip during strongest → focus restored (chip, list IONITY-only,
  discs), strongest view gone.
- issue-041 (9 steps) and issue-042 (14 steps) still pass; zero console errors.

## Shipped

`public/js/app.js`:
- `showStrongest` no longer hides the back chip when a CPO focus is captured
  into strongest mode — the chip stays visible ("← IONITY · all operators"),
  so the focus is always one click away. Strongest entered with no captured
  focus still hides the chip (unchanged).
- The chip click now exits strongest when `strongestFocus` is active: it
  removes the gold rings and calls `clearStrongestFocus()`, which restores the
  captured focus (selection, mirrored list, snapshot, chip label) and flies
  back to the pre-strongest view — the same restore a slider/box/search exit
  performs, now reachable directly from the chip. `sync()` already
  early-returns while `strongestFocus` is set, so the zoom-ladder fly cannot
  clobber the chip label mid-flight.

Verified (Playwright, 1280px, zero console errors):
- N chargers → strongest: chip VISIBLE naming the CPO during the strongest
  view; clicking it restores the CPO focus (list back to that CPO, focus meta
  back, rings gone).
- Slider/box/search/another-strongest exits still restore the focus (043).
- Slider move during a plain CPO focus still keeps the chip (043).
- issue-041 (9 steps), issue-042 (14 steps), issue-043 (8 steps) suites all
  pass — 043's "chip hidden during strongest" assertions updated to the 044
  spec ("chip visible, naming the captured CPO").
