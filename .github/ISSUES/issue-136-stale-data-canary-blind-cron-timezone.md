# Issue 136 — Live canary is blind to stale data; sync slots run an hour off UTC

> **GitHub:** #TBD
> **Status:** done
> **Area:** CI / canary, Helm chart
> **Found:** 2026-12-25, while wiring a release-freshness check
> **Live impact:** yes — the running site was serving 6-hourly "live" feeds
> that were ~9.5h old (one scheduled sync slot had produced no data).

## Symptom

The live canary (`live-canary.yml`) proved the site is up and has ≥1000
stations, but said nothing about **freshness**. Stale data passes that gate
just fine, so a live feed that silently stopped refreshing — or a sync slot
that quietly produced nothing — is invisible. The running site was, in fact,
serving live-tier feeds ~9.5h old when they were meant to be ≤6h.

## Root causes (two, independent)

**1. The canary had no freshness check.** `test/ui-smoke.spec.mjs` counts
stations; a stale dataset still has its stations. Nothing anywhere compared
`fetchedAt` against the schedule.

**2. The sync CronJobs run in the control plane's local timezone, not UTC.**
The chart's cron expressions are written as UTC (`0 3 * * *`, `0 3/6 * * *`)
and the comments say so, but the CronJob spec set **no `spec.timeZone`**
field. The IONOS mk8s control plane runs **Europe/Berlin (UTC+1)**, so every
slot fired one hour early: the "03:00" slot ran at ~02:07 UTC, the "09:00"
slot at ~08:00 UTC. Data in Redis confirmed this — all sources' last
successful fetch was 02:06–02:30 UTC, matching 03:00 local. The ~9.5h age
seen at 11:36 UTC means the ~08:00 slot also produced no data (a missed slot),
so the feeds had been going ~9.5h since the 02:00 run.

The hour-early offset on its own is cosmetic (the data is still ≤6h old at
each slot). The *missed* slot is what made it 9.5h. Both point at the same
fix direction: make the schedule deterministic (UTC) and *observe* it.

## Fix

1. **`charge-map-chart/templates/sync-cronjob.yaml`** — add
   `spec.timeZone: UTC` to every sync CronJob so the schedule matches its
   label on any control plane. (Requires k8s ≥ 1.26; the cluster runs
   v1.36.) `test/chart-render.test.mjs` now asserts all 20 CronJobs carry it.
2. **`tools/canary-freshness.mjs`** (new) + a step in
   **`live-canary.yml`** — reads the live `/api/status` and asserts each
   source's last successful fetch is within **its own tier's budget for the
   current time of day**: hours since the most recent scheduled slot (live
   03/09/15/21, daily 03:00) + the 15-min job cap + a 1.5h drift margin (which
   covers the control-plane offset and clock skew). Live-tier breach → the
   run fails; daily-tier breach → warning only (a static register a few hours
   past its slot is not a user-facing outage). A currently-failing source
   (error set / no fetchedAt) is flagged too, so a dead live feed cannot hide
   behind "stale but present". Schedule-aware by construction, so it never
   false-fails a healthy daily register mid-day. `test/canary-freshness.test.mjs`
   pins the budget arithmetic, including the before-first-slot wrap.

With this, the exact incident that motivated it (a missed 6-hourly slot
leaving live data 6h+ stale) turns the next canary run red instead of
silently serving old status.

## Verification

- `node --test test/canary-freshness.test.mjs` — 8/8 (budget arithmetic at
  every slot boundary, incl. the wrap before the first slot).
- Full node suite 115/115; `npm run test:chart` — CronJob `timeZone: UTC`
  present on all 20 rendered jobs.
- Live run of `tools/canary-freshness.mjs` against hpcm.nokius.net at
  11:36 UTC correctly reported **8 live-tier breaches** (all 8 live feeds
  9.1–9.5h old, over the 4.9h budget for that time of day) and exit 1 —
  i.e. it saw exactly the staleness that was on the site.

## Follow-ups (not done here)

- **Why did the ~08:00 slot produce no data?** Could not inspect job
  history from here (no `kubectl` reach to the cluster in the sandbox). If
  it recurs after the `timeZone: UTC` fix, check the sync CronJob's recent
  job objects (`kubectl -n chargermap get jobs | grep sync-<cc>`) for Failed
  / exceeded-active-deadline. The canary will now surface a repeat within
  one slot instead of leaving it to a user to notice.
- The `timeZone` change only takes effect on the next `helm upgrade` — it
  rides along with the next release.
