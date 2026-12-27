# Issue 149 — CPO enrichment S4: higher-frequency pulls for live feeds

**GitHub:** #223
**Status:** implemented on dev (2026-12-26) — built and verified, awaiting PR + ship
**Shipped:** pending (first release after implementation)
**Part of:** CPO enrichment pipeline (issue 144 / #218)

## Goal
Feeds that carry *live* state (availability, adhoc price where present)
refresh more often than the daily tier — without rate-limit damage or
useless churn on feeds that can't change intraday.

## What the S0 matrix says
- **Live availability today:** all 6 UK OCPI feeds + FR.
- **NO/SE:** status lives in the daily bulk file — sub-daily pulls
  re-download the same file.
- **Static registers** (DE, CH, PL, …): the value is the register's
  publication date, not our poll rate. Sub-daily polling adds zero
  signal.

## Design sketch
A second, shorter tier for the live feeds (e.g. 1 h). The volume
canary records per-country counts per version, so a regression is
visible within the poll interval, not at the next release.

Rate-limit behaviour must be characterised first: Eco-Movement already
429s under sequential page pulls (the retry/backoff handles it, but the
tier decision needs the numbers).

## Acceptance
- Freshness on the live feeds improves measurably.
- No 429 storms (canary + upstream behaviour).
- Static registers untouched.

## Implementation (2026-12-26, dev)

`frequent` is a new **per-provider** tier (30 min), not a per-country one.
One 30-min cron per frequent country; the worker pulls each provider when
its *own* tier is due and re-serves the rest from last-good, so a frequent
country can mix cadences in one Redis hash.

- **`app/source-meta.js`** — `TIERS.frequent` (30 min); GB split:
  `gb-eco-movement`, `gb-fastned`, `gb-osprey`, `gb-gridserve` → `frequent`;
  `gb-mfg` + `gb-be-ev` stay `daily` (rate-limited — the Fuuse proxy 1015 for
  Be.EV, MFG's quota).
- **`app/sync-country.js`** — per-provider skip: a provider fetched within
  its tier window is not re-pulled; its last-good chargers are re-served via
  the existing failed-provider path and its metadata row keeps its real
  `fetchedAt` (a targeted `tier` field update so a cadence change is visible
  immediately without faking freshness).
- **`app/server.js`** — `/api/status` reports the tier from the registry
  (`reg.tier ?? info.tier`) so a cadence change shows immediately; the
  single-container isDue path was already tier-driven.
- **`api/main.go`** — the `tiers` block now carries `frequent` (the Go API
  serves it verbatim to the sources page).
- **`public/js/sources-freshness.js`** — the hard-coded "6 h / 24 h" cell is
  now tier-driven (`30 min` / `6 h` / `24 h`); this is the cell that was
  wrongly showing 24 h for the 30-min feeds.
- **`charge-map-chart`** — `frequentSchedule: "*/30 * * * *"` +
  `frequentCountries: [GB]`; the cronjob template routes a frequent country
  there (checked against `frequentCountries` first, then `liveCountries`).
- **`tools/canary-freshness.mjs`** — `frequent` gets a flat 45-min budget
  (30 min interval + run/skew; the hour-slot model can't express minute
  cadences) and frequent breaches are **fatal** like live, not warnings.
- **Tests** — `gb-mapping.test.mjs` locks the GB split (4 frequent + 2 daily);
  the status contract now expects `tiersKeys: [frequent, live, daily]`.

**Verified:** 129 node + 6 chart + Go tests green; Playwright against a live
dev server shows exactly `4 × 30 min + 2 × 24 h` for GB and **0** non-GB rows
on 30 min. (Self-inflicted slip caught in review: the first line-anchored
edit mis-hit `tr-epdk` with a stale line number — reverted and the final
frequent set audited to be exactly the four GB feeds.)
