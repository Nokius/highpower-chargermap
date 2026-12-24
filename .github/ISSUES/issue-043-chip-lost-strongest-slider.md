# Issue 043 — "← CPO · all operators" back chip disappears when entering "strongest" or moving the slider during a CPO focus

> **GitHub:** #102 — mirrors this file (imported 2026-12-24).

**Status:** DONE — see "Shipped"
**Severity:** medium (orphaned UI state — list shows one CPO, no way back)
**Found:** user report — "the ← CPO all operators button is missing when
clicking N chargers and then strongest; also when a CPO is selected and the
slider gets moved the button is gone."

## Problem (both reproduced in the live app, Tesla)

1. **N chargers → (reopen detail) → strongest:** the chip is hidden
   (`display:none`) while the filter list still shows only Tesla checked —
   16 stations ringed at 500 kW, no restore point.
2. **Select one CPO via the list → move the slider:** same orphan — chip
   gone, list still Tesla-only.

Root cause: two paths drop the CPO focus (chip **and** its snapshot) while
leaving the list mirror narrowed:

- `showStrongest` (entered with a CPO focus active) calls `restoreList()`
  and hides the chip, then mirrors the list to the one CPO. That followed
  issue-039's assumption "the pre-focus list is the full selection, so
  restoring is free" — false since issue-041/042, where the pre-focus list
  is often the narrowed mirror itself.
- The slider's `endMapFocus` binding treats any non-box input as "user took
  over the map" → `dismissCpoFocus()` → chip + snapshot discarded, list
  mirror untouched.

## Spec

- **Strongest mode becomes reversible, like a focus.** Entering it from a
  CPO focus (or from "N chargers") captures the focus (selection, single/
  multi, list, snapshot) into `strongestFocus.cpoFocus`; the chip hides for
  the duration of the strongest view (which owns the map) and the list
  mirror is kept as-is.
- **Leaving strongest mode** (any of: slider move, CPO/master box, search,
  clicking another "strongest") restores the captured focus — selection,
  mirrored list, chip with its original label ("← Tesla · all operators") —
  and flies back to the pre-strongest map view (a true undo of the strongest
  jump, which zooms in hard). The slider is left where the user put it.
- **No pre-existing focus:** entering strongest from a plain selection
  keeps today's behavior (on the way out, the list resets to all).
- **Slider move while a CPO focus is active (no strongest mode):** the
  focus and its chip are **kept** (issue-043): the slider only changes the
  power band, not the selection — the meta line and the list still agree,
  and the user can move the slider back up at any time. The slider no
  longer breaks the CPO focus at all; box/master edits still compose it
  (issue-042), and country focus still ends on any filter input.
- Country badges and the "N chargers" stat behave exactly as before
  (issue-039/041/042 unchanged).

## Implementation

`public/js/app.js`:
- **Strongest captures instead of destroying:** `showStrongest` captures an
  active CPO focus into `strongestFocus.cpoFocus = { cpos, list: listSnapshot,
  view: {center, zoom} }` (the list mirror is kept, no `restoreList()`); a
  chained "strongest" (B while A's strongest is up) keeps the first capture.
  The chip is hidden for the duration of the strongest view (which owns the
  map).
- **Leaving strongest restores the capture:** `clearStrongestFocus` (slider
  move, CPO/master box, search, or a new stat click) restores
  `active`/`activeType`, the mirrored list, the snapshot, the chip (label
  from `setMeta`) and flies back to the captured view — `destZoom`/
  `beginFlight` flight-scoping keeps the zoom-ladder decision steady during
  the fly. With no capture (strongest from a plain selection) it keeps the
  pre-existing "reset the list to all" behavior.
- **The slider no longer drops a CPO focus:** `endMapFocus` now keeps the
  focus and its chip on slider/search `input` while a CPO focus is active
  (the slider changes the power band, not the selection, and can be moved
  back). Box/master edits still compose the selection (issue-042), and any
  input still ends a *country* focus (issue-039).
- **Snapshot source hardening (root cause of the restore-into-focus break):**
  a capture-phase click listener on `#cpo-filter` stashes the pre-click
  selection in `viewEngine.pendingPre` before the box's handler flips it;
  `focusCpos` snapshots from `pendingPre` for list-driven foci (where the
  click IS the mirror and live boxes already contain the focus) and from the
  live list for the stat path (the stat flips no box, so live state at the
  click IS the pre-focus state). `isolateCpo` is back to a clean 3-liner.

## Verification

Playwright (desktop 1280), from a fresh load each time:

1. N chargers (Tesla) → reopen card → strongest → chip hidden (expected),
   list = Tesla, meta "16 of … · Tesla @ 500 kW".
2. Move the slider → chip back: "← Tesla · all operators", list Tesla,
   focus restored, meta reflects the new band, no re-fly to EU.
3. New load: select Tesla via the list, move the slider → chip stays
   ("← Tesla · all operators"), list Tesla, discs respect the band.
4. New load: N chargers → strongest → click another CPO's "strongest" →
   chip restores the FIRST CPO's focus (original snapshot), list mirrors it.
5. New load: no focus, strongest (Tesla) → slider move → list resets to all
   (old behavior preserved), no chip.
6. Issue-041 (9 steps) and issue-042 (14 steps) suites still pass; zero
   console errors.

## Shipped

`public/js/app.js`:
- `showStrongest` captures an active CPO focus (`cpoFocus = { cpos, list,
  view }`) instead of discarding it, and hides the chip for the strongest
  view. A chained "strongest" keeps the first capture.
- `clearStrongestFocus` restores that capture (selection, mirrored list,
  snapshot, chip label, and a fly back to the captured view) on any exit —
  slider, box/master, search, or a new stat — and only falls back to the old
  "reset list to all" when no focus was captured.
- `endMapFocus` no longer drops a CPO focus on slider/search input (it keeps
  the focus + chip); box/master edits still compose (issue-042), country
  focus still ends on any input (issue-039).
- Snapshot-source hardening: a capture-phase click listener stashes the
  pre-click selection (`pendingPre`); `focusCpos` snapshots from it for
  list-driven foci and from the live list for the stat path, so "back"
  never restores into the focus.

A `cpofocus`/`cpoFocus` property-name typo (capture written under one key,
read under another) was caught and fixed during verification — until then the
capture was silently dropped and the exit fell back to "reset to all".
Verified: issue-043 suite (6 scenarios) passes, issue-041 (9) and issue-042
(14) still pass, zero console errors.
