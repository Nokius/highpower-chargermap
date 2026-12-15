# Changelog

## [0.2.3] — 2026-12-15

### Fixed
- **Belgium empty map**: road.io (the BE feed) serializes connector power as
  `max_electric_power` (snake_case, like NDW) — the BE provider only read the
  camelCase form, so every Belgian charger was `max_kw 0` and the ≥300 kW
  dataset rule dropped the whole country. Reads both spellings now (+ 3000 kW
  corrupt-value guard); **33 Belgian sites restored** (E-Flux, Van Mossel,
  Powerstation; max 500 kW)
- **Invisible CPO names**: the light CPO card lost to higher-specificity
  `#panel` rules (dark text on a dark section). Colors are now scoped with
  `#panel .cpo-card …` so the list always reads dark-on-light

### Changed
- Slider: "Min. power" → **"Power"**, maximum 1000 → **1200 kW**; the scale
  shows only the **min and max** labels (300 / 1200); values ≥1000 kW are
  shown as MW (1.05 MW, 1.2 MW) in the readout and popups
- CPO section renamed to **"Charge Point Operator (CPO)"**; the operator list
  is a light card on the dark panel so it clearly reads as a list
- Text fixes: corrected the mangled Greek data-set title on the sources page
  and a "data set set" phrase

## [0.2.2] — 2026-12-15

### Changed
- Dataset is now **DC chargers with known power ≥ 300 kW**: sites with
  “power unknown” are excluded entirely (they were the long tail of the old
  set). Result: 1,049 chargers / 0.54 MB payload (FI 342, NL 454, CH 202,
  IE 51; 321 of them ≥400 kW, the default view)
- Slider minimum lowered 400 → **300 kW** (default stays 400), scale updated,
  so users can also see the 300–399 kW DC tier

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
