# ChargeMap

Map of **high-power DC EV chargers (dataset ≥300 kW, default view ≥400 kW)**
in Europe on an
open-source map (Leaflet + OSM tiles), built entirely from **national
open-data registers** — no API keys needed. Currently live: CH, FI, NL, BE,
IE. More countries are wired in as their national access points are verified
(see `DATA_SOURCES.md`).

## Features
- Map of DC fast-charging points (AC-only sites are excluded) with popup:
  name, CPO, max kW, availability, source
- Filter by CPO (checkboxes) and minimum power (slider, 300–1200 kW, default 400 —
  values ≥1000 kW are shown as MW; the dataset only contains DC chargers with a
  known power of at least 300 kW, so sliding down only shows genuinely slower DC chargers)
- Fast: the dataset is fetched at most once a day, cached in memory + on
  disk; page loads never wait on a network fetch (sample/stale cache is
  served instantly, the fresh set swaps in as soon as the daily sync lands)
- Live availability where the source provides it (CH, FI, NL, BE); IE shows
  registered locations (OCPI static profile)
- Footer badge: updated / updating… / cached / sample

Every source is **keyless open data** published by the national access points
mandated under the EU AFIR regulation (or the national e-mobility platforms
where those exist). The full per-country list, verified endpoints and what
is still missing lives in [`DATA_SOURCES.md`](DATA_SOURCES.md); the in-app
**Data sources** page (linked from the header) shows the same to end users.

The combined set is re-fetched at most once per `CACHE_TTL_MS` (env var,
24 h default) and persisted to `data/cache.json`. If a fetch fails, the last
good cache is served (with a warning in the logs and the UI badge). If there
is no cache yet and no live data, the app serves clearly-labelled sample
markers so the UI is always usable.

## Run with Docker
CI (`.github/workflows/build-image.yml`) builds a container image on every
push to `main` and pushes it to GitHub Container Registry:

```
# image (see the "Build container image" run, or the Packages tab):
ghcr.io/<owner>/highpower-chargemap:latest     # newest main build
ghcr.io/<owner>/highpower-chargemap:vX.Y.Z      # tagged releases
```

```sh
docker login ghcr.io
docker pull ghcr.io/<owner>/highpower-chargemap:latest
docker run -p 8080:8080 ghcr.io/<owner>/highpower-chargemap:latest
```
Then open http://localhost:8080.

Build locally instead:
```sh
docker build -t charge-map .
docker run -p 8080:8080 charge-map
# or: docker compose up -d
```

> Note: images built before the upstream repo exists are pushed under the
> CI runner's context; once pushed to `Nokius/highpower-chargemap`, tags
> become `ghcr.io/nokius/highpower-chargemap:*`.

## Run locally (dev)
```sh
node app/server.js   # PORT env var, default 8080
```

## Layout
```
app/server.js         Node.js server: static files + /api/chargers (24 h cache)
app/merge.js          provider registry, per-country ownership, dedupe, merge
app/providers/        one module per national source, each: load() -> {chargers}
  swiss-ocpi.js      CH  ich-tanke-strom.ch (BFE) OCPI, live status
  finland-afir.js    FI  Digitraffic AFIR national access point
  ndw-ocpi.js        NL  opendata.ndw.nu (Rijkswaterstaat) OCPI snapshot
  be-roadio.js       BE  transportdata.be (Belgian NAP) OCPI snapshot
  ie-tii.js          IE  TII national OCPI service (data.gov.ie)
public/               Frontend: index.html, js/app.js (Leaflet), css/
Dockerfile            node:22-alpine, no npm dependencies
docker-compose.yml
DATA_SOURCES.md       every source, verified endpoints, and what's still missing
PLAN.md               Milestones + data-source research
```

## Data source
National open-data registers, one owner provider per country (no duplicates).
Each provider fetches its source once a day; see [`DATA_SOURCES.md`](DATA_SOURCES.md)
for the current per-country status. Sources are overridable via env vars
(`NL_NDW_BASE_URL`, `BE_ROADIO_URLS`, `IE_TII_URL`, `FI_AFIR_BASE_URL`,
`SWISS_OCPI_BASE_URL`) for mirrors or tests.

## Attribution & license
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors
- Charger data © the respective national data owners (see DATA_SOURCES.md);
  each marker shows its source in the popup
- This software: MIT (see `LICENSE`, `DISCLAIMER.md`)
