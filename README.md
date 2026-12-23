# HighPowerChargerMap

Map of **high-power DC EV chargers (dataset ≥300 kW, default view ≥400 kW)**
in Europe on an
open-source map (Leaflet + OSM tiles), built entirely from **national
open-data registers** — the repo itself carries no credentials (a
provider that needs one, like Austria's, reads it from the environment —
see `API_KEYS.md`). Currently live: CH, FI, NL, BE, DK, IE, FR, PL, LT, DE, SE, CY, PT, ES, GR, MT, AT, GB, NO, TR (16 EU + Switzerland, Denmark, the UK, Norway + Türkiye, Austria via the E-Control export on ladestellen.at, Denmark via the Eco-Movement Danish NAP (one Bearer token, DATEX II — it unblocks the former SSO-gated du-portal path), Belgium via the Eco-Movement Belgian NAP (one Bearer token, DATEX II — the AFIR Article 20 register, replacing the keyless road.io OCPI snapshot), Spain via the MITECO RIPREE national register on datos.gob.es (keyless daily batch export, issue-099), the UK via five feeds — the Eco-Movement PCPR (token per CPO: IONITY + evyve), MFG EV Power's keyless open feed, Fastned's own API (custom-header auth), Be.EV via the Fuuse open-data proxy, and Osprey Charging's own API (Bearer token against a username/password, pending credentials), issue-066/067/069/070/071/073 — and Norway via the NOBIL national register operated by Enova SF (API key, issue-074) — see API_KEYS.md) plus Türkiye via the EPDK national register API (Türkiye is outside the EU, so it is tracked separately from the EU set). Malta's register is live but currently holds no ≥300 kW charger (its strongest DC pillar is 60 kW), so it contributes 0 markers for now. More countries are wired in as their national access points are verified (see `DATA_SOURCES.md`).

## Features
- Map of DC fast-charging points (AC-only sites are excluded) with popup:
  name, CPO, max kW, availability, source. Each marker shows the **operator's
  own icon** (favicon, or a coloured initial-letter badge where none is
  available) so CPOs are recognisable directly on the map.
- Filter by CPO (checkboxes with the operator's logo and official brand name;
  Europe’s largest fast-charging CPOs by EVSE count form their own “Top 20 — largest by EVSE count (≥100 kW)” block
  above the alphabetical “Other operators” list, with a master **deselect-all**
  box) and
  minimum power (slider, 300–1200 kW, default 400 — values ≥1000 kW are shown
  as MW; the slider only shows its min/max labels but carries **ticks** so the
  50 kW steps are visible; the dataset only contains DC chargers with a known
  power of at least 300 kW, so sliding down only shows genuinely slower DC
  chargers)
- Fast: the dataset is refreshed on a **two-tier cadence** — live availability
  feeds every 6 h, large static registers once a day — cached in memory + on
  disk; page loads never wait on a network fetch (sample/stale cache is served
  instantly, the fresh set swaps in as soon as the sync lands). Only sources
  whose window has elapsed are re-fetched, so the heavy daily feeds are not
  re-pulled just because a live feed is fresh.
- Per-source **status & freshness** (who publishes, last fetched, last
  published, cadence, and any error in red) on the **Data sources** page and
  at `/api/status`.
- Live availability where the source provides it (CH, FI, NL, BE, AT, FR, PT, GR); IE, LT and the rest show
  registered locations (OCPI static profile)
- Footer badge: updated / updating… / cached / sample

Every source is **open data** published by the national access points
mandated under the EU AFIR regulation (or the national e-mobility platforms
where those exist). None of the credentials is stored in this repository:
they are read from the environment by the providers that need them. The full
per-country list, verified endpoints and what
is still missing lives in [`DATA_SOURCES.md`](DATA_SOURCES.md); the in-app
**Data sources** page (linked from the header) shows the same to end users.

The combined set is served from a cache bounded by `CACHE_TTL_MS` (env var,
24 h default) and persisted to `data/cache.json`; a refresh is due as soon as
**any source** is past its own tier window (live 6 h / daily 24 h) — i.e. the
live tier can trigger a refresh before the 24 h backstop. Only the due sources
are re-fetched, the rest are reused from cache. If a fetch fails, the last good
cache is served (with a warning in the logs, the UI badge, and the data-sources
page). If there is no cache yet and no live data, the app serves clearly-labelled
sample markers so the UI is always usable.

## Deployment shapes

The same code ships in three shapes that differ in **who serves what** and in
the **ops levers** available. The sections below each show how to run one;
this table is the cross-cutting summary (issue-036 / QA M4).

| | **Single container**<br>`Dockerfile` → `node app/server.js` | **Docker Compose**<br>`docker-compose.yml` (Redis + `sync-*` workers + `api` + `frontend`) | **Helm**<br>`charge-map-chart/` (Kubernetes) |
|---|---|---|---|
| Serves `/` (UI) | the Node server | Nginx (`frontend`) | Nginx (Deployment) |
| Serves `/api/*` | the Node server | Go API (`api`); Nginx proxies `/api/*` → `api:8080` | Go API (Deployment); Nginx proxies `/api/*` → `api` Service |
| Runs the sync | in-process, on the Node server's own two-tier schedule | one-shot `sync-<cc>` workers, triggered by a host cron | a CronJob per country |
| Force-refresh lever | `docker restart <ctr>` (re-runs the in-process sync on next boot) | re-run `docker compose run --rm sync-<cc>` (or let the cron do it) | re-trigger the CronJob (`kubectl create job` from it, or delete the pod) |

Notes that matter when switching shapes:

* **`/api/status` differs by shape.** The Node server returns
  `{mode, refreshing, fetchedAt, count, stats, sources{name:…}, tiers, version,
  commit, tag, buildDate, error, providers}`; the Go API returns
  `{cacheBuiltAt, countries[…], sources{CC:…}, tiers}`. The front end degrades
  gracefully to whichever it gets (missing fields → "dev" / "sample data"), and
  the shared subset is pinned by the contract test (see [Testing](#testing)) so
  neither shape can silently drop a field the UI reads.
* **The `/api/refresh` trigger does not exist in any shape** (removed in
  issue-028). In the Go shape it was never implemented; in the Node shape it is
  gone. A container restart (Node shape) or a sync re-run (Compose/Helm) is the
  only force-refresh lever, and it exists in all three.
* **Security headers** (CSP, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, `X-Content-Type-Options`) are set by **both** the Node
  server and the Go API, and again on the Nginx edge — so every shape is
  hardened regardless of which component answers a request (issue-029).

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
# -e passes the Austria register key (only credential the app can need —
# see API_KEYS.md; never bake values into images or the repo):
docker run -p 8080:8080 -e AT_LADESTELLEN_API_KEY=… ghcr.io/<owner>/highpower-chargemap:latest
```
Then open http://localhost:8080. Without the key the app still runs — AT
simply serves its last cached refresh instead of fetching a new one.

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

> The one credential the stack can need (Austria's `AT_LADESTELLEN_API_KEY`)
is interpolated by compose from your local `.env` (git-ignored) — see
> `API_KEYS.md`. Without it, `sync-at` skips the fetch and Austria serves
> its last good cache.

* The UI is reachable at <http://localhost>.
* `/api/chargers` returns the merged charger list (cached in Redis).
* `/api/status` shows per‑country timestamps and whether a background refresh
  is in progress.

### Scheduling sync jobs (two-tier cadence)
The sync containers are **one‑shot** – they exit after finishing. In production
you trigger them from a host crontab on two tiers: the **live** sources
(availability feeds — `sync-ch`, `sync-fi`, `sync-be`, `sync-ie`, `sync-pt`,
`sync-gr`, `sync-fr`) every **6 h**, and the large **static** registers once a
**day**. The same
split is built into the Helm chart (`sync.liveCountries` → `sync.liveSchedule`),
and in the single‑container mode `app/server.js` applies it automatically:
```cron
# live tier — every 6 h (03:00/09:00/15:00/21:00 UTC)
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-ch
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-fi
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-be
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-ie
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-pt
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-gr
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-fr
# static tier — once a day
0 3 * * *   cd /path/to/repo && docker compose run --rm sync-nl
0 3 * * *   cd /path/to/repo && docker compose run --rm sync-de
# …add the other countries you have configured in docker‑compose.yml
```
Adjust the times (`0 3` = 03:00 UTC) as you wish.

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
limits, or to enable an Ingress. For the two-tier refresh cadence, list the live
sources in `sync.liveCountries` (default: `CH`, `FI`, `BE`, `IE`, `PT`) to run
them on `sync.liveSchedule` (default `0 3/6 * * *`, every 6 h) instead of the
static `sync.schedule` (daily); every other country stays on the daily schedule.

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
  be-eco-nap.js      BE  Eco-Movement Belgian NAP (nap-be.eco-movement.com) DATEX II v3, Bearer token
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
  gb-eco-movement.js GB  Eco-Movement PCPR OCPI (token per CPO; owner)
  gb-mfg.js          GB  MFG EV Power open OCPI endpoint (keyless; secondary)
  gb-fastned.js      GB  Fastned UK's own OCPI API (custom-header auth; one CPO with NL)
  gb-be-ev.js        GB  Be.EV via Fuuse open-data proxy (keyless; fourth UK source)
  gb-osprey.js       GB  Osprey Charging's own OCPI API (Bearer token; fifth UK source, pending credentials)
public/               Frontend: index.html, js/app.js (Leaflet), css/
Dockerfile            node:22-alpine; npm-installs the redis client (sync workers)
api/                  tiny Go API (distroless) that reads the merged set from Redis
docker-compose.yml
DATA_SOURCES.md       every source, verified endpoints, and what's still missing
PLAN.md               Milestones + data-source research
```

## Testing
* **`/api/status` contract** (issue-032 / QA S5): `npm test` runs `node --test
  test/status-contract.mjs`, which starts the Node server and asserts the
  *shared* subset of fields the front end reads (`sources`, `tiers`, and per
  source `country`/`tier`/`fetchedAt`/`publishedAt`/`error`) is present and
  well-formed. A parallel Go test (`api/status_test.go`, run by the Go image
  build) drives the Go API's `buildStatusResponse()` through the same lens, so
  neither deployment shape can silently drop a field the UI depends on.
* **Layout:** a Playwright viewport sweep (320/375/414/480 px) asserts no
  document horizontal scroll and that the panel footer stays on one line.
  Real-device coverage and the remaining gaps (WebKit, touch, pinch-zoom,
  on-device performance) are documented in
  [`docs/mobile-test-report.md`](docs/mobile-test-report.md).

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
- Truck glyph: Font Awesome Free icon `truck`, [CC BY 4.0](https://fontawesome.com/license/free) (c) Fonticons, Inc.
- This software: MIT (see `LICENSE`, `DISCLAIMER.md`)
