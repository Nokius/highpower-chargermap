# Issue 036 — Document which deployment shape serves what (M4)

> **GitHub:** #95 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Severity:** info (docs gap, not a bug)
**Found:** issue-027 (QA sweep), item M4

The repo ships three deployment shapes that differ in observable behaviour:
- **Docker single-container** (docker-compose): node server serves the UI
  *and* the API; `?refresh=1` used to work here (now removed, issue-028).
- **Helm/compose with nginx + Go API**: nginx serves static files, the Go
  API (`api/main.go`) serves `/api`. The Go API never implemented the
  refresh trigger — so any ops runbook that mentions it only applies to
  the node shape.

**Fix:** a short "Deployment shapes" section in README (or DATA_SOURCES.md)
tabulating: who serves `/`, who serves `/api`, who runs the sync cron, and
which ops levers exist per shape (today: container restart = force full
sync, in both shapes).

## Shipped
New README section **"Deployment shapes"** (above the per-shape deploy
sections) with a table covering, for each of the three shapes (single
container `node app/server.js`, `docker-compose.yml`, `charge-map-chart/`):
who serves `/`, who serves `/api/*`, who runs the sync, and the force-refresh
lever (container restart / `docker compose run --rm sync-<cc>` / CronJob
re-trigger). Plus the notes that actually bite: the two different `/api/status`
shapes (and the contract test that pins the shared subset, issue-032), the
removed `?refresh=1` (issue-028), and the security headers being set on every
shape (issue-029). The README "Testing" section now also describes `npm test`.
