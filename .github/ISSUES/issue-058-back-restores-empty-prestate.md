# Issue 058 — "Back" from a CPO focus restored an empty pre-state → dead end

> **GitHub:** #117 — mirrors this file (imported 2026-12-24).

**Area:** Map view engine / back chip
**Status:** FIXED
**Reported by:** user (2026-07-13)

## Problem

Deselect every CPO (the list is fully unchecked), then select ONE CPO by
clicking its checkbox (this spotlights it — issue-055). The back chip
"← CPO · all operators" then restored the pre-focus state, which was
**nothing selected** → the map went blank (0 of N stations) and the CPO
list came back fully unchecked, with no visible way forward.

## Expected

"Back" from a focus that was created out of an empty selection should go
to the **home view** — every CPO selected, chargers on the map — not back
into the empty state that led to the focus in the first place.

## Root cause

`focusCpos` records a snapshot of the pre-focus list state so "back" is a
true restore (issue-042). When the pre-state had zero operators selected,
`restoreList()` faithfully restored that empty selection — producing an
empty map. A true restore is the right answer for any non-empty pre-state,
but for the empty one the "previous state" is itself a dead end.

## Fix

At the two places a CPO focus is left and the pre-state restored — the
back chip and the "edit down to empty" path — if the pre-state snapshot
has **no operators selected at all**, "back" goes to the home view (all
CPOs on, chargers shown) instead of restoring the empty list. Any
non-empty pre-state is still restored exactly (issue-042), and a country
focus (which has no CPO-list pre-state) is untouched.

## What this keeps

- issue-042: back is a true restore for every non-empty pre-state.
- issue-046: the Top 20 view still always returns to ALL CPOs (its own
  path, unchanged).
- issue-055: the spotlight gesture is unchanged — only its *back*
  destination moves when its pre-state is empty.

## Verified

- New suite 058: all-off → spotlight IONITY → back lands on ALL CPOs /
  2,926 chargers (home view), not 0. The same via the "uncheck the last
  CPO" edit path. A non-empty pre-state (all-on → focus IONITY via the
  detail stat → back) still restores all-on exactly.
- 048 / 055 suites updated for the new back destination (their
  all-off-pre-state cases now expect the home view) — all pass.
- Full Playwright regression 041–058, zero console errors.
