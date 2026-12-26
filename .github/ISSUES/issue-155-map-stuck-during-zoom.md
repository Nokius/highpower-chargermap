# Issue 155 — Map stuck on badges/clusters while zooming in (dev)

**GitHub:** #233
**Status:** fixed on dev — chunked disc build + cluster lone-marker add path
**Found:** 2026-12-26, while verifying the issue-153 viewport culling on the dev map.

## Symptom
Zooming in, the map sits on the **previous** stage (badges at low zoom, or the
discs from one zoom up) for ~1 s after the zoom finishes, then snaps. Reads as
"the badges/clusters are stuck" and, at the badge→disc jump, as a brief blank
map.

## Root cause (measured, not guessed)
The stage *decision* is correct — every transition lands on the right stage at
rest (verified). The problem is the **transition cost**:
- The disc stage at a wide low zoom holds **~1,000 icons** (each a `divIcon`
  with a favicon `<img>`). The culling added by issue-153 computed the full
  in-viewport set and inserted **all of them in one synchronous pass** at
  `zoomend`. That is a ~1 s main-thread block (measured 1,074 ms for the
  5→7→9 jump headless; far longer on a phone), during which the old stage is
  already cleared but the new one isn't drawn → the map looks frozen/blank.
- Audit (NOT a code change): the cluster stage was checked for the same
  class of bug — a lone-charger disc added outside its layer group would be
  orphaned at the next `clearAll()`. It is already added *through* the group
  (`clusterLayer.addLayer`), so it is correctly torn down on every stage
  change; verified by zoom/pan cycling in the browser. No change needed.

## Fix
**Chunked disc build.** The first 150 icons are inserted synchronously — in
the same frame the old stage clears, so there is never a blank map. The
remainder streams in over `requestAnimationFrame` (150/frame). A generation
counter (`_discGen`) means a pan or the final `zoomend` reconciliation that
re-enters `showDiscs` mid-stream just bumps the generation and the stale pump
stops on its next frame — no holes, no double-adds (`adds` is computed from
real layer state, so it's idempotent). The cluster path needed no change (see
audit above).

## Verified (real Chromium, 14k dataset, the exact user gestures)
- Every badge→cluster→disc transition lands on the **correct** stage at rest;
  no stage lingers one zoom behind.
- Animated pans at disc zoom: markers enter/leave correctly, count stays
  bounded, no stuck badges.
- The badge→disc jump no longer has a visible blank/blank-then-snap window
  (first chunk is synchronous).
- node 128/128 · chart · UI smoke 4/4 · zero page errors.
