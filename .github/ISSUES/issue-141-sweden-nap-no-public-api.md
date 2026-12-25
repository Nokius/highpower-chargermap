# Issue 141 — Sweden: the NAP has no public API; data can only be pulled from the NAP itself

> **GitHub:** #215 (scrubbed)
> **Status:** resolved 2026-12-25 — the Swedish register turned out to be NOBIL's (the Energimyndigheten developer page points at NOBIL), so real data is available after all: see issue-142 (se-nobil) which replaces the old test-data feed
> **Area:** SE data source, upstream outreach
> **Date:** 2026-12-25

## Trigger

Eco-Movement's reply (2026-12-25) to the pending data-quality exchange:

> "We do not yet have an API and endpoint for the Swedish NAP.
>  Information can be collected from the NAP itself."

This confirms the suspicion behind issue-097: the dataset we run is not
the production register, and there is no public endpoint to switch to.

## What we found (probes, 2026-12-25)

**trafficdata.se CKAN (reachable from here):**
- `package_search?q=AFIR` → exactly 1 result: `Public charging
  infrastructure - (DATEX II, AFIR) from Eco-Movement`, whose single
  resource is labelled **"TEST - Eco-Movement Charging infrastructure
  data - Static"** (application/xml), URL
  `https://api.eco-movement.com/api/nap/datexii/locations?token=…`
  (token public in the catalogue; rotates; we resolve it per refresh and
  store no copy).
- `q=charging` → the same package plus unrelated items (NOBIL link page,
  three city tolling fees, TomTom). **No other AFIR/charging dataset
  exists in the catalogue.**
- `q=ladd` → 0 results.

**Official NAP/AFIR portals (unreachable from this environment):**
- `laddinfrastruktur.energimyndigheten.se` → 000 (DNS/TLS), every probed
  subpath
- `afir-portal.ec.europa.eu`, `nap2nap.eu` (+ www variants) → 000

So the production endpoint's URL/shape could not be established from here;
the catalogue evidence alone already answers the question: the only
machine-readable SE data in the official catalogue IS the test snapshot.

## Probed: trafikverket.se "Datex II — trafikinformation väg i realtid" (2026-12-25)

Suggested as a possible data path. It is **not** it:

- The docs (data.trafikverket.se/documentation/datacache/data-model, read in a
  real browser — the pages are a JS SPA) list the complete object-type
  catalogue of the feed at `api.trafikinfo.trafikverket.se/v2` (POST JSON):
  **road** (RoadData, PavementData, RoadCondition, TravelTime, TrafficFlow,
  Situation, Parking, cameras…), **rail** (TrainPosition, RailwayEvent, …).
  **No energy-infrastructure / charging object type exists in the catalogue.**
- Live sample: the endpoint answers (auth-free read, POST-only; an unlisted
  `ChargingPoint` type is not even a recognised request member) — the feed is
  pure road/rail traffic information.
- Context on the same index page: the three platforms are API, Datex II and
  Lastkajen (bulk packages). None of them is the AFIR NAP. The "charging
  station" hit in the page bundle is a Font Awesome icon name, not a dataset.

So: Trafikverket runs road-traffic Datex II; the AFIR NAP (the charging
register) is a separate system operated by Eco-Movement, and — per their
reply — it has no API/endpoint yet. The link resolves to the wrong feed;
nothing to implement from it.

## Probed: dataportal.se (2026-12-25)

Also checked, per user suggestion. dataportal.se is the **national open-data
catalog** (Digg/PTS "Sveriges Dataportal") — an *aggregator of metadata* from
Swedish public bodies, not a data source in itself. Searching it for
charging data returns only **municipal** "Laddstationer/Laddstolpar" sets
(Malmö, Huddinge, Tomelilla, Gävle, Ystad, Umeå …) plus national
*statistics* (counts per 1000 EVs, "supersnabbladdare antal") — each a
small local CSV/geo shapefile published by one town. **None of it is the
national AFIR NAP register**, and the catalogue's own "Laddstationer" hit
links back to Energimyndigheten's register page (the same NAP that has no
public endpoint). So dataportal.se doesn't give us the national dataset
either; it would at best be a patchwork of municipal snapshots. Consistent
with Eco-Movement's answer — the NAP data must come from the NAP operator.

## Status / implication

- The /sources "test data" note (issue-097) stays — it is now confirmed
  upstream, not just our read of the catalogue label.
- No provider change is possible without the operator's cooperation: the
  production NAP data sits behind the NAP front end (Eco-Movement operates
  it for Trafikverket), which "has no API yet."
- **Next step (maintainer):** ask Eco-Movement for either the production
  endpoint (once it exists) or a periodic data delivery for the Swedish
  NAP — the same relationship that already gives us the DK/BE NAP tokens
  (see API_KEYS.md). Log the answer here and close, or convert to an
  implementation task if an endpoint/key is handed over.

## Do NOT

- Do not add a second SE provider speculatively (AGENTS.md: a country
  source is a product decision; research is fine, wiring is not).
- Do not remove the "test data" note just because the feed is our only
  SE data — the note is about data quality, not availability.
