# Issue 033 — Default view is an unreadable blob of 2,917 overlapping markers (M1)

**Status:** OPEN
**Severity:** medium (first impression; the map looks broken before the user does anything)
**Found:** issue-027 (QA sweep), item M1

At the initial EU fit (`fitBounds … maxZoom: 6`) every marker disc renders
at once — at 390 px wide the map is a stack of overlapping CPO discs
(screenshot: `/tmp/qa13-map.png`). Dense on desktop, indecipherable on a
phone.

**Options (pick one):**
- marker clustering (Leaflet.markercluster) — CPO logos on zoom-in;
- or don't fitBounds to all stations: open at a sensible country/zoom and
  let the CPO filter do the scoping;
- or an initial "pick a country" step on mobile.
