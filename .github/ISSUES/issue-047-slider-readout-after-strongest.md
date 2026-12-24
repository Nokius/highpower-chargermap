# Issue 047 — Slider readouts keep the "strongest" kW after exiting strongest back to all CPOs

> **GitHub:** #106 — mirrors this file (imported 2026-12-24).

**Status:** FIXED
**Severity:** low-medium (UI inconsistency — the power card lies about the active band)
**Found:** user report (2026): "make sure the kw slider updates correctly if
strongest is clicked and the strongest view is exited back to all CPOs —
400 kW default."

## Problem

Entering "strongest" (say IONITY @ 600 kW) makes the power card show the
strongest's band — `#kw-value` and the slider's `aria-valuetext` read **600**
while the slider thumb stays at its position (400 kW, value 2): `applyFilters`
deliberately points the readouts at `strongestFocus.kw` in strongest mode.

Exiting strongest via the back chip (or any non-slider exit) re-renders the map
through `viewEngine.sync()` but **never through `applyFilters`'s normal
branch** — which is the only place that would re-derive the readouts from the
slider. Result: the map shows all CPOs at the 400 kW band, yet the power card
still says 600 kW (and screen readers hear "600 kW"). Only exiting via an
actual slider move self-heals, because that handler calls `applyFilters`.

## Spec

Exiting strongest mode re-syncs the power readouts to the slider's actual
position: `#kw-value` and `aria-valuetext` reflect `KW_STEPS[slider.value]`
(the 400 kW default when the slider was untouched). The slider element itself
is never mutated by strongest (it isn't — only the text), so this is purely a
re-sync. Applies to every exit path (back chip, slider, box/master, search,
chained strongest).

## Verification

- Baseline (400 kW) → strongest (IONITY @ 600 kW): readout 600 (expected
  during the view) → exit via the back chip: map shows all CPOs, readout back
  to **400 kW** (value + aria + bars), chip hidden.
- Same via slider exit and via a chained strongest.
- issue-043/044/045 suites still pass, zero console errors.
