# Issue 036 — Document which deployment shape serves what (M4)

**Status:** OPEN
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
