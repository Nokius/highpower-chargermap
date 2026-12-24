# Issue 113 — Stale comment in sync-cronjob.yaml references the old path

> **GitHub:** #180 — mirrors this file (imported 2026-12-24).

**Status:** open (cosmetic, folds into issue 111)
**Priority:** low

`charge-map-chart/templates/sync-cronjob.yaml:34` still says "the sync
workers need node + /run-sync.sh" directly above
`command: ["node", "app/sync-country.js"]`. Misleading for the next reader
and for anyone diffing against the image layout. Fix together with the
issue-111 decision (if the wrapper is restored as the entrypoint, the
comment becomes right again).
