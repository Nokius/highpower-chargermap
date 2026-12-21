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
tested in place). Six behaviours were compared (badges→clusters ladders,
click-to-focus, core-only mid bands); the user picked **C5** with the
constraint that **no badges appear from zoom 5 up**.

### Final spec
- **Zoom ≤ 3 (load):** one labelled badge per country — `CC` + station
  count (e.g. "DE 1.4k") at the country's centroid. Real discs are not
  rendered at this level.
- **Zoom 4:** core countries (DE, FR, PL, NL, BE, AT, CH, DK, SE, FI, ES,
  IT) become coarse count-clusters; remaining countries stay badges.
- **Zoom ≥ 5:** all countries as (finer) clusters — **zero badges**.
  Individual discs appear only inside a country entered via a badge click.
- **Badge click:** fly to that country (fitBounds, maxZoom 8) and show its
  real CPO discs; a back-chip ("← DE · All countries") returns to the
  overview. The view decision uses the *destination* zoom, so the fly
  animation can't race the zoom ladder (verified: click DE from the
  overview → 1,439 DE discs, meta "1439 of 10678 · DE").
- CPO/kW filters update badge counts, cluster contents and the meta line
  in every stage (verified: unchecking IONITY 2921 → 2837).
- Clustering uses `L.markerClusterGroup` (unpkg 1.5.3, SRI like Leaflet);
  the mockup's badge/cluster/zoom-ladder engine lives in
  `/tmp/mockup/variants/combo.js` and ports directly.
- Open detail: do clusters resolve to discs at a very deep zoom, or stay
  clusters forever (discs only via badge click)? Mockup keeps clustering
  (`disableClusteringAtZoom: 8`).
