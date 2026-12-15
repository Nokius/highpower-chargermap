# ChargeMap

Map of **high-power EV chargers (≥500 kW)** in Europe — DACH first — on an
open-source map (Leaflet + OSM tiles), with data from **chargecloud.de**.

Status: **M1** — working skeleton with a sample marker. Live charger data
lands in M2 (see `PLAN.md`).

## Features (target)
- Map of ≥500 kW charging points with popup: name, CPO, max kW, availability
- Filter by CPO (checkboxes) and minimum power (slider)
- Data cached for 24 h (one fetch per day)
- No API key required (public OCPI endpoint of chargecloud.de)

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
app/server.js      Node.js server: static files + /api/chargers (cached)
public/            Frontend: index.html, js/app.js (Leaflet), css/style.css
Dockerfile         node:22-alpine, no npm dependencies
docker-compose.yml
PLAN.md            Milestones + data-source research
```

## Data source
chargecloud.de public OCPI endpoint (same as
[functionpointer/home-assistant-chargecloud-integration](https://github.com/functionpointer/home-assistant-chargecloud-integration)),
no authentication. Known CPO operator IDs: Maingau, SW Kiel, Rheinenergie,
Chargemaker, TNK, Mainova, CKW, WienEnergie.

## Attribution & license
- Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors
- Charger data © chargecloud.de (displayed with attribution in the UI)
- This software: MIT (see `LICENSE`, `DISCLAIMER.md`)
