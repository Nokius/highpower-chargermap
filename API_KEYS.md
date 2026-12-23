# API keys / tokens — what unlocks the remaining countries

The app runs on **keyless open data** for 15 countries (CH, FI, NL, BE, IE,
FR, PL, LT, DE, SE, CY, PT, GR, MT, and AT). Every credential is read from
the **environment, never from the repo** (see the secrets rule in
`AGENTS.md`): a key is supplied by the deployment (`.env` for local /
compose, a k8s Secret via Helm `sync.envFrom`, or CI secrets) and the code
only ever sees the variable name. If a required key is absent, that provider
fails cleanly and the last good cache is served — the app never hard-codes
a fallback credential.

| Country | What it needs | Where to get it | Env var | If unset |
|---|---|---|---|---|
| 🇦🇹 Austria | `apikey` header for the ladestellen.at XLSX export (origin-gated; also sends `Referer: https://www.ladestellen.at/`) | the key the site's own front-end uses, or your own from `admin.ladestellen.at` | `AT_LADESTELLEN_API_KEY` | AT serves its last good cache |
| 🇩🇰 Denmark | Transport Agency SSO/OAuth bearer | du-portal (`distribution.dataudveksler.app.vd.dk`), client `adeba8df-…`; the data endpoint `nap-dk.eco-movement.com/datex2/v1/locations` needs the resulting bearer | `DK_DISTRIBUTION_TOKEN` | — (not wired yet) |

> The DK "public overview" the portal advertises is not actually public —
> the metadata is, the data is not.

## Supplying the key (no value ever lands in the repo)

- **Local runs** (`npm start`, dev server) — put `AT_LADESTELLEN_API_KEY=…`
  in a git-ignored `.env` at the repo root (auto-loaded by `app/env.js`).
- **Docker Compose** — compose interpolates the variable for the `sync-at`
  worker from that same local `.env` (or your shell).
- **Single container** (deployed image) — the container has no `.env`, so
  pass the key at run time: `docker run -e AT_LADESTELLEN_API_KEY=…` (or
  `--env-file` pointing at a secret file on the host).
- **Helm (Kubernetes)** — create a Secret and reference it, e.g.
  `helm upgrade --set-json sync.envFrom='[{"secretRef":"chargemap-at"}]'`,
  or add a single entry under `sync.env`. Do **not** paste the value into
  `values.yaml`.
- **CI** — reference it from the `secrets` context only.

## Deliberately not using keys for (already live, keyless)


## Deliberately not using keys for (already live, keyless)

- **CH, FI, NL, BE, IE** — OCPI / AFIR open data (live).
- **FR, PL, LT** — national registers / publications, no auth (live).
- **DE** — Bundesnetzagentur Ladesäulenregister, a public CSV link published on
  the download page (live). No key, no subscription.
- **SE** — TrafficData.SE CKAN catalogue resolves the live Eco-Movement DATEX II
  resource; the URL's `token=…` is part of the *public* resource and rotates,
  so it is re-resolved every refresh. No account. (live)
- **CY** — Traffic4Cyprus XML, public. (live)
- **PT** — Mobi.e MOBI.Data (NAP) `stations.json`, public. (live)
- **GR** — Μ.Υ.Φ.Α.Η. register on data.gov.gr; the CKAN resource URL is a
  time-signed blob, re-resolved each refresh. No account. (live)
- **MT** — REWS "Charge My Ride" register (Google My Maps KML), public. (live;
  0 ≥300 kW for now)
- **SI (Slovenia)** — keyless source *exists* (nap.si / Prometej IDACS, DATEX
  II) but its data URL is geo-restricted / behind a login; not wired yet.

## Not covered

- **DK** — blocked behind SSO (see table).
- **SK (Slovakia)** — no keyless feed found (nap.si is Slovenia, not Slovakia).
- **chargecloud** — dropped as a source (redundant once the national registers
  are in place; see CHANGELOG).
