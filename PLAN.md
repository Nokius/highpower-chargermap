# ChargeMap — High-Power Chargers in Europe (DACH first)

Webapp showing high-power (≥500 kW) charging points on an open-source map
(Leaflet + OSM tiles), sourced from chargecloud.de, running in Docker.

## Decisions (confirmed)
- High-power: max power **≥ 500 kW**
- Scope: **DACH first**, later all of Europe
- Backend: **Node.js**
- Data source: chargecloud.de — **no API key needed** (public OCPI endpoint,
  same as `functionpointer/home-assistant-chargecloud-integration` uses)
- Cache: fetch once per day, keep in cache
- Deploy: container image only; user handles deployment

## Data Source (researched)
```
GET https://app.chargecloud.de/emobility:ocpi/{operator_id}/app/2.0/locations/{evse_id}
```
- Per-EVSE endpoint works (that's what pychargecloud uses).
- Known operator (CPO) IDs: Maingau, SW Kiel, Rheinenergie, Chargemaker,
  TNK, Mainova, CKW, WienEnergie (from pychargecloud).
- Full per-operator location list returns HTTP 500 → **M2: find bulk list
  endpoint or alternative public source for the ≥500 kW point set.**

## Architecture
```
Browser ──▶ Docker container
              ├─ node server (app/server.js)
              │    ├─ serves static frontend (public/)
              │    └─ /api/chargers → cached JSON (1-day TTL, in-memory + file)
              └─ frontend: Leaflet + OSM tiles, markers with popup
                 (name, CPO, max kW, availability), CPO filter + kW slider
```

## Milestones
- [x] **M1 — Skeleton**: repo, Node server, Leaflet+OSM map in Docker,
      sample marker, UI shell (filter panel placeholder).
      Done: verified SRI hashes for Leaflet 1.9.4, path-traversal-safe static
      serving, zero npm dependencies.
- [ ] **M2 — Data**: resolve bulk source, fetch ≥500 kW set (DACH),
      daily cache, markers with availability in popups.
- [ ] **M3 — Filters**: CPO checkboxes + min-kW slider (UI in M1, wired in M3).
- [ ] **M4 — Deploy**: polish README, image tags, final container.

## Open questions
1. Availability per point: OCPI status (AVAILABLE/CHARGING/OUTOFORDER) from
   chargecloud — sufficient, or per-connector status wanted?
2. For M2, OK to use a second public source (e.g. Open Charge Map data) for
   the point list, with chargecloud used only for live status where possible?
3. CPO set for DACH: only the 8 known chargecloud operators, or any CPO
   running ≥500 kW chargers in DACH?
