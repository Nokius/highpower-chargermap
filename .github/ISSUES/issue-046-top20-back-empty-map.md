# Issue 046 — Back from a Top 20 focus restores an empty map; Top 20 box should start unchecked

> **GitHub:** #105 — mirrors this file (imported 2026-12-24).

**Status:** FIXED
**Severity:** medium (the back button's restore point is a dead end)
**Found:** user report (2026): "when the user select Top 20 and then
'← Top 20 · all operators' is not resetting to all CPOs — just shows an
empty map (expected: all CPOs are shown and selected in the list). Also
please set Top 20 unchecked by default — they are selected by default
anyway; if the user checks Top 20 they will be shown."

## Problem

1. **Back from a Top 20 focus can restore an empty map.** The focus's
   snapshot is the state *before* the click that created it. When the user
   builds the Top 20 selection on top of an **empty** list (All off → Top 20
   on), "back" restores that empty state: the map is blank, the list all
   unchecked — a dead end. The app's home view is "all CPOs", so an empty
   pre-state is not a meaningful restore point.
2. **The "Top 20" master box starts checked** (all 484 CPOs are on by
   default, so "all top-20 are on" is true), which reads as if a filter were
   active. The user wants it **unchecked by default**: checking it is how you
   get "the top 20 shown", and back from that returns to all CPOs.

## Spec

- **An empty pre-state restores the home view.** When a focus is created and
  the selection it replaces is empty, "back" (chip click, master toggle-out,
  any exit) restores **all CPOs selected and shown** — never an empty map.
  Applies to both snapshot sources (the list-driven `snapshotFromCpos` and
  the stat-driven `snapshotList`).
- **The "Top 20" master is a focus control, unchecked by default.**
  - unchecked = no top-20 focus (rows reflect the real selection as before);
  - **checking it focuses the top 20**: chip "← Top 20 · all operators",
    the 20 rows on, the rest off, the top-20 discs — the same treatment as
    selecting them one by one;
  - **unchecking it** (while that focus is up) goes back to the pre-focus
    state (all CPOs when it was built on top of an empty selection);
  - while any other selection is active, unchecking it just trims the top 20
    out of that selection (the old membership behaviour);
  - the box re-derives after any edit: checked ⇔ the active selection is
    exactly the top-20 set.
- The chip/meta label for that focus reads **"Top 20"**, not "20 operators".

## Verification

- All off → check Top 20 → 20 CPOs shown, chip "← Top 20 · all operators";
  back → **all CPOs shown and selected** (not empty).
- Fresh load: Top 20 box unchecked, All checked, everything shown; checking
  Top 20 shows the top 20; back returns to all.
- issue-041/042/043/044/045 suites still pass (042's "back restores 0
  selected" expectation becomes "back restores all" per the first item).
