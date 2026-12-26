# Issue 156 — `release-ship.sh` sync kick created zero jobs (silent)

**GitHub:** #234
**Status:** DONE — script fix committed to dev (reaches main with the next release); the v0.7.10 kick was completed manually with the corrected syntax; queued under [Unreleased]
**Found:** 2026-12-26, verifying the v0.7.10 ship.

## Symptom
The "kick the daily syncs" step in `release-ship.sh` printed its header and the
trailing "verify in a few minutes" line, but created **no jobs at all** — on
every run (v0.7.9 and v0.7.10). The only kick that ever worked was a manual
`kubectl create job`. Because no data-shape change ships more often than this,
it went unnoticed: the stale-shape window the kick is meant to close (up to ~24 h)
never visibly hurt.

## Root cause (two independent bugs in one step)
1. **Word-split ate the schedule.** The loop was
   `for cj in $(kubectl … jsonpath 'name<TAB>sched\n')`. Command substitution is
   word-split on the default IFS, and the tab **is** an IFS separator — so each
   iteration received only the cronjob *name*; `sched` (from `cut -f2` on a
   single-token string) was always empty, and every row hit
   `[ "$sched" = "0 3 * * *" ] || continue`. Zero iterations did any work, and
   the `|| echo` on the (never-reached) create line printed nothing. Silent.
2. **The create syntax was already dead.** Even a correctly-split row would
   have failed: the script used `--from=cronjob=name` (equals form). Current
   kubectl clients (v1.38 here) reject it — `the server doesn't have a resource
   type "cronjob=…"`. The supported form is the slash: `--from=cronjob/name`.
   The v0.7.9 manual kick used the slash form and worked.

## Fix
- Read the cronjob list **line-by-line** (`while IFS=$'\t' read -r name sched`
  over a process substitution) so the tab survives and both fields are intact.
- Use the supported `--from=cronjob/"$name"` (slash) syntax.
- Add a `created` counter and a "created NO sync jobs" warning so a future
  regression is loud instead of silent.

## Verified
Re-running the corrected loop created all 11 daily-tier jobs
(`sync-v0710-{at,cy,de,es,gb,lt,mt,nl,no,pl,se,tr}`) in one pass; the 6-hourly
live feeds were correctly skipped. `bash -n` clean.

## Scope
Tooling only — `release-ship.sh` runs on the operator's machine, not in the
cluster. Landing the fix is a main-level script change; **no image rebuild,
tag, or helm upgrade** is required (the running app is unaffected). The v0.7.10
kick was completed manually with the slash syntax so the live data is fresh.
