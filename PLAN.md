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
Official **chargecloud Core API** v1 (https://chargecloud.dev/api/core-api):
- Servers: `https://demo.chargecloud.de` (sandbox), `https://api.chargecloud.dev` (prod)
- Auth: OAuth 2.0 — API key (public/private, created in chargecloud OS) →
  `POST /api/v1/oauth/token` → Bearer JWT. **No public/demo credentials exist;
  key must be created in chargecloud OS (user is obtaining a demo key).**
- Endpoints used: `GET /api/v1/assets/{locations,chargepoints,plugs}` —
  paginated (limit 25, `page`), all tenant-scoped
- Mapping: locations → marker (geo/CPO/address), chargepoints → status
  (OCPP: Available/Charging/Faulted/…), plugs → max_power (kW) → ≥500 kW filter
- Verified: both servers healthy; token endpoint live; app falls back to
  sample data on auth failure; transform tested against doc-shaped fixtures

(Old idea, superseded: public OCPI endpoint on app.chargecloud.de — no key,
but only per-EVSE, no bulk list. Kept as fallback for availability if the
Core API token turns out to be restricted.)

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
- [~] **M2 (data layer) — Chargecloud Core API integration**:
      code complete (OAuth client, paginated fetch, transform, 24 h cache,
      sample-mode fallback) but **demo key not obtainable** → blocked on
      credentials. See `DATA_SOURCES.md` for the alternative path (Open
      Charge Map as primary source, free self-service key).
- [ ] **M2-alt — Open Charge Map integration** (see DATA_SOURCES.md):
      free API key → OCM as primary data source (DACH, CPO, kW, availability);
      chargecloud Core API remains as secondary when credentials appear.
- [x] **M3 — Filters**: CPO checkboxes + min-kW slider (50–1000, default
      500). kW filtering is client-side over the full tenant dataset; “power
      unknown” chargers always pass. Verify against live data.
- [ ] **M4 — Deploy**: polish README, image tags, final container.

## Open questions
1. Demo API key: pending (user obtaining). Required permissions on the key:
   `asset:locations:list`, `asset:chargepoints:list`, `asset:plugs:list`.
2. Does the demo tenant contain ≥500 kW chargers? If not, the map is empty —
   expected until production credentials.
3. CPO set: whatever the tenant's locations expose (Core API is tenant-scoped,
   so the CPO filter shows that tenant's operators).
