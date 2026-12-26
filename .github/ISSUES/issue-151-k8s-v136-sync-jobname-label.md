# Issue 151 — K8s v1.36: sync CronJob job-name label breaks every sync

> **GitHub:** #226
> **LOCAL ONLY** — full forensics (node names, event timestamps, the
> backfill episode, memory arithmetic) live in `~/.hpcm-issues/`
> `issue-151-k8s-v136-sync-jobname-label.md`. This file is the scrubbed
> record: what was done and why, per the sensitive-issues rule.
> Status: **FIXED / shipped** (2026-12-26) — v0.7.8, PR #227, helm rev 16; data fresh, all 25 sources
> Follow-on to #136 (cron timezone), a *different* failure mode.

## Symptom
Data on hpcm.nokius.net stale ~28 h; the 03:00 UTC sync batch never ran
and the freshness canary stayed quiet (see "Canary gap").

## Root cause
`sync-cronjob.yaml` set a static `job-name` label in the pod template.
Kubernetes v1.36 (the hosting cluster was upgraded) validates that label
against the Job's full name, which cron jobs carry with a schedule-hash
suffix — a static value can never match, so **every** job creation was
rejected at creation time (no pod, no log, silent).

## Fix (this release, #225)
1. Label removed from the chart template; the live cluster was patched as
   a stopgap first, then the missed batch was backfilled (all 25 sources
   fresh again).
2. `test/chart-render.test.mjs` asserts no sync pod template carries the
   label — a reintroduction fails at chart-test time, not at 03:00.
3. `successfulJobsHistoryLimit/failedJobsHistoryLimit: 1` — completed 2 Gi
   sync jobs were accumulating and blocking new syncs from scheduling
   (found during the backfill).

## Still to do (tracked locally, not blocking)
- [ ] Canary: detect **zero jobs created** for an expected slot, not only
      data age — today's failure was a creation failure with empty logs,
      and the 26 h age tolerance gave ~13 h of blind time.
- [ ] Consider lowering the sync memory *request* (keep the 4 Gi limit);
      only one source really needs the big heap.

## Verification
All 25 sources fresh at end of incident; site HTTP 200; chart-render tests
6/6; next 03:00 UTC run exercises the fixed CronJobs unattended.
