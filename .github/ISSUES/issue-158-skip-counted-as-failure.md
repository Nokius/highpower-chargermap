# Issue 158 — Per-provider tier skip miscounted as a sync failure

**GitHub:** #237
**Status:** DONE — shipped in v0.7.12 (all kick jobs now Complete, zero Failed; canary green)
**Found:** 2026-12-27, first live run of the S4 deploy-kick (v0.7.11)

## Symptom
After the v0.7.11 deploy, the post-deploy sync kick of the daily countries
(at, cy, de, …) reported `Sync X failed (all providers)` and exited 1; the
Job retried (backoffLimit 3) and crash-looped. **No data was lost** — every
provider had correctly re-served its last-good chargers — but the run reported
a total failure for a country whose feeds were all healthy and fresh.

## Root cause
The pre-S4 failure check was `!good.length` (no provider pulled a non-empty
set). Before S4 a country's job always pulled ALL its providers, so "nobody
pulled" genuinely meant "every provider failed". After S4 (issue-149/#233) a
provider whose tier window has not elapsed is **skipped** — re-served from
last-good, no pull. A run where every provider is within its window therefore
pulls nothing and hits `!good.length` → treated as "all providers failed" →
exit 1 → retry → same outcome → crash loop. The v0.7.11 kick tripped it
immediately (11 daily countries kicked right after their 03:00 runs).

## Fix
The decision is extracted to `app/sync-outcome.js` (`classifySyncRun`),
side-effect-free and unit-tested:
- any provider with a genuine error → failure (exit 1, cron alerts)
- ≥1 provider pulled fresh → success
- nothing pulled, nothing failed (all skipped, or pulled-but-kept-nothing
  under the dataset minimum) → success, `nothingAdvanced: true`
On `nothingAdvanced` the worker skips the (redundant) hash rewrite and HDV
append but still PUBLISHES `chargers:refresh`, so the Go API's in-memory
cache — which only rebuilds on that pub/sub signal — picks up the metadata
written earlier.
5 regression tests in `test/sync-outcome.test.mjs`, including the exact
all-skipped case from this incident.
