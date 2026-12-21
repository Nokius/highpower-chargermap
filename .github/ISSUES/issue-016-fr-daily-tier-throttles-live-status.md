# Issue 016 — FR's live status feed is throttled to the 24 h daily tier

**Status:** OPEN
**Type:** data-freshness / tiering
**Severity:** medium (France's live availability is up to 24 h stale)
**Component:** `app/providers/fr-irve.js`, `app/source-meta.js`

## Context

The refresh tiers are **6 h ("live")** and **24 h ("daily")**. Whether a tier
matches the publisher's cadence depends on whether the *status* we display
actually turns over faster than the tier window.

Audited all 16 sources (see `docs/data-source-cadence.md` + this issue).
Most match:

- **live (6 h)** CH, FI, BE, PT, GR — continuously-updating status feeds. ✓
- **daily (24 h)** DE, SE, IE, CY — static snapshots, no live status; the
  publisher regenerates the whole file ~daily (NL/AT/PL/LT likewise). ✓
  (A faster poll would return no new data, so daily is correct for these.)

## The mismatch: FR

`fr-irve` is on the **daily (24 h)** tier, but it displays **live** per-PDC
availability (82 % of French chargers show available/charging). That status
comes from a separate small dynamic CSV
(`consolidation-nationale-irve-dynamique`) that turns over **faster than
once a day** — 58,997 of 141,715 rows carry a `horodatage` stamped today
(2026-12-21), with a heavy tail on the last 24–48 h.

The provider's `load()` fetches the 131 MB static register **and** this
dynamic feed in one call, so the single 24 h tier throttles *both* — meaning
France's live status can be up to a day stale even though the source updates
much more often. (GR had the same shape and was fixed in issue-015 by moving
it to the live tier.)

## Minor inverse (optional)

`ie-tii` is on **live (6 h)** but its feed is a static OCPI profile with
status always `unknown` (no live availability). 6 h is more frequent than
needed. Harmless (small feed, 51 chargers) — could be moved to daily.

## Fix options (decision needed — cost vs freshness)

1. **Move FR to `live` (6 h).** Simplest, and matches the status feed.
   Cost: `load()` re-streams the 131 MB static register 4×/day instead of
   once (~0.5 GB/day extra). The static register itself only changes ~daily,
   so most of that re-download is wasted.
2. **Decouple the cadences** (preferred if bandwidth matters): update the
   small dynamic status feed on the 6 h live cadence but keep the big static
   register on the 24 h daily cadence (reuse the last static structure,
   refresh only the status overlay — the CH/GR pattern). This needs
   `fr-irve.js` to split into a cheap status pass and a daily structure pass,
   plus the merge layer to allow per-sub-resource cadence.

Either way, France's displayed availability becomes as fresh as the source.

## Acceptance

- France's live availability refreshes no less often than its status feed
  actually updates (≤ 6 h), **and**
- the extra static-register bandwidth is either acceptable (option 1) or
  avoided (option 2), **and**
- no regression on the other 15 sources.
