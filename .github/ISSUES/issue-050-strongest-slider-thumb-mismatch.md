# Issue 050 — In "strongest" mode the slider thumb and the kW readout disagree

> **GitHub:** #109 — mirrors this file (imported 2026-12-24).

**Status:** FIXED
**Severity:** medium (the power card shows two different numbers at once)
**Found:** user report (2026): "there is an issue with the slider not
updating to the correct position when the kW is changing."

## Problem

Entering "strongest" (e.g. IONITY @ 600 kW) changes the *effective* threshold
to the operator's max kW: `applyFilters` points `#kw-value` and the slider's
`aria-valuetext` at 600. But the slider element itself — a **banded** control
with one stop per real threshold (300/350/400/450/500/600/700/800/1000/1200)
— is left at its old stop (400, index 2). Result while the strongest view is
up: the number reads **600**, the thumb sits at the **400** position, the
aria says 600 kW, and the active bars mark the 400 position. Three widgets,
two values.

## Spec

- Entering "strongest" moves the slider thumb to the band that matches the
  CPO's max kW (the smallest band ≥ max kW; the band is a *minimum*, so
  600 kW's max maps to the 600 stop). The value readout, the aria, and the
  active bars then all agree on the strongest's kW.
- The slider's position from **before** the strongest view is remembered.
- Leaving strongest restores the slider to that remembered position on every
  non-slider exit (back chip, box/master, search, chained strongest), so
  value/aria/bars (issue-047) and the thumb all return together.
- Leaving via the slider itself (the user grabbed the thumb) does **not**
  snap the thumb back — the user's new position is the intended one.

## Verification

- Baseline 300 kW → strongest IONITY: readout 600, thumb at the 600 stop,
  bars through 600, aria "600 kW". Back chip: everything back to 300.
- Same via a box/master exit. Via a slider drag: the thumb stays where the
  user left it, the readout follows it.
- 043/044/047 suites still pass, zero console errors.
