# Issue 055 — Clicking a CPO shows the OTHER operators (complement), not the CPO

> **GitHub:** #114 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (option A — "select = spotlight", chosen by the user)
**Severity:** high (the reported "I picked IONITY, the map shows Shell" confusion)

## Symptom

With the default state (all operators selected), clicking **IONITY** in the
CPO list makes the map fly to and show the **other ~482 operators** — in NL
that is dominated by Shell (orange "S") and Fastned discs. The back chip
reads "← 482 operators · all operators". The user perceives: "I selected
IONITY, so why am I seeing Shell locations?"

## Root cause (verified)

There are two different ways to "pick" a CPO, and only one does what the
user expects:

1. **Click the CPO name → detail card → "N chargers" stat** → `isolate` →
   a true IONITY focus: 84 stations, all IONITY's own, chip "← IONITY ·
   all operators". In NL that is IONITY's 4 chargers (Burgh-Haamstede,
   Capelle, Rijswijk, Delft) — **no Shell**. This path is correct.

2. **Click the CPO checkbox** (the natural "select this one" gesture, and
   the default state has every box checked) → this **un-ticks** IONITY →
   `activeCpos` becomes "everyone except IONITY" → the proper-subset
   rule (issue-045) focuses that 482-operator complement. Hence Shell.

So "select IONITY" (click it) is interpreted as "**exclude** IONITY, show
the rest". That is the inversion. It is by-design from issue-042/045
(a non-empty proper subset is a focus), but it reads as inverted for the
single most common gesture: tapping one operator to see it.

## What is NOT the bug

- No data error: every point in a true IONITY focus is IONITY's own
  (84/84 matched the dataset; 0 Shell/Fastned).
- The 4 IONITY NL chargers are standalone sites, **not** Shell/Fastned
  locations — so a correct IONITY focus would never show Shell in NL.

## Proposed fix (decision needed)

Make the single-tap gesture match the mental model. Options:

- **A (recommended): "select = spotlight".** Tapping one CPO's name/row
  from the all-selected state spotlights that CPO (show only it, back
  chip "← IONITY · all operators") — i.e. routes the row click through the
  same `focusCpo` path the detail-card stat uses. Tapping again / the chip
  returns to all. Complements (unchecking) stay available but are no longer
  the primary gesture.
- **B (light touch):** keep the toggle, but when the result is "all minus
  one", label the chip to say what was **excluded** ("all operators except
  IONITY") and/or fly to nothing so the inversion is obvious.

A changes well-tested selection behaviour (issues 041–046); B is cosmetic
but leaves the inversion.

## Fix (option A — chosen by the user)

A **spotlight** is added to the capture-phase `endMapFocus` handler, which
runs before the row's own change handler. From a no-focus view, tapping one
CPO's row now spotlights that CPO (the same `focusCpos([cpo], fly, true)`
path the detail-card "N chargers" stat uses) and the row handler defers via
`editRestored`. Only the two clean-slate row toggles qualify — unchecking
one CPO from all-on, or checking one from all-off — detected from
`pendingPre` (the pre-click selection stashed by the click-capture
listener). Every other state keeps the existing issue-045 subset behaviour,
and the All/Top-20 master boxes (no `data-cpo`) fall through to the normal
path. Back / re-tap restores the pre-tap selection.

## Verified

- Tap IONITY from all-on → chip "← IONITY · all operators", list 1/483, map
  shows IONITY's 84 chargers — not the 482-operator complement, no Shell.
- Back → all 483 on again; re-tap spotlights again; all-off → tap also
  spotlights and back returns to 0.
- From a spotlight, adding another CPO still composes a multi focus (2
  operators) — existing behaviour intact.
- Full Playwright regression 041–055 passes; zero console errors. (045's
  case 9 now reads "tap one CPO from all → spotlight" — same assertion.)
