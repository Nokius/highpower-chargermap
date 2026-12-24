# Issue 105 — "Near me" geolocation (feature, deferred)

> **GitHub:** #167 — mirrors this file (imported 2026-12-24).

**Status:** deferred (planned for after first deploy; not scheduled)
**Priority:** low (feature, not a defect)
**Tracked:** open — candidate for v0.8.x

## What it is

A "near me" control in the header: on tap the browser asks for the
user's location (the standard geolocation permission prompt), and the map
centers + zooms to it (or shows the nearest qualifying chargers within a
radius ring, reusing the existing slider for the power threshold).

## Why deferred

1. **Needs the mobile deploy first** — the value is 90% on the phone, and
   the phone experience is still unvalidated on real devices (issue-006).
2. **HTTPS is a hard prerequisite** (geolocation API refuses on non-secure
   origins) — i.e. it rides on the cert-manager/TLS work (2fafc9d area).
3. UX details unresolved: radius default, "no chargers nearby" empty state,
   what to do when the user denies the permission (toast + no-op).

## What a later pass needs

- location button in the static header (right of the title, consistent with
  the donate button placement decision 090-B)
- geolocation with graceful denial path (never blocks the map)
- center + zoom to user, accuracy circle if available
- optional: sort the panel list by distance when a user location is set
  (needs distance calc client-side; data already has lat/lng)
- datenschutz: disclose the geolocation prompt in §1-2 (it is end-user
  browser storage, nothing leaves the device except nothing — the coordinates
  are used locally only; state that explicitly)
- test: Playwright geolocation mock (page.context().grantPermissions)

## Linked

issue-006 (real-device validation), issue-102 (datenschutz), TLS work
