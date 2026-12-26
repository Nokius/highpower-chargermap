# Issue 138 — release tooling: two defects surfaced by the first live run

> **GitHub:** #210
> **Status:** open — implemented on dev (first-run defects + the GH_TOKEN fix for `create-release`, `c94cf1d`); ships with the next release (then close #210)
> **Area:** CI (build-image.yml), scripts/release-ship.sh
> **Date:** 2026-12-25

## What happened

The first production use of the two-command release flow (v0.7.6) exposed two
independent defects. The deployment itself succeeded, but only after the
GitHub Release step was finished by hand:

1. **`create-release` job failed on `unknown flag: --verify`.**
   `gh release create` does not have a `--verify` flag in the version shipped
   on the runner; the flag aborted the job, so the `v0.7.6` release was never
   created by CI. The `gh release view` line directly below was already the
   real verification — the flag was both invalid and redundant.

2. **`release-ship.sh`'s image-wait probe timed out.** It sent the classic
   GHCR PAT straight as `Authorization: Bearer <pat>` on
   `/v2/<repo>/manifests/<tag>` — a form GHCR answers with 404. The kubelet
   instead exchanges the credential first (`Basic user:token` + `?account=`),
   and `tools/preflight-pull.sh` already implements that dance. The probe
   therefore reported "images never arrived" while the build had pushed them
   fine (preflight passed on the same tags seconds later).

Root cause of both: the new tooling was tested against mocks/stubs, not
against the real runner and registry, before its first live run.

## Fix

- `build-image.yml`: dropped `--verify` from `gh release create` (kept the
  `gh release view` verification).
- `scripts/release-ship.sh`: `image_exists()` now performs the same
  token-exchange dance as `tools/preflight-pull.sh` (Basic first, Bearer
  fallback, correct scope URL-encoding) and resolves the account/user from
  the `ghcr-pull` secret (or the `user:token` form of `$GHCR_TOKEN`).
  Verified live: `v0.7.6` → OK, a missing tag → correctly reported absent.

## First-run notes (kept honest)

- The v0.7.6 images had been built and tagged correctly; only the release
  record and the script's image-wait were broken.
- The deployment was completed manually: release created by hand, preflight
  OK, `helm upgrade` to revision 13, rollouts clean, `/version.json` 0.7.6,
  all 24 sources within their freshness budgets, and the `timeZone: UTC`
  pin visible on the live CronJobs.
- Next time: `release-ship.sh` runs the whole tail end unaided.
