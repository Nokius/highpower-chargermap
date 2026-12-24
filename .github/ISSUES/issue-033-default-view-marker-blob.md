# Issue 033 — Default view is an unreadable blob of 2,917 overlapping markers (M1)

> **GitHub:** #92 — mirrors this file (imported 2026-12-24).

**Status:** DONE — C5 zoom-ladder ported into `public/js/app.js` (viewEngine)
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
- **Zoom ≤ 5 (load → region):** one labelled badge per country — **flag** +
  station count (e.g. "🇩🇪 1.4k") at the country's centroid (the flag
  replaces the ISO code; a malformed code still falls back to the code text
  — issue-038).
- **Zoom 6:** no badges — count-clusters (a station standing alone renders
  as a single disc).
- **Zoom ≥ 7:** no badges, **no clusters** — the normal individual-disc
  view (the existing `addMarker`/`applyFilters` behaviour), so the user
  is back in the app they know.
- **Individual CPO selection ⇒ discs, never clusters:** when exactly ONE
  CPO is selected, the zoom-6 cluster stage switches to the plain discs
  stage — a hand-picked operator's stations must be individually visible
  (verified: only Tesla at zoom 6 → 0 clusters, 23 discs, meta 23). With
  **two or more** CPOs selected the grid clusters return, and their counts
  cover exactly the selection (verified above).
- **Badge click:** fly to that country (fitBounds, maxZoom 8) and show its
  real CPO discs; a back-chip ("← DE · All countries") flies back to the
  app's **captured initial view** (same center/zoom as on load — verified:
  returns to the 14-badge overview). The view decision uses the
  *destination* zoom, so the fly animation can't race the zoom ladder
  (verified: click DE from the overview → 1,445 DE discs, meta
  "1445 of 10678 · DE").
- CPO/kW filters update badge counts, cluster contents and the meta line
  in every stage (verified: unchecking IONITY 2921 → 2837).
- **Clustering is self-written pixel-grid clustering** (no CDN plugin):
  stations inside the padded viewport are bucketed by 60 px screen cells at
  the current zoom; cells with >1 station render one count-disc at the
  cell centroid, singletons render as discs. Consequence: **cluster labels
  are provably correct** — they sum to exactly the stations in view
  (verified: 1752=1752 all-CPOs; 23=23 with IONITY+Tesla selected; also
  after panning). The earlier markercluster approach failed this — it
  buffered one ring beyond the viewport and chain-merged across hundreds
  of km (107 shown vs 16 in view). Re-clusters on `moveend`.
- The mockup's badge/cluster/zoom-ladder engine lives in
  `/tmp/mockup/variants/combo.js` and ports directly.

## Ported (C5) — `public/js/app.js`

The mockup engine was ported into production as the `viewEngine` object:
`build()` (capture overview, bind `zoomend`/`moveend` once) → `sync()` →
`targetView()`/`viewAt()` picks the stage; `showBadges`/`showClusters`/
`showDiscs` render it. `addMarker()` now only *registers* a marker; the
engine decides when it goes on the map. Filters and the CPO list drive the
ladder through `viewEngine.sync()`; "strongest" focus keeps the legacy
per-marker view (the engine steps aside while active); isolate clamps to the
discs stage. `watchRefresh()` rebuilds the engine on a fresh dataset.

CSP-safe: class-based sizes, `escapeHtml` on all feed-derived text, sanitized
2-letter country codes. Verified desktop + mobile: zero CSP/console/page
errors, provably-correct cluster counts at every stage, back chip restores
the overview. Committed `e7dec70`, pushed to `dev`.
