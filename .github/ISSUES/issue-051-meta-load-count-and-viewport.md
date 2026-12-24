# Issue 051 — Meta line shows a different count at the cluster zoom level

> **GitHub:** #110 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (part 1 — the 300 kW default — reverted: the 400 kW
default is the intended behavior, confirmed by the maintainer)
**Severity:** medium (the headline number changes as the user zooms)
**Found:** user report (2026): "span#meta shows different values … the
value is not correct." The report had two parts: (1) the load value "2926
of 10688" instead of "10688 of 10688" — **withdrawn: 400 kW is the
correct default band**, so "2926 of 10688" on load is correct and stays;
(2) the count changing with the zoom level — **the real bug, fixed here**.

## Problem (part 2 — fixed)

Badges (zoom ≤5) and discs (zoom ≥7) report the full filtered selection
(2926 at the 400 kW band), but the cluster stage (zoom 6) reported only
the chargers inside the current **viewport** (2403 at one pan position,
a different number at another). Same selection, same band, same "X of
10688" — a different X depending on where the user is looking. The
viewport scoping is correct for the little cluster **labels** (they must
cover exactly the stations on screen) but not for the headline count.

The initial 051 fix also changed the slider default from 400 kW to 300 kW
so load would show all chargers. That was reverted per the maintainer:
400 kW is the intended default, and the load count is the correct
filtered value.

## Spec

- **The meta count is the filtered selection total — independent of the
  zoom stage.** Badges, clusters and discs all report the same number for
  the same selection + band; panning within the cluster stage does not
  move it.
- Cluster **labels** stay viewport-scoped (their counts must remain
  provably on-screen).
- The slider default remains **400 kW**.

## Verification

- At the 400 kW band the meta reads 2926 at zoom 3/4/5/6/7/8 (one value,
  not viewport-dependent), and 2926 matches the true ≥400 kW count from
  the API.
- Load still reads "2926 of 10688 stations" (the 400 kW default, part 1
  reverted).
- Cluster labels still match the on-screen stations.
- 041–048 suites still pass (all derive from the slider position, not a
  hardcoded 400).
