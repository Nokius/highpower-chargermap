# ChargeMap

Map of **high-power DC EV chargers (dataset ≥300 kW, default view ≥400 kW)**
in Europe on an
open-source map (Leaflet + OSM tiles), built entirely from **national
open-data registers** — no API keys needed. Currently live: CH, FI, NL, BE, IE, FR, PL, LT, DE, SE, CY, PT, GR, MT, AT (15 countries; Austria via the public E-Control export on ladestellen.at). Malta's register is live but currently holds no ≥300 kW charger (its strongest DC pillar is 60 kW), so it contributes 0 markers for now. One more (DK) is blocked behind an auth token — see `API_KEYS.md`. More countries are wired in as their national access points are verified (see `DATA_SOURCES.md`).

## Features
- Map of DC fast-charging points (AC-only sites are excluded) with popup:
  name, CPO, max kW, availability, source
- Filter by CPO (checkboxes) and minimum power (slider, 300–1200 kW, default 400 —
  values ≥1000 kW are shown as MW; the dataset only contains DC chargers with a
  known power of at least 300 kW, so sliding down only shows genuinely slower DC chargers)
- Fast: the dataset is fetched at most once a day, cached in memory + on
  disk; page loads never wait on a network fetch (sample/stale cache is
  served instantly, the fresh set swaps in as soon as the daily sync lands)
- Live availability where the source provides it (CH, FI, NL, BE, AT, PT, GR); IE, LT and the rest show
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

## Run with Docker (single‑container legacy mode)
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
# or: docker compose up -d   # legacy compose that runs the monolith
```

> Note: images built before the upstream repo exists are pushed under the
> CI runner's context; once pushed to `Nokius/highpower-chargemap`, tags
> become `ghcr.io/nokius/highpower-chargemap:*`.

## Run the micro‑service stack (Docker Compose)
The repository now ships **docker‑compose.yml** that orchestrates the full
micro‑service architecture:

```yaml
services:
  redis:          # shared cache + pub/sub
  sync‑ch:        # one sync job per country (CH, FI, NL, …)
  sync‑fi:        # each runs /run‑sync.sh → loads that country only
  sync‑nl:
  ...
  api:            # lightweight Go server (exposes /api/*)
  frontend:       # Nginx serving the static UI and proxying /api/*
```

Typical workflow on a fresh host:
```bash
# 1️⃣ Build the Go API image (the Node sync image is already published)
docker compose build api

# 2️⃣ Bring the whole stack up (Redis + sync workers + API + Nginx)
#    The sync workers run once on start and then exit.
#    Schedule them with a host cron (see README section below) for daily refresh.

docker compose up -d
```

* The UI is reachable at <http://localhost>.
* `/api/chargers` returns the merged charger list (cached in Redis).
* `/api/status` shows per‑country timestamps and whether a background refresh
  is in progress.

### Scheduling daily sync jobs
The sync containers are **one‑shot** – they exit after finishing. In production
you normally trigger them once per day with a host crontab:
```cron
0 3 * * * cd /path/to/repo && docker compose run --rm sync-ch
0 3 * * * cd /path/to/repo && docker compose run --rm sync-fi
0 3 * * * cd /path/to/repo && docker compose run --rm sync-nl
# …add the other countries you have configured in docker‑compose.yml
```
Adjust the time (`0 3` = 03:00 UTC) as you wish.

## Deploy with Helm
A Helm chart (`charge‑map‑chart/`) is provided for Kubernetes deployments.
It creates:
* a Redis StatefulSet with optional persistence,
* a **CronJob** per country (configured in `values.yaml.sync.countries`),
* a Deployment for the Go API, and
* a Deployment+Service for the Nginx front‑end.

```bash
# Install/upgrade the chart (use your own namespace, release name, etc.)
helm upgrade --install chargemap ./charge-map-chart \
  --set redis.persistence.storageClass=standard \
  --set sync.schedule="0 2 * * *"   # daily at 02:00 UTC
```
Customize `values.yaml` to change the list of countries, replica counts, resource
limits, or to enable an Ingress.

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
  fr-irve.js         FR  Base nationale des IRVE (two streamed CSVs)
  pl-eipa.js         PL  UDT EIPA register
  lt-vialietuva.js   LT  data.gov.lt / ev.vialietuva.lt DATEX2 publication
  de-bundesnetz.js   DE  Bundesnetzagentur Ladesäulenregister CSV
  se-trafficdata.js  SE  TrafficData.SE CKAN → Eco-Movement DATEX-II XML
  cy-traffic4cyprus.js CY fixcyprus.cy DATEX-II XML
  pt-mobie.js        PT   Mobi.e MOBI.Data (NAP) stations.json, live status
  gr-ypfahi.js       GR   data.gov.gr CKAN → Μ.Υ.Φ.Α.Η. register, live status
  mt-rews.js         MT   REWS "Charge My Ride" register (KML; 0 ≥300 kW today)
  at-ladestellen.js  AT   E-Control register XLSX export (built-in ZIP reader)
public/               Frontend: index.html, js/app.js (Leaflet), css/
Dockerfile            node:22-alpine; npm-installs the redis client (sync workers)
api/                  tiny Go API (distroless) that reads the merged set from Redis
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
