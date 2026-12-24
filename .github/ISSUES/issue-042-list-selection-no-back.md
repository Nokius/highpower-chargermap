# Issue 042 — Selecting CPOs via the list gives no back/clear control

> **GitHub:** #101 — mirrors this file (imported 2026-12-24).

**Status:** DONE — list selection behaves like the "N chargers" stat (see "Shipped")
**Severity:** medium (consistency + dead-end UX)
**Found:** user report — "when selecting one or more CPO from the list with
the checkbox no back/clear button is provided. Should behave similar (or
same when just one CPO selected) as using the 'N chargers' stat."

## Problem

The map's back chip (and its snapshot/restore machinery) is only created by
`viewEngine.focusCpo()`, which is reached exclusively from the detail card's
"N chargers in this dataset" stat. Selecting CPOs by their checkboxes in the
filter list goes `change → applyFilters() → sync()` with `viewEngine.active`
staying `null`, so:

1. **One CPO selected via the list ≠ one CPO via the stat.** The stat flies
   the map to the operator and shows "← Tesla · all operators"; the identical
   list selection (482 boxes off, one on) just redraws the ladder silently —
   same map, no chip, no restore point.
2. **Several CPOs selected:** no chip at all. If the user zooms in while
   trimming the list, the only way back to "everything" is to remember that
   the "All" master box exists — nothing presents it as a clear/back action.
3. **Consequence of issue-041's take-over rule:** while a CPO focus (from the
   stat) is active, *any* list box click dismisses the focus and reverts the
   box to its pre-focus value. That was deliberate for the one-CPO mirror,
   but it also makes list-driven selection unable to ever *grow* a focused
   selection — the list and the stat diverge exactly where the user says they
   should agree.

## Spec

Selection made through the list gets the same focus treatment as the stat:

- **Exactly one CPO ends up selected** (however it got there — 482 unchecks,
  or checking one after unchecking the rest) → it becomes a CPO focus:
  list mirrors it, the map flies to its footprint, and the shared back chip
  ("← Tesla · all operators") restores the pre-selection state. Identical to
  the stat. (A selection that is *not* a minority of the operators — e.g.
  482 of 483 after unchecking one box — is treated as trimming, not a
  selection: plain ladder view, no chip.)
- **More than one CPO selected** → the selection is the focus: the chip reads
  "← N operators · all operators", the map flies to the union's footprint,
  and the list mirrors the selection (selected on, everything else off).
  At zoom 6 a multi-focus uses the normal cluster stage (clusters exist to
  keep wide selections legible; counts stay provably correct); a single
  focus shows discs as it does today.
- **Editing the selection while focused composes it instead of discarding
  it** (supersedes issue-041's revert-on-take-over): checking a box adds
  that CPO to the focus (1 → 2 flies to the union, 2 → 3 re-mirrors in
  place), unchecking a focused CPO shrinks the focus (2 → 1 keeps a single
  focus; 1 → 0 drops it). The pre-focus snapshot is kept while the focus
  lives, so the chip is always a true restore.
- **Emptying the selection or re-selecting everything** drops the focus
  (nothing to focus on / the whole dataset again); the boxes already show
  exactly that state, so nothing is reverted.
- **Back chip** restores the pre-focus selection bit-for-bit (unchanged).
- **Slider** while a CPO focus is active: the selection stands, only the map
  focus/chip is dropped (the user's CPO choice is not an accident to undo).
  A country focus is dropped by any list/slider input, as before.
- The "Top 20" and "All" masters compose the selection the same way while a
  focus is active (Top 20 on = the focus ∪ top-20 set, Top 20 off = minus
  the top-20 set, All off = empty → focus dropped, All on = everything →
  focus dropped).

## Implementation

`viewEngine` (public/js/app.js):

- `focusCpo(cpo)` becomes a one-line wrapper over a new
  `focusCpos(cpos, fly, fromList)` — snapshot (first time only), set `active`
  to the raw key (single) or the key array (multi), mirror the list to
  `cpos`, optionally fly to the union bounds (discs floor clamp, as today).
  For list-driven calls (`fromList`) a focus is created only when the
  selection is a **minority** of the operators (`n*2 < total`) — anything
  else (empty, or nearly-all) just drops/keeps no focus, so unchecking one
  box from "all" is trimming, not a selection. The stat path is exempt.
- A new `snapshotFromCpos(keys)` builds the snapshot from an explicit key
  set instead of the live boxes; the list path uses it because the user's
  click IS the mirror — the boxes at focus time already contain the focused
  CPO, so "back" must restore the **pre-click** state. Handlers stash it in
  `viewEngine.pendingPre` (row: `activeCpos` minus/plus the toggled CPO;
  All/Top 20: `activeCpos` before the click).
- `mirrorCpo` generalises to `mirrorList(cpos)` (checks the given keys,
  masters in the derived state, `activeCpos` := the set).
- `setMeta`/chip: single → "← Tesla · all operators", multi → "← 3 operators
  · all operators" (the suffix is the same — "back" always means the full
  dataset).
- `showDiscs` accepts a string **or array** scope (array-aware membership).
- `targetView`: a focused single CPO stays discs at any zoom ≥5 (unchanged);
  a focused multi follows the normal ladder (badges ≤5, clusters 6, discs
  7+).
- New `dismissCpoFocus()`: drop `active`/`activeType`, discard the snapshot
  and `pendingPre`, re-sync — used when the selection empties or becomes the
  full dataset.
- `endMapFocus` (capture `change`/`input` on the filter + slider) reworked
  for a CPO focus: for a box click it computes the **post-edit set** from
  the already-toggled value (row ± that CPO; All = all/∅; Top 20 =
  ± the top-20 set) and either re-focuses on it (flying only when a single
  focus grows into a multi; the minority gate does not apply — the focus
  lives until empty/full) or drops the focus. No snapshot restore and no
  revert microtask on box edits — the edit is honoured, and the original
  (pre-focus) snapshot is kept so the chip stays a true restore. Non-box
  input (slider, search) drops the focus but keeps the selection.

Row/master handlers in `buildCpoFilter`: after the usual `activeCpos`
update, `autoFocusFromSelection(flySingle, pre)` creates the focus when the
selection is a non-empty minority (fly only when exactly one CPO is left —
whittling 400+ boxes down must not fly on every click) and hands `pre` to
the snapshot. This is what makes pure list selection behave like the stat
(the capture handler handles edits made while a focus is active, so the two
paths never double-trigger).

## Verification

Playwright against the running app (desktop 1280):

1. Baseline all checked, no chip.
2. Uncheck everything (All off), check Tesla → chip "← Tesla · all
   operators", map at discs, only Tesla's box checked.
3. Back chip → everything restored.
4. Focus Tesla via the stat, then check IONITY → chip "← 2 operators · all
   operators", exactly those two boxes checked, map flies to the union.
5. Uncheck Tesla → chip "← IONITY · all operators" (single focus kept).
6. Uncheck IONITY → no chip, all boxes unchecked, `activeCpos` empty.
7. All on → everything checked, no chip.
8. Stat focus on Tesla, then Top 20 on → chip "← 20 operators · …", the
   top-20 boxes checked; back chip restores the pre-focus state.
9. Slider move during focus → chip gone, selection (boxes) unchanged.
10. No console errors; issue-041 steps still pass (back = restore).

## Notes

- Supersedes part of issue-041: its "any list edit during focus dismisses
  and reverts the touched box" is replaced by compose-on-edit (see Spec).
  The stat path, the snapshot, and the back chip are unchanged.
- "K-Auto (FI) stays as-is" is unaffected — no FI data is touched.

## Shipped

`public/js/app.js`:
- `viewEngine.focusCpo(cpo)` is now a one-liner over `focusCpos(cpos, fly,
  fromList)`: list-driven calls only create a focus when the selection is a
  **minority** of the operators (`n*2 < total`) — the rest is trimming (no
  chip) — while the stat path always focuses. The snapshot is taken from the
  **pre-click** set (new `snapshotFromCpos`, stashed in `pendingPre` by the
  row/master handlers) because the click IS the mirror, so "back" restores
  the state before the click, not the focus. `mirrorList` derives the master
  boxes. Chips: "← Tesla · all operators" / "← N operators · all operators".
  `dismissCpoFocus()` drops the focus without restoring.
- `targetView`: single focus → discs at any zoom ≥5; multi focus → normal
  ladder (clusters at 6); `showDiscs` scopes on a key or a key array.
- `endMapFocus` composes: row/master edits while a CPO focus is active compute
  the post-edit set (row ± that CPO, Top 20 ± the top-20 set, All = all/∅)
  and re-focus on it — flying only when a single focus grows into a multi —
  or drop it when the selection empties or becomes the full dataset. The
  original pre-focus snapshot is kept, so the chip stays a true restore.
  Non-box input (slider/search) drops the focus, keeping the selection.
  Country focus still ends on any list/slider input.
- `clearStrongestFocus` now only resets the filter when it actually cleared a
  strongest mode (search field no longer clobbered a CPO focus); the
  "strongest" stat handler deliberately does not call it (it tears down the
  focus itself and mirrors its own one-CPO state).

Verified in the real app (desktop 1280, Playwright, zero console errors):
- issue-042 suite (14 steps): uncheck-all → check one = stat-identical focus
  with chip and fly; back restores the pre-click state (not the focus);
  compose on grow (1→2 flies, 2→3 in place) and on shrink (2→1, 1→0 drops);
  Top 20 from empty → 20-operator focus, Top 20 off → dropped; All on → full
  dataset, no chip; slider during focus drops the focus, keeps the selection.
- issue-041 suite (9 steps) still passes: its original take-over steps now
  assert the compose behavior (issue-041's revert rule is superseded).
- Screenshots: single focus shows discs + "← Tesla · all operators"; multi
  focus (Tesla+IONITY+Fastned) shows the cluster stage + "← 3 operators ·
  all operators" with the correct per-cluster counts.
