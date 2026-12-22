# Issue 051 — Meta line on load shows a partial count; cluster stage counts the viewport

**Status:** FIXED
**Severity:** medium (the headline number reads as wrong; it jumps per zoom)
**Found:** user report (2026): "span#meta shows different values. On app
load the value displayed is not 10688 of 10688, it's 2926 of 10688 — the
value is not correct."

## Problem

Two related defects in what the meta line reports:

1. **The default band hides 77% of the dataset.** The slider defaults to the
   400 kW stop, but all 10,688 chargers in this dataset are ≥ 300 kW (the
   lowest stop) and only 2,926 reach 400 kW. So the very first paint reads
   "2926 of 10688 stations" — the number *is* the correct count for the
   400 kW filter, but the filter silently hides three quarters of the map's
   own dataset. "X of 10688" implies X is a subset the user can't see the
   reason for.
2. **The count changes with the zoom stage.** Badges (zoom ≤5) and discs
   (zoom ≥7) report the full filtered set (2926 at the 400 band), but the
   cluster stage (zoom 6) reports only the chargers inside the current
   *viewport* (2403 at one pan position) — so the same selection, same
   band, reads different totals depending on where the user is looking.
   The viewport scoping is correct for the little cluster **labels** (they
   must cover exactly what's on screen) but not for the headline count.

## Spec

- **The slider starts at the lowest band (300 kW)** — the floor of this
  dataset — so the first paint shows **all** chargers ("10,688 of 10,688
  stations"). Raising the band is the user's explicit act, and the bars /
  readout / aria all mark 300 kW from the start (issue-010's
  first-paint-correctness rule, at the new default).
- **The meta count is the filtered selection total — independent of the
  zoom stage.** Badges, clusters and discs all report the same number for
  the same selection+band; only the cluster *labels* stay viewport-scoped
  (their counts must remain provably on-screen).
- The dataset is itself the high-power set (everything is ≥ 300 kW), so
  "all of them" at load is the honest headline.

## Verification

- Fresh load: "10,688 of 10,688 stations", thumb at the 300 stop, 1 bar.
- At the 300 band the meta reads 10,688 at zoom 3/4/5/6/7/8 (no jump).
- Raising the band to 400: "2,926 of 10,688 stations" at every zoom.
- Cluster labels still match the on-screen stations.
- 041–048 suites still pass (the suites derive their expectations from the
  slider position, not a hardcoded 400).
