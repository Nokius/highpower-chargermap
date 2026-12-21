# Issue 033 — Default view is an unreadable blob of 2,917 overlapping markers (M1)

**Status:** DESIGN CHOSEN (C5) — awaiting user go-ahead to implement
**Severity:** medium (first impression; the map looks broken before the user does anything)
**Found:** issue-027 (QA sweep), item M1

At the initial EU fit (`fitBounds … maxZoom: 6`) every marker disc renders
at once — at 390 px wide the map is a stack of overlapping CPO discs
(screenshot: `/tmp/qa13-map.png`). Dense on desktop, indecipherable on a
phone.

## Chosen design: C5 — country badges + two-stage clustering

Worked out as live mockups on the real app (`/tmp/mockup/`, served on
:8081; per user request the mockup shows the full map app so it can be
tested in place, with a live zoom-level chip on the map). Six behaviours
were compared (badges→clusters ladders, click-to-focus, core-only mid
bands); the user picked **C5** and refined the ladder during testing:
**badges 3–5 → clusters at 6 → discs from 7 up** (no badges, no
clusters at 7+).

### Final spec
- **Zoom ≤ 5 (load → region):** one labelled badge per country — `CC` +
  station count (e.g. "DE 1.4k") at the country's centroid.
- **Zoom 6:** no badges — count-clusters (a station standing alone renders
  as a single disc).
- **Zoom ≥ 7:** no badges, **no clusters** — the normal individual-disc
  view (the existing `addMarker`/`applyFilters` behaviour), so the user
  is back in the app they know.
- **Badge click:** fly to that country (fitBounds, maxZoom 8) and show its
  real CPO discs; a back-chip ("← DE · All countries") returns to the
  overview. The view decision uses the *destination* zoom, so the fly
  animation can't race the zoom ladder (verified: click DE from the
  overview → 1,439 DE discs, meta "1439 of 10678 · DE").
- CPO/kW filters update badge counts, cluster contents and the meta line
  in every stage (verified: unchecking IONITY 2921 → 2837).
- **Individual CPO selection ⇒ discs, never clusters:** the moment the
  user unchecks any CPO (so the selection is no longer "all"), the zoom-6
  cluster stage switches to the plain discs stage — hand-picked CPOs must
  always be individually visible (verified: uncheck IONITY+TESLA at zoom 6
  → 0 clusters, 2,837 discs; re-check All → clusters return).
- Clustering uses `L.markerClusterGroup` (unpkg 1.5.3, SRI like Leaflet);
  the mockup's badge/cluster/zoom-ladder engine lives in
  `/tmp/mockup/variants/combo.js` and ports directly.
