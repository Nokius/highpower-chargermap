# Issue 016 — FR's live status feed is throttled to the 24 h daily tier

> **GitHub:** #75 — mirrors this file (imported 2026-12-24).

**Status:** DONE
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


## Resolution (DONE)

Implemented as **option 2 — decoupled cadences, self-contained in the
provider**, plus the wiring it exposed:

- `fr-irve.js` `load({ retained, prevChargers })` always refreshes the small
  dynamic status feed (≈10 MB). It re-streams the ~131 MB static register
  only when the retained `structureFetchedAt` is older than 24 h — otherwise
  it re-joins the fresh per-PDC status onto the previous chargers (which
  carry the PDC ids) and skips the big pull. Only a timestamp is retained
  (no per-station structure), so `cache.json`/Redis do not grow and the
  heap stays flat (a retained 54k-station structure segfaulted the V8 heap
  on this Node version). PDCs missing from the fresh feed read as `unknown`
  — the same as a full pull; a corrupt status feed throws and the merge
  layer re-serves the last good data.
- FR moved `daily → live` in `source-meta.js` so the 6 h window actually
  triggers `load()`; the tier's *effective* cost is now one small status
  fetch.
- **Wiring (both deployment modes):** `merge.js` now passes `prevChargers`
  to `load()` (it previously passed only `retained`), and `sync-country.js`
  (the Helm/compose per-country worker) now reads the previous chargers
  from Redis and passes both `retained` and `prevChargers` — and persists
  the provider's `retained` back to Redis. That last part also fixes a
  latent bug in the worker: `swiss-ocpi`'s accumulating status map and
  `pl-eipa`'s `lastPoolHtml` were rebuilt from scratch on every run there.
- **Latent bug found while doing this:** `values.yaml sync.liveCountries`
  was `[CH, FI, BE, IE, PT]` — it never contained **GR**, so the issue-015
  "GR → live" tier only took effect in single-container mode; the
  production Helm cron still pulled GR daily. GR and FR are now both in
  `liveCountries` (with a comment to keep the list in sync with the
  `live` tier in `source-meta.js`).

Verified: rejoin path returns the full FR set in ~1 s with the static file
guaranteed-not-read (pointed at a nonexistent path — no error); full path
in ~13 s, clean exit, 49-byte retained; `mergeAll()` with a 7 h-old FR and
new shape retains the rejoin (1 s, no static read, fresher statuses,
`structureFetchedAt` persisted); worker-mode rejoin validated against a
reconstructed Redis hash. Docs updated (README tiers + cron example,
DATA_SOURCES.md, data-source-cadence.md). IE stays `live` (the harmless
inverse noted above — moving it would just change its poll rate, and the
Helm list would drift again).
