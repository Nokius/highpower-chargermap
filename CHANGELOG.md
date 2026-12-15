# Changelog

## [0.2.1] — 2026-12-15

### Changed
- Map is now **DC fast-charging only**: AC-only sites (type 2, Schuko, …) are
  filtered out server-side (103k → ~4.8k chargers, payload 43 MB → 2.2 MB)
- Min-power slider now **400–1000 kW** (default 400) with a printed value scale
- **Non-blocking data flow**: the at-most-daily fetch runs in the background;
  page loads answer instantly from cache (or sample data on first boot) and
  swap in the fresh set once the sync finishes — no more slow first load, no
  per-page-load fetching. The browser polls a tiny status endpoint while a
  sync is in flight, never the dataset

### Fixed
- Slow app response (the 43 MB payload / 97k markers) — see DC filter above

## [0.2.0] — 2026-12-15

### Added
- Five live, keyless national open-data providers (one owner per country, no
  duplicates): CH (ich-tanke-strom.ch OCPI, live status), FI (Digitraffic
  AFIR NAP), NL (opendata.ndw.nu OCPI snapshot, ~90k sites), BE
  (transportdata.be / road.io), IE (TII national OCPI service)
- In-app **Data sources** page (`/sources.html`, linked from the header) with
  per-country source, provider and link; each marker popup also shows its source
- `DATA_SOURCES.md` now tracks every European country: live / found / blocked /
  not started, with verified endpoints and a decision log
- `API_KEYS.md` — the small list of **free** keys still to request
  (AT E-Control, DK NAP, DE BNA) and how to plug them in when they arrive
- Per-provider fallback: a failing feed re-serves its country from the last
  merged cache instead of blanking it; `NODE_OPTIONS=--max-old-space-size=4096`
  in the image for the NL parse spike

### Changed
- **Removed chargecloud** (OAuth key not obtainable; national registers cover
  its value) — deleted `app/chargecloud.js`, `app/sync.js`, all `CHARGECLOUD_*`
  env wiring; README/Dockerfile/compose rewritten around the open-data providers
- UI now covers all of Europe (map auto-fits to the data); attribution updated
  to the national registers
- Cache file now stores each charger exactly once (per-provider `retained`
  keeps only cross-refresh state, e.g. the Swiss status map)

### Fixed
- Finland “segfault”: confirmed transient machine memory pressure — full
  pipeline (Swiss + Finland → merge → 7 MB cache) verified stable; AFIR
  `/statuses/all` documented as a full snapshot (ignores `limit`)
- NL data-quality guard: ~14 of 229k connectors carry impossible power values
  (e.g. 120 MW on a 300 A plug) — clamped to "power unknown"

## [0.1.1] — 2026-12-15

### Changed
- chargecloud OAuth key not obtainable after account creation — Core API
  path blocked on credentials; added `DATA_SOURCES.md` with verified
  alternative sources and subtasks (Open Charge Map as primary candidate)
- Mode badge in UI footer (live / cached / sample) to make data state obvious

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
