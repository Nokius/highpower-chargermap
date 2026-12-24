# Issue 104 — PWA / offline-capable map (feature, deferred)

> **GitHub:** #166 — mirrors this file (imported 2026-12-24).

**Status:** deferred (planned for after first deploy; not scheduled)
**Priority:** low (feature, not a defect)
**Tracked:** open — candidate for v0.8.x

## What it is

Make the map installable (PWA) and usable after the initial load: a
`manifest.webmanifest` + service worker that caches the shell (html/css/js,
leaflet) and the last `/api/chargers` + `/api/status` payloads. On a
revisit with no network, the map renders from the last synced dataset with
an "offline, showing data from <timestamp>" note (the freshness data is
already in the status payload).

## Why deferred

1. **The service worker interacts with the CSP** (`script-src`, cache
   handling) and with the ETag/304 + gzip layer added in 1e44ae7 — needs a
   careful pass, not a quick win.
2. **Value is tied to the dataset's "good enough to be stale" story** —
   offline shows the last sync, so the feature is only meaningful once the
   deploy exists and people actually use it on trains.
3. Not a defect: nothing is broken without it.

## What a later pass needs

- manifest + icons (192/512, already have the favicon set)
- service worker: cache-first for static shell, stale-while-revalidate for
  /api/*; versioned cache names; update flow
- offline indicator in the header (reuse the existing meta line)
- CSP review (sw registration, worker scope)
- datenschutz note unchanged (still zero cookies/trackers — sw caches are
  local device storage, document it)
- test: kill-network smoke via Playwright (offline context)

## Linked

issue-101 (CSP headers), 1e44ae7 (gzip — sw must handle encodings),
issue-102 (datenschutz disclosure)
