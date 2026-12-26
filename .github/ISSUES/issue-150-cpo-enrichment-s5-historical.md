# Issue 150 — CPO enrichment S5: historical series (last-used, offline frequency)

**GitHub:** #224
**Status:** open
**Part of:** CPO enrichment pipeline (issue 144 / #218)

## Goal
Per-site history: when a site was last seen charging, and how often it
sits faulted/offline — the "is this charger actually reliable" layer.

## Design sketch
The sync loop already runs per tier; each run appends a compact
snapshot (per site: status, count of available EVSEs) to a small
time-series store — a Redis key per site with a capped ring buffer (no
new database; retention ~90 days). `hdv-history.js` is the existing
precedent for the same shape.

## Derivations (pure functions over the ring buffer, unit-tested)
- Last-seen-charging timestamp.
- % of snapshots faulted over 7/30 days.
- Sites with a sustained fault run (the "broken charger" list).

## Honesty rules
- The series shows gaps, never interpolated zeros.
- A site gets the metric only once it has enough samples — never
  "0% offline" for a site seen twice.

## Acceptance
- Metrics reproducible from the stored snapshots (tests).
- Store bounded in memory.
- UI shows the metric as absent (not zero) until the sample threshold
  is reached.
