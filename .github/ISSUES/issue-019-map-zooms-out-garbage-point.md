# Issue 019 — Map zooms far out: one garbage point (AT @ 12.4°N 47.4°E = Saudi Arabia) drags fitBounds across the globe

> **GitHub:** #78 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Type:** data-quality → UI (Leaflet initial view)
**Severity:** high (visible on every load of the map)
**Component:** `app/merge.js`, `app/sync-country.js` (merge layer), `app/providers/at-ladestellen.js` (upstream data)

## Symptom

On load, the Leaflet map zooms so far out that all ~10,670 chargers form a
small cluster and the view stretches from the North Sea down to South
Sudan / Tanzania — most of the viewport is empty ocean/Africa.

## Root cause (investigated 2026-12-21)

The initial view is `map.fitBounds(allChargers, …)` in `public/js/app.js` —
correct behaviour. The problem is one **corrupt coordinate in the
E-Control/Austrian register**:

```
"Parkplatz Kapserkreisel" (stadtwerke, 350 kW) at 12.3983N, 47.4441E
```

12.4°N / 47.4°E is **Saudi Arabia**. It is simultaneously the **southernmost
and easternmost** point in the entire dataset, so `fitBounds` stretches the
bounds to include it and the zoom drops a full level.

Audit of all 10,670 points against generous per-country boxes:
**exactly 1 point is outside its country's plausible extent** — this one.
(Every other "far" point is legitimate: Madeira/Azores, Greek islands,
Istanbul, Cyprus.)

## Proof (Playwright, 1366×900, live data)

| dataset | settled zoom | visible tiles | marker spread |
|---|---|---|---|
| as served (garbage point in) | **3** | 20×z3 + 25×z4 | 307×346 px |
| same minus that 1 point | **4** | 25×z4 | 588×666 px |

Removing the single point zooms the map in one full level and roughly
quadruples the usable marker area (screenshots: `/tmp/zoom-final-dirty.png`,
`/tmp/zoom-final-clean.png`).

Both AT provider and the merge layer only guard `Number.isFinite()` — the
garbage values are finite, so it flows through to the served set. The map
code is not at fault (garbage in, garbage out); the fix belongs at the data
boundary.

## Fix

A **per-country plausibility box** in the merge layer (the one choke point
that covers every provider in both deployment modes):

- `merge.js`: `EUROPE_BOX` (generous [latMin, latMax, lonMin, lonMax] per
  owned country, islands & overseas territories included) + `isPlausible(c)`.
  Applied to the DC/≥300 kW data rule at every place chargers enter the
  served set. Unknown country → no opinion (point kept).
- `sync-country.js` (Helm/compose → Redis → Go API path): same predicate on
  its `good` filter, so the micro-service mode is covered too.

Verified the boxes drop only the 1 bad point (0 of the 10,669 legitimate
ones). No change to `app.js`: `fitBounds` + the `maxZoom` cap stay as they
are (with clean data the fit lands at zoom 4, well under the cap).

Note: the box also future-proofs the map — any provider that ever emits a
corrupt coordinate again will be dropped instead of zooming the world.

## Acceptance

- Served `/api/chargers` contains no point outside its country's box.
- Fresh page load settles at zoom 4 (not 3); Europe frames the view.
- No legitimate point is dropped (count drops by exactly 1: 10,670 → 10,669).
- Both deployment modes (single-container, micro-service) apply the filter.


## Resolution (DONE)

Added per-country plausibility boxes to the merge layer and routed every
data-rule filter through one helper:

- `merge.js`: `EUROPE_BOX` (generous box per owned country, incl. islands and
  overseas territories) + exported `isPlausible(c)` + `passesDataRule(c)`
  (= `max_kw >= MIN_KW && isDCCapable(c) && isPlausible(c)`). All five
  filter sites in the merge now call `passesDataRule`.
- `sync-country.js` (the Helm/compose → Redis → Go API path): same helper on
  its `good` filter, so the micro-service mode is covered too.
- No change to `app.js` — `fitBounds` (with its `maxZoom` cap) was never the
  bug; with clean data the fit lands at zoom 4.

Verified: unit-level (Saudi point rejected; Austria/Madeira/Istanbul kept),
then end-to-end — regenerating the served set through the real `mergeAll`
drops exactly 1 of 10,670 points (the "Parkplatz Kapserkreisel" at
12.4°N 47.4°E), and a fresh browser load now settles at **zoom 4** with the
Europe-correct framing (was zoom 3 with the view stretched to East Africa).

**Upstream:** the corrupt coordinate is a genuine register error — all 19 Stadtwerke Kitzbühel chargers have their lat/long swapped. Reporting it to the register owner (E-Control) is tracked in **issue-020**.
