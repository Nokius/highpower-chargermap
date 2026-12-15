# ChargeMap

Map of **high-power EV chargers (≥500 kW)** in Europe — DACH first — on an
open-source map (Leaflet + OSM tiles), with data from **chargecloud.de**.

Status: **M1** — working skeleton with a sample marker. Live charger data
lands in M2 (see `PLAN.md`).

## Features (target)
- Map of ≥500 kW charging points with popup: name, CPO, max kW, availability
- Filter by CPO (checkboxes) and minimum power (slider)
- Data cached for 24 h (one fetch per day)
- Statuses from chargecloud OCPP data (Available / Charging / Faulted / …)

## Data source: chargecloud Core API

[chargecloud.dev/api/core-api](https://chargecloud.dev/api/core-api) — OAuth 2.0
bearer tokens, no public keyless access:

1. Create an **API key** in the chargecloud OS (admin console; the key has a
   *public key* and a *private key* — see the chargecloud Help Center linked in
   the docs). This is the step you need to do for the demo tenant.
2. The app then does the rest automatically:

```http
POST {base}/api/v1/oauth/token        # public key + private key + tenant → JWT
GET  {base}/api/v1/assets/locations   # sites: geo, CPO, address
GET  {base}/api/v1/assets/chargepoints# per-point status (OCPP)
GET  {base}/api/v1/assets/plugs       # max_power per point (kW)
```

All list endpoints are paginated (limit 25, `page`); the server follows pages
until a short page comes back. Servers: `https://demo.chargecloud.de`
(sandbox) and `https://api.chargecloud.dev` (production). Both are up
(health endpoint returns 200).

### Configuration (env)

| Variable | Default | Purpose |
|---|---|---|
| `CHARGECLOUD_BASE_URL` | `https://demo.chargecloud.de` | sandbox vs production |
| `CHARGECLOUD_TENANT` | — | your tenant id |
| `CHARGECLOUD_API_KEY_PUBLIC` | — | public key (OAuth username) |
| `CHARGECLOUD_API_KEY_PRIVATE` | — | private key (OAuth password) |
| `CHARGECLOUD_CONTEXT` | `apikey` | `apikey` or `user` |
| `COUNTRIES` | `DE,AT,CH` | country filter (extend later, e.g. `DE,AT,CH,FR,ES,IT,PL,NL,LU`) |
| `CACHE_TTL_MS` | `86400000` | 24 h cache |

The **≥500 kW threshold is a UI concern** (slider, default 500 kW, range
50–1000), not a data filter: the API serves every charger of the tenant and
the map lets you slide down if there's nothing high-power — useful on the
demo tenant. Locations without plug data appear as “power unknown” and are
always shown.

Without the three `CHARGECLOUD_*` credentials the app runs in **sample mode**
(marker on the map, clearly labelled) — handy for UI development. If a sync
fails, the last good cache is served (with a warning in the logs).

The token is cached until ~60 s before expiry and refreshed transparently;
the charger dataset is re-fetched at most once per `CACHE_TTL_MS` (env var,
24 h default) and persisted to `data/cache.json`.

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
app/server.js      Node.js server: static files + /api/chargers (24 h cache)
app/chargecloud.js chargecloud Core API client (OAuth token + paginated lists)
app/sync.js        env config → charger model (≥500 kW, DACH)
public/            Frontend: index.html, js/app.js (Leaflet), css/style.css
Dockerfile         node:22-alpine, no npm dependencies
docker-compose.yml
PLAN.md            Milestones + data-source research
```

## Data source
chargecloud Core API (https://chargecloud.dev/api/core-api): OAuth 2.0 bearer
token from an API key created in the chargecloud OS. Requires `CHARGECLOUD_*`
env vars (see above); falls back to sample data until then.

## Attribution & license
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors
- Charger data © chargecloud.de (displayed with attribution in the UI)
- This software: MIT (see `LICENSE`, `DISCLAIMER.md`)
