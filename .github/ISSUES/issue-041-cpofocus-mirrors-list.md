# Issue 041 — Focusing a CPO from the detail card must mirror the CPO list

**Status:** DONE — see "Shipped"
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
- **Take-over:** clicking any CPO checkbox (or a master) — or moving the
  slider — while a CPO focus is active **dismisses the focus and reverts the
  touched box to its pre-focus value**. The pre-focus list is restored
  bit-for-bit. (Re-applying the user's edit on the restored list was rejected:
  their click was aimed at the *mirrored* one-CPO list, so applying it to the
  full list produced surprising partial states and — the box's own handler
  runs between capture and bubble — easily eaten clicks. Dismiss+revert is
  the only option with one predictable outcome.)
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
- `endMapFocus` (capture `change`/`input`) ends the focus, restores the
  pre-focus list, and — when a box was flipped — re-asserts its pre-focus
  value on the next microtask (after the box's own handler ran), so the final
  list equals the pre-focus state. Programmatic `.checked` writes fire no
  events; the one dispatched `change` runs the handler exactly once.
- A data refresh (`watchRefresh`) discards the snapshot.

## Verification

A 9-step Playwright run against the real app, all pass, zero console/page
errors:

1. Baseline: all 483 checked, all-master on, `activeCpos` = 483.
2. Focus Tesla from the detail card → exactly Tesla checked (others +
   masters off), `activeCpos` = 1, back chip visible, 23 discs.
3. Back chip → all 483 restored, masters on, chip hidden.
4. Row take-over (click IONITY during Tesla focus) → focus dismissed, list
   reverted to pre-focus (all, IONITY re-asserted).
5. Slider take-over → focus dismissed, list reverted to pre-focus.
6. All-master take-over (uncheck "All" during focus) → focus dismissed, list
   reverted to pre-focus.
7. Name-button click during focus → focus kept, detail card reopens.
8. Focus switch (Tesla → Fastned via the detail card) → only Fastned checked.
9. Back chip after the switch → original pre-first-focus state restored.

## Shipped

`public/js/app.js`: `viewEngine` gains `snapshotList()` / `mirrorCpo()` /
`restoreList()`; `focusCpo()` snapshots then mirrors the list; the back-chip
handler and `endMapFocus` restore. Take-over semantics: any list/slider edit
during a CPO focus dismisses the focus and reverts the touched box to its
pre-focus value (the pre-focus state is restored bit-for-bit — applying the
user's edit on top of the mirror produced eaten clicks, see Spec). Focus
switch keeps the original snapshot. All 9 verification steps pass with zero
console errors (desktop 1280).
