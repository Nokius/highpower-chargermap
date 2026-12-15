# Changelog

## [0.1.0] — 2026-12-15

### Added
- Project skeleton: Node.js server, static frontend, Docker setup
- Leaflet map with OSM tiles, centered on DACH
- Sample high-power charger marker (data pending M2)
- UI shell: CPO filter and min-kW slider (not yet wired to live data)
- GitHub Actions CI building and pushing the container image to GHCR
- chargecloud Core API integration: OAuth token client, paginated
  locations/chargepoints/plugs fetch, ≥500 kW DACH transform, 24 h cache
  (memory + `data/cache.json`), graceful fallback to sample data
- kW threshold moved from server filter to UI slider (50–1000 kW, default
  500) so sparse demo tenants stay explorable; “power unknown” chargers
  always shown
- README: API setup + env configuration table
- `PLAN.md` with milestones and data-source research
