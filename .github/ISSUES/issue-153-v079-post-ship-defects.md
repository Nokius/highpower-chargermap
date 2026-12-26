# Issue 153 — v0.7.9 post-ship defects: per-line bullets in "What's new"; iOS Safari freeze at disc zoom

**GitHub:** #230
**Status:** fixed on dev — fixes below; PR for the next hotfix
**Fixes (all on dev, verified in a real Chromium incl. an iPhone device profile):**
1. `release-notes.js`: wrapped lines now fold into ONE list item per logical
   block (a block = a bullet/paragraph continuing until a blank line or the
   next marker). The v0.7.9 body renders as 5 bullets again (was ~20
   fragments). Regression test: a 3-line-wrapped bullet must yield one `<li>`.
2. iOS freeze, two root causes removed:
   - **unbounded disc stage**: `showDiscs` added EVERY matching charger
     (14k divIcon markers) whenever the zoom crossed 6→7. Now the disc stage
     is viewport-culled (bounds padded 15%): only in-view markers live in
     the DOM, and pans do delta adds/removes against a Set instead of a
     full rebuild.
   - **boot cost**: every marker's popup HTML was pre-built at boot (14k
     `popupHtml` calls). `bindPopup` now takes a function — Leaflet builds
     the content on first open; the ~0.1% of opened popups pay the cost.
   - `clearAll`/stage transitions stay cheap (Set bookkeeping), and
     mid-flight syncs cull to the destination bounds, so the 6→7 crossing
     peaks at the destination's disc count, never the full dataset.
   - Verified (Chromium, 14,416 chargers): the overview→city flight peaks
     at 43 marker nodes (was 14,416); pans stay 43; popups open; no page
     errors; desktop behaviour unchanged (default view 18 badges, zoom-out
     rebuilds cleanly). iPhone 13 profile: 38 nodes at city zoom, popup +
     panel fine, zero errors.
3. `release-ship.sh` now kicks the DAILY sync cronjobs (`0 3 * * *`) right
   after a successful upgrade — a release that changes the data shape no
   longer sits up to ~24h stale. `HPCM_NO_SYNC_KICK=1` opts out. Job names
   are DNS-1123-safe (`sync-v079-gb` — dots are illegal in k8s names).
**Found:** 2026-12-26, same day as the v0.7.9 ship. Two user-visible defects
plus one operational note.

## 1. "What's new" renders wrapped lines as separate bullets (visual)

`public/js/release-notes.js` splits the GitHub Release body on `\n` and turns
**every** non-empty line into a `<li>`. The release bodies are written as
wrapped text in CHANGELOG.md (~72 chars/line), so one logical bullet becomes
3–4 one-line bullets. The v0.7.9 body (5 bullets) renders as ~20 fragments.

**Fix:** group lines into blocks — a block starts at a bullet marker (`- `,
`* `, `+ `) or a plain line, and continues over following lines until a blank
line or the next marker. Render each block as ONE `<li>` (joined text, inline
markdown still applied). Plain-paragraph bodies render as before (each
paragraph = one item). Add a test with a multi-line-wrapped bullet: must
produce one `<li>`, not three.

## 2. iOS Safari: whole app freezes at disc zoom (user report)

Report (bsky @dern.im, 2026-12-26): *"the map is unusable on iOS — completely
locks up / freezes entire Safari for me, as soon as it's zoomed in far enough
to display individual locations. Only recovers once it crashes and reverts to
zoomed out / grouped display."*

Mechanism (to confirm in profiling): `showDiscs()` adds **every** charger
matching the filter within the *current view scope* at once — e.g. a country
focus or no filter at zoom 7+ means hundreds of `L.divIcon` markers in the
DOM simultaneously, each a 26px disc with a 20px favicon `<img
loading="lazy">`, each with a `bindPopup` closure. WebKit on iPhone has no
tile-compositor headroom for that; the main thread locks and the whole Safari
app freezes (not just the map). Cluster stage (zoom 6) is fine — hence "as
soon as it's zoomed in far enough to display individual locations".

**Fix direction (must not break desktop — regression-tested via the desktop
zoom cycle in the UI smoke):**
- viewport culling at the disc stage: only markers intersecting
  `map.getBounds().pad(0.15)` go into the DOM; on `moveend`/`zoomend` swap
  the delta (add entered, remove exited) instead of `clearAll()` + rebuild
  everything. Reuse the already-computed `markers` map; per-charger bounds
  test is a contains() call.
- cap + progressive add as a second layer if culling alone is not enough
  (chunk the adds across rAF frames).
- defer `bindPopup` content building to first click (build popupHtml lazily)
  if the closure count shows up in the profile.

Desktop must stay identical: same visuals, no flicker, same pan/zoom feel.
The UI smoke's zoom cycle is the guard; extend it to assert the marker count
in the DOM stays below a cap at deep zoom.

## 3. Operational: the dot data needed a manual sync after deploy

The helm upgrade landed at 16:20 while the daily GB sync had written
v0.7.8-format data (no `connectors_detail`) at 15:03 — so the dot display was
correctly gated OFF until the next 03:00 UTC run. A manual
`kubectl create job --from=cronjob/...-gb` fixed it in ~3 min.

**Follow-up for the release process:** `release-ship.sh` should, after a
successful upgrade, auto-trigger the sync cronjobs for the countries whose
provider code the release touched (the prepare step knows the diff) — or
minimum, print the exact commands. Prevents every future data-shape change
from sitting ~12h stale.
