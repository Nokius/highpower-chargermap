# Issue 041 — Focusing a CPO from the detail card must mirror the CPO list

> **GitHub:** #100 — mirrors this file (imported 2026-12-24).

**Status:** DONE — see "Shipped" (take-over rule superseded by issue-042)
**Severity:** medium (UI consistency — the two sources of truth disagree)
**Found:** user report — "If a CPO gets selected from the cpo-detail-card
via N chargers, the CPO needs to be selected in the CPO list, others
unselected"

## Problem

`viewEngine.focusCpo()` (issue-039) intentionally left the CPO filter list
untouched so the back chip could "truly restore" the previous state. The
result is a visible contradiction: the map shows **only** the focused CPO
(e.g. 23 Tesla discs) while the CPO card still has **all 483 operators
checked**. The list and the map disagree about which operators are
selected.

## Spec

- Focusing a CPO from the detail card **mirrors the focus into the CPO
  list**: the focused CPO's checkbox is checked, every other operator
  (and both master boxes) is unchecked — exactly the list state the map
  now shows.
- The slider is still untouched.
- **Back chip = undo the focus**: the pre-focus list state is restored
  (a snapshot is taken when the focus starts), so "back" is still a true
  restore — just of a list that now agreed with the map.
- **Take-over:** originally implemented as "dismiss the focus and revert the
  touched box to its pre-focus value" (re-applying the user's edit on the
  restored list was rejected: their click was aimed at the *mirrored*
  one-CPO list, so applying it to the full list produced surprising partial
  states and — the box's own handler runs between capture and bubble — easily
  eaten clicks). **Superseded by issue-042**: while a CPO focus is active,
  list/master edits now *compose* the selection (grow/shrink it, chip
  updates, back chip still restores the pre-focus state); only non-box input
  (slider, search) drops the focus, keeping the selection.
- **Focus switch:** focusing a second CPO from an open detail card while one
  is focused keeps the *original* snapshot (back returns to the pre-first-
  focus state) and re-mirrors the list to the new CPO.
- Entering a CPO focus while another CPO focus is active keeps the
  *original* snapshot (back returns to the pre-first-focus state) and
  re-mirrors the list to the new CPO.
- Country focus and "strongest" mode are unaffected (they never claimed
  the list).

## Implementation

`viewEngine` gains `listSnapshot` + `snapshotList()` + `mirrorCpo(cpo)` +
`restoreList()`:
- `focusCpo` takes the snapshot (only when not already in a CPO focus), then
  checks just the focused CPO in `#cpo-filter` (masters off) and sets
  `activeCpos` to it — the list mirrors the map.
- The back-chip handler calls `restoreList()` (a no-op after country focus,
  which never mirrors the list).
- `endMapFocus` (capture `change`/`input`): as shipped for 041 it ended the
  focus, restored the pre-focus list, and — when a box was flipped —
  re-asserted its pre-focus value on the next microtask, so the final list
  equaled the pre-focus state. **That take-over rule was superseded by
  issue-042**: list/master edits now *compose* the focused selection (chip
  updates, back chip still restores the pre-focus state); only non-box input
  (slider/search) drops the focus while keeping the selection.
- A data refresh (`watchRefresh`) discards the snapshot.

## Verification

A 9-step Playwright run against the real app, all pass, zero console/page
errors:

1. Baseline: all 483 checked, all-master on, `activeCpos` = 483.
2. Focus Tesla from the detail card → exactly Tesla checked (others +
   masters off), `activeCpos` = 1, back chip visible, 23 discs.
3. Back chip → all 483 restored, masters on, chip hidden.
4. Row take-over (click IONITY during Tesla focus) — as shipped for 041:
   focus dismissed, list reverted to pre-focus. **Superseded by issue-042:**
   this click now *grows* the focus to {Tesla, IONITY} (chip "← 2 operators
   · all operators", flies to the union).
5. Slider take-over → focus dropped, selection kept (boxes unchanged).
6. All-master take-over (uncheck "All" during focus) — as shipped for 041:
   focus dismissed, list reverted. **Superseded by issue-042:** the master
   composes — "All" off empties the selection and drops the focus (nothing
   selected), "All" on selects everything and drops it (full dataset).
7. Name-button click during focus → focus kept, detail card reopens.
8. Focus switch (Tesla → Fastned via the detail card) → only Fastned checked.
9. Back chip after the switch → original pre-first-focus state restored.

## Shipped

`public/js/app.js`: `viewEngine` gained `snapshotList()` / `mirrorCpo()` /
`restoreList()`; `focusCpo()` snapshots then mirrors the list; the back-chip
handler and `endMapFocus` restore. Originally shipped with
dismiss-and-revert take-over (steps 4/6 above); that rule was superseded by
issue-042 (compose-on-edit), which also generalised the focus to
one-or-many CPOs. Focus switch keeps the original snapshot; the stat path
and the back chip are unchanged. Steps 1–3 and 7–9 still pass with zero
console errors (desktop 1280).
