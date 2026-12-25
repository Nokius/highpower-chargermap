# HighPowerChargerMap

[![Liberapay](https://img.shields.io/liberapay/receives/Nokius.svg?logo=liberapay)](https://liberapay.com/Nokius/donate)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Build & push image](https://img.shields.io/github/actions/workflow/status/Nokius/highpower-chargermap/build-image.svg?label=build)](https://github.com/Nokius/highpower-chargermap/actions)

A map of Europe's **high-power DC fast chargers** (≥ 300 kW; the default view
shows ≥ 400 kW) on an open-source base map (Leaflet + OpenStreetMap). Every
charger comes from a **national open-data register** — no scrapers, no
logins, no paid APIs. No cookies, no tracking, no analytics.

🌍 **Live site:** [hpcm.nokius.net](https://hpcm.nokius.net)

![The map — high-power DC fast chargers across Europe, each marker with its operator's logo](docs/assets/hero-map.jpg)

## At a glance

| | |
|---|---|
| **Chargers** | ~13 200 high-power DC points |
| **Countries** | 20 — 16 EU + Switzerland, Norway, the UK, Türkiye |
| **Live availability** | 8 countries refreshed every 6 h; the rest daily |
| **Data** | National registers (AFIR access points / national e-mobility platforms) |
| **Credentials in repo** | None — token-gated sources read the key from the environment |
| **License** | MIT (software); data © each national source |

## The map

- **Each marker** shows the charger name, operator (CPO), max kW,
  availability (where the source provides it), and its data source in a
  popup — with the **operator's own logo** (or a coloured initial-badge
  where there is none), so CPOs are recognisable at a glance.
- **Filter by operator** — a searchable list with each CPO's logo and brand
  name. Europe's largest fast-charging CPOs (by EVSE count) sit in a
  **"Top 20"** block above the alphabetical "Other operators" list, with a
  master deselect-all box.
- **Filter by power** — a slider from 300 to 1200 kW (default 400); values
  ≥ 1000 kW read as MW. The dataset holds only DC chargers with a known
  power ≥ 300 kW, so sliding down only reveals genuinely slower DC chargers.
- **Freshness you can check** — a **Data sources** page (linked in the
  header) and the `/api/status` endpoint report, per source, who publishes
  it, when it was last fetched and published, its cadence, and any error in
  red. A footer badge shows *updated / updating… / cached / sample*.
- **Fast by design** — the dataset is served from cache, so a page load
  never waits on a network fetch; the fresh set swaps in as soon as a
  background sync lands.
- **Heavy-duty view** — one checkbox shows only the chargers the dataset
  marks for heavy-duty transport (truck/bus pads), grouped by the CPOs that
  run them, with per-operator truck counts.

  ![The Heavy-duty CPO view — truck-only operators, map fitted to their sites](docs/assets/hdv-view.jpg)

## Covered countries

Each country is fed by **one owner source** (no duplicates). "Live" sources
refresh availability every 6 h; the large static registers refresh daily.
Full endpoints and notes: [`DATA_SOURCES.md`](DATA_SOURCES.md).

| Country | Source | Format | Refresh |
|---|---|---|---|
| 🇦🇹 Austria | E-Control Ladesäulenregister (ladestellen.at) | XLSX | daily |
| 🇧🇪 Belgium | Eco-Movement Belgian NAP — AFIR Article 20 register | DATEX II | live |
| 🇨🇭 Switzerland | ich-tanke-strom.ch (BFE / swisstopo) | OCPI | live |
| 🇨🇾 Cyprus | FixCyprus | DATEX II | daily |
| 🇩🇪 Germany | Bundesnetzagentur Ladesäulenregister | CSV | daily |
| 🇩🇰 Denmark | Eco-Movement Danish NAP (Dataudveksler) | DATEX II | live |
| 🇪🇸 Spain | MITECO RIPREE national register (datos.gob.es) | CSV | daily |
| 🇫🇮 Finland | AFIR national access point (Digitraffic) | GeoJSON | live |
| 🇫🇷 France | Base nationale des IRVE | CSV | live |
| 🇬🇧 United Kingdom | Eco-Movement PCPR (+ MFG, Fastned, Be.EV, Osprey) | OCPI | daily |
| 🇬🇷 Greece | Μ.Υ.Φ.Α.Η. national e-mobility register | OCPI | live |
| 🇮🇪 Ireland | National OCPI service (TII, data.gov.ie) | OCPI | live |
| 🇱🇹 Lithuania | data.gov.lt / ev.vialietuva.lt | DATEX II | daily |
| 🇲🇹 Malta | REWS "Charge My Ride" register | KML | daily |
| 🇳🇱 Netherlands | opendata.ndw.nu (Rijkswaterstaat) | OCPI | daily |
| 🇳🇴 Norway | NOBIL national register (Enova SF) | JSON | daily |
| 🇵🇱 Poland | UDT EIPA register | HTML | daily |
| 🇵🇹 Portugal | MOBI.Data (national access point) | JSON | live |
| 🇸🇪 Sweden | TrafficData.SE → Eco-Movement DATEX II | DATEX II | daily |
| 🇹🇷 Türkiye | EPDK national register (Şarj@TR) | JSON | daily |

> **Malta** is wired in but its register currently holds no ≥ 300 kW charger
> (its strongest DC pillar is 60 kW), so it contributes 0 markers for now.
> **The UK** pulls from five feeds (the Eco-Movement PCPR plus MFG EV Power,
> Fastned, Be.EV and Osprey Charging) that together cover its CPOs.

## How it works (in a sentence)

A sync worker pulls each country's register on its tier schedule (live = 6 h,
static = daily), merges and de-duplicates the chargers, caches the result in
memory + Redis + disk, and serves it through a tiny API. The front end is a
static page that reads the cache — so the heavy fetching never happens on a
visitor's request.

- **Two-tier cadence** — live-availability sources refresh every 6 h; large
  static registers once a day. Only sources past their own window are
  re-fetched, so a fresh live feed never forces a re-pull of a daily register.
- **Fail safe** — if a fetch fails, the last good cache is served (with a
  warning in the logs, the footer badge, and the sources page). With no
  cache and no live data at all, clearly-labelled **sample** markers keep the
  UI usable.
- **Cache** is bounded by `CACHE_TTL_MS` (env, 24 h default) and persisted to
  `data/cache.json` (git-ignored).

## Quick start

**Run the published image** (built by CI on every push to `main`, pushed to
the GitHub Container Registry):

```sh
docker login ghcr.io
docker pull ghcr.io/nokius/highpower-chargermap:latest
# -e passes the Austria register key (the one credential the app can need —
# see API_KEYS.md; never bake values into images or the repo):
docker run -p 8080:8080 -e AT_LADESTELLEN_API_KEY=… ghcr.io/nokius/highpower-chargermap:latest
```

Then open <http://localhost:8080>. Without the key the app still runs —
Austria simply serves its last cached refresh instead of fetching a new one.

**Build locally instead:**

```sh
docker build -t charge-map .
docker run -p 8080:8080 charge-map
# or, for the full micro-service stack:  docker compose up -d
```

**Run the Node server directly (dev):**

```sh
node app/server.js     # PORT env var, default 8080
```

## API

Two GET endpoints, no auth, no key — the data is public open data. Responses
are gzipped when the client sends `Accept-Encoding: gzip` (`/api/chargers`
is ~6.6 MB raw → ~1.1 MB compressed).

**`GET /api/chargers`** — the merged, de-duplicated dataset as a JSON array
(one object per DC charger ≥ 300 kW):

```json
{
  "id": "be:nap:Milence-S0040BE",
  "name": "Milence Truck Charging Station Temse",
  "cpo": "milence",
  "address": "Winninglaan 3, Temse, 9140",
  "city": "", "postal_code": "", "country": "BE",
  "lat": 51.1349, "lon": 4.1936,
  "max_kw": 1500,
  "status": "available",
  "connectors": ["ccs2", "domestich"],
  "evse_ids": ["8de78d63-…"],
  "provider": "be-eco-nap", "source": "Eco-Movement NAP (Belgium)"
}
```

`status` is one of `available`, `charging`, `unavailable`, `faulted`,
`reserved`, `unknown` (most registers publish structure only, not live
state — see the per-country tiers in `/api/status`). Reuse of the data is
governed by each source's license — see [DATA_SOURCES.md](DATA_SOURCES.md).

**`GET /api/status`** — freshness and provenance: `mode` (live / cache /
sample), `count`, `version` + `commit`, the two refresh `tiers`, and one
`sources[country]` entry per source with `publisher`, `url`, `tier`,
`fetchedAt`, `publishedAt`, `fetched`/`kept` counts, and `error` (non-null
when the last fetch failed and the cache is being served).

Both endpoints are rate-limited per IP (10 req/s on `/api`, 4 req/s on
`/api/status`; 429 when exceeded) — fetch `/api/status` to check freshness
before pulling the full dataset, and poll it on a coarse interval.

## Deployment shapes

The same code ships three ways that differ in **who serves what** and which
**ops levers** are available. The table is the cross-cutting summary; the
sections below the table show how to run each.

| | **Single container**<br>`Dockerfile` → `node app/server.js` | **Docker Compose**<br>`docker-compose.yml` | **Helm**<br>`charge-map-chart/` |
|---|---|---|---|
| Serves `/` (UI) | the Node server | Nginx (`frontend`) | Nginx (Deployment) |
| Serves `/api/*` | the Node server | Go API (`api`); Nginx proxies → `api:8080` | Go API (Deployment); Nginx proxies → `api` Service |
| Runs the sync | in-process, on the Node server's two-tier schedule | one-shot `sync-<cc>` workers, driven by a host cron | a CronJob per country |
| Force-refresh lever | `docker restart <ctr>` | re-run `docker compose run --rm sync-<cc>` (or let cron do it) | re-trigger the CronJob (`kubectl create job` from it, or delete the pod) |

Notes that matter when switching shapes:

* **`/api/status` differs by shape.** The Node server returns
  `{mode, refreshing, fetchedAt, count, stats, sources{name:…}, tiers,
  version, commit, tag, buildDate, error, providers}`; the Go API returns
  `{cacheBuiltAt, countries[…], sources{CC:…}, tiers}`. The front end
  degrades gracefully to whichever it gets, and the shared subset is pinned
  by the contract test (see [Testing](#testing)) so neither shape can
  silently drop a field the UI reads.
* **There is no `/api/refresh` in any shape** (removed in issue-028).
  Restarting the container (Node) or re-running a sync (Compose/Helm) is the
  only force-refresh lever, and it exists in all three.
* **Security headers** (CSP, `X-Frame-Options`, `Referrer-Policy`,
  `Permissions-Policy`, `X-Content-Type-Options`) are set by both the Node
  server and the Go API, and again on the Nginx edge — so every shape is
  hardened regardless of which component answers a request (issue-029).

### Scheduling sync jobs (two-tier cadence)

The Compose sync containers are **one-shot** — they exit after finishing. In
production you trigger them from a host crontab on two tiers: the **live**
sources (`sync-ch`, `sync-fi`, `sync-be`, `sync-dk`, `sync-ie`, `sync-pt`,
`sync-gr`, `sync-fr`) every **6 h**, and the large **static** registers once a
**day**. The same split is built into the Helm chart
(`sync.liveCountries` → `sync.liveSchedule`), and single-container mode applies
it automatically:

```cron
# live tier — every 6 h (03:00/09:00/15:00/21:00 UTC)
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-ch
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-fi
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-be
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-dk
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-ie
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-pt
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-gr
0 3/6 * * * cd /path/to/repo && docker compose run --rm sync-fr
# static tier — once a day
0 3 * * *   cd /path/to/repo && docker compose run --rm sync-nl
0 3 * * *   cd /path/to/repo && docker compose run --rm sync-de
# …add the other countries configured in docker-compose.yml
```

### Deploy with Helm

A chart (`charge-map-chart/`) is provided for Kubernetes. It creates a Redis
StatefulSet (optional persistence), a CronJob per country, a Deployment for the
Go API, and a Deployment + Service for the Nginx front end. A full, copy-paste
runbook — including the two-tier cadence and TLS (manual secret or in-cluster
cert-manager) — lives in [`DEPLOY.md`](DEPLOY.md).

## Testing

* **`/api/status` contract** (issue-032): `npm test` runs
  `test/status-contract.mjs`, which starts the Node server and asserts the
  *shared* subset of fields the front end reads (`sources`, `tiers`, and per
  source `country` / `tier` / `fetchedAt` / `publishedAt` / `error`) is present
  and well-formed. A parallel Go test (`api/status_test.go`, run by the Go image
  build) drives the Go API's `buildStatusResponse()` through the same lens, so
  neither deployment shape can silently drop a field the UI depends on.
* **Layout:** a Playwright viewport sweep (320/375/414/480 px) asserts no
  document horizontal scroll and that the panel footer stays on one line.
  Real-device coverage and the remaining gaps (WebKit, touch, pinch-zoom,
  on-device performance) are documented in
  [`docs/mobile-test-report.md`](docs/mobile-test-report.md).

## Repository layout

```
app/server.js         Node.js server: static files + /api (two-tier cache)
app/merge.js          provider registry, per-country ownership, dedupe, merge
app/providers/        one module per national source, each: load() -> {chargers}
  swiss-ocpi.js       CH  ich-tanke-strom.ch (BFE) OCPI, live status
  finland-afir.js     FI  Digitraffic AFIR national access point
  ndw-ocpi.js         NL  opendata.ndw.nu (Rijkswaterstaat) OCPI snapshot
  be-eco-nap.js       BE  Eco-Movement Belgian NAP, DATEX II v3, Bearer token
  dk-danish-nap.js    DK  Eco-Movement Danish NAP (Dataudveksler), DATEX II v3
  ie-tii.js           IE  TII national OCPI service (data.gov.ie)
  fr-irve.js          FR  Base nationale des IRVE (two streamed CSVs)
  pl-eipa.js          PL  UDT EIPA register
  lt-vialietuva.js    LT  data.gov.lt / ev.vialietuva.lt DATEX II
  de-bundesnetz.js    DE  Bundesnetzagentur Ladesäulenregister CSV
  se-nobil.js         SE  NOBIL national register (countrycode=SWE) — shared key with NO
  cy-traffic4cyprus.js CY fixcyprus.cy DATEX-II XML
  pt-mobie.js         PT  Mobi.e MOBI.Data (NAP) stations.json, live status
  es-ripree.js        ES  MITECO RIPREE national register (datos.gob.es)
  gr-ypfahi.js        GR  data.gov.gr CKAN -> Μ.Υ.Φ.Α.Η. register, live status
  mt-rews.js          MT  REWS "Charge My Ride" register (KML)
  at-ladestellen.js   AT  E-Control register XLSX export (built-in ZIP reader)
  gb-eco-movement.js  GB  Eco-Movement PCPR OCPI (token per CPO; owner)
  gb-mfg.js           GB  MFG EV Power open OCPI endpoint (keyless)
  gb-fastned.js       GB  Fastned's own OCPI API (custom-header auth)
  gb-be-ev.js         GB  Be.EV via Fuuse open-data proxy (keyless)
  gb-osprey.js        GB  Osprey Charging's own OCPI API (Bearer token)
  no-nobil.js         NO  NOBIL national register (Enova SF), API key
  tr-epdk.js          TR  EPDK national register (Şarj@TR)
public/               Frontend: index.html, js/app.js (Leaflet), css/
api/                  Tiny Go API (distroless) that reads the merged set from Redis
charge-map-chart/     Helm chart for Kubernetes (see DEPLOY.md)
DATA_SOURCES.md       Every source, verified endpoints, and what's still missing
```

## Data & credentials

Every source is **open data** published by the national access points mandated
under the EU AFIR regulation (or the national e-mobility platforms where those
exist). **No credential is stored in this repository** — the providers that
need one read it from the environment and fail gracefully to the last good
cache when it's unset. The per-country list, which sources are token-gated,
and how to provide a key live in [`API_KEYS.md`](API_KEYS.md) and
[`DATA_SOURCES.md`](DATA_SOURCES.md); the in-app **Data sources** page shows
the same to end users.

## Attribution & license

- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors
- Charger data © the respective national data owners (see `DATA_SOURCES.md`);
  each marker shows its source in the popup
- Truck glyph: Font Awesome Free icon `truck`, inlined as SVG in `app.js` —
  [CC BY 4.0](https://fontawesome.com/license/free) (c) Fonticons, Inc.
- CPO logos and names: trademarks of their respective operators, shown for
  identification only (`public/logos/`)
- This software: MIT (see `LICENSE`) — the license covers the code only, not
  the data it serves, which stays under each publisher's own license
