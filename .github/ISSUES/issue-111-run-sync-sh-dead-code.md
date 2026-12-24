# Issue 111 — run-sync.sh is dead code (and its comment is stale)

> **GitHub:** #178 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (option B — wrapper deleted)
**Priority:** low (hygiene)

The sync fix (issue 108, #5) bypassed the wrapper: chart + compose now run
`node app/sync-country.js` directly. Nothing invokes `run-sync.sh` anymore,
yet the Dockerfile still copies + chmods it, the chart comment still says
"the sync workers need node + /run-sync.sh", and the wrapper itself still
contains the wrong path (`node app/sync-country.js` was fixed for the next
build, but if anything reverts to invoking the wrapper it is now correct —
verify).

## Fix (pick one, deliberately)

- **A (preferred):** keep the wrapper as the single entrypoint — fix the
  Dockerfile to `COPY run-sync.sh /` (root) or the wrapper's path, and have
  chart + compose call `/run-sync.sh` again. One less duplicated path, and
  future env tweaks live in one place.
- **B:** delete `run-sync.sh` from the Dockerfile entirely, drop the stale
  chart comment, update docker-compose docs.

Either way: add a test or CI check that the entrypoint the deployments use
actually exists in the built image (the original bug passed CI because
nothing exercised the path).
