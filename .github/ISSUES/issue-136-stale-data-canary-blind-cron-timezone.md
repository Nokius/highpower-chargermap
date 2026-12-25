# Issue 136 — Live canary is blind to stale data; sync slots run in control-plane time

> **GitHub:** #207
> **Status:** done
> **Area:** CI / canary, Helm chart
> **Found:** 2026-12-25, while wiring a release-freshness check
> **Live impact:** yes — the running site was serving 6-hourly "live" feeds
> ~9.5h old (one scheduled sync slot had produced no data).

> **LOCAL ONLY** — the timing forensics behind this (exact run timestamps,
> which slot fired where, control-plane timezone evidence) live in the vault
> copy at `~/.hpcm-issues/issue-136-...md`. The repo file and GitHub issue
> carry the scrubbed version only.

## Symptom

The live canary (`live-canary.yml`) proves the site is up and has ≥1000
stations, but it says nothing about **freshness** — stale data still has
its stations, so it passes. The running site was, in fact, serving
live-tier feeds ~9.5h old when they were meant to be ≤6h: one scheduled
sync slot had produced no data, and nothing noticed.

## Root cause (two independent gaps)

1. **Cron slots ran in the control plane's local time.** The chart's
   expressions are written as UTC (`0 3 * * *`, `0 3/6 * * *`) but the
   CronJob spec set no `spec.timeZone`, so the control plane used its own
   local time. On IONOS managed k8s that is Europe/Berlin: every slot fired
   one hour off its label.
2. **The canary was blind to staleness.** No check anywhere compared a
   source's `fetchedAt` against its schedule.

## Fix

- **`charge-map-chart/templates/sync-cronjob.yaml`** — `spec.timeZone: UTC`
  on every sync CronJob, so the schedule matches its label on any control
  plane (requires k8s ≥ 1.26; the cluster runs ≥1.30). A render-gate test
  asserts all 20 jobs carry it. Rides the next `helm upgrade`.
- **`tools/canary-freshness.mjs`** (new) + a step in **`live-canary.yml`** —
  reads the live `/api/status` and asserts each source's last successful
  fetch is within **its own tier's window for the current time of day**
  (hours since the most recent slot + job cap + drift margin; the margin
  covers the control-plane offset and clock skew). Live-tier breach or a
  failing live source → the run fails; daily-tier breach → warning only, so
  healthy daily registers never false-alarm.
- `test/canary-freshness.test.mjs` pins the budget arithmetic, including the
  wrap before a day's first slot.

## Verification

- `node --test test/canary-freshness.test.mjs` — 8/8; render gate green.
- A live run of the check on the day this was filed correctly reported all
  8 live feeds 9.1–9.5h old (over that hour's budget) and exited 1 — it sees
  exactly the staleness that was on the site.

## Follow-ups

- The `timeZone` fix only takes effect on the next `helm upgrade` — it
  rides the next release.
- If a missed slot ever recurs, the canary now surfaces it within one slot;
  inspect the affected country's sync job history at that point
  (`kubectl get jobs | grep sync-<CC>`).
