# Issue 028 — Remove the public `?refresh=1` force-refetch trigger (S1)

> **GitHub:** #87 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Severity:** medium
**Found:** issue-027 (security & mobile QA sweep), item S1
**Fix:** `app/server.js` — the `force` parameter and the `refresh` query-param
check are gone; `scheduleRefresh()` is now always tier-driven.

## The risk

`GET /api/chargers?refresh=1` was public and called
`scheduleRefresh(true)` → `mergeAll({ maxAgeMs: 0 })`, which **re-fetches all 16
upstream sources** (AFIR, the OCPI endpoints, the ~224 MB NL snapshot, …). Any
visitor could hammer it in a loop; only the `refreshing` flag serialized the
attempts, so sustained traffic = sustained full-register load. That is both a
DoS vector against this server (a 2 GB-RAM container doing full merges) and an
upstream-abuse / terms-of-service risk toward the national registers.

In the Helm/compose deployment the Go API serves `/api` and ignores `refresh`,
so the exposure was the **node-server deployment** — which is also the
Dockerfile's `CMD`, i.e. the default single-container run.

## The change

- `scheduleRefresh(force)` → `scheduleRefresh()`; `maxAgeMs: force ? 0 : null`
  → `maxAgeMs: null` (tier-driven only: live feeds 6 h, static registers 24 h).
- The `/api/chargers` handler no longer reads the `refresh` param — it only
  schedules a sync when the cache is genuinely stale.
- Boot still kicks a sync, and a stale cache still self-heals on the next
  request, so scheduled turnover is unchanged.

**Ops trade-off (accepted):** there is no more public "force full re-fetch"
knob. To force a full sync, **restart the container** — boot always runs a sync
and an empty in-memory state makes every source due. A per-IP token-gated
override can be added later if ops needs one, but nothing in the frontend,
tests, or deploy scripts used the param (verified: no other references), so
removing it outright loses no functionality.

## Verified

- `node --check app/server.js` — clean.
- Server restarted on :8080: exactly **one** `background sync started
  (tier-driven)` line at boot; 10,669 chargers served.
- 5 consecutive `GET /api/chargers?refresh=1` → **0** additional syncs
  (the trigger is gone).
- `GET /`, `/api/status`, `/sources.html` all 200; status reads
  `mode: cache, refreshing: false`.
