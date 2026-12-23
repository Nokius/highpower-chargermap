# Issue 091 — Denmark: Eco-Movement Danish NAP (direct Bearer token)

**Status:** WIRED (provider + all registration points in place; first live pull
pending the token in `.env`)

## What

Denmark was the one country left blocked behind auth — the du-portal
feed's data endpoint (`nap-dk.eco-movement.com/datex2/v1/locations`)
returns 401 anonymously and the docs pointed to an SSO/OAuth bearer
(`DK_DISTRIBUTION_TOKEN`, never issued). Eco-Movement now offers a **direct
Bearer token for the Danish NAP**, which unlocks the whole register — no
OAuth dance, one token, whole country.

- **Docs:** https://developers.eco-movement.com/v5/reference/getdanishlocations
  (guide: `/v5/docs/danish-nap-api.md`)
- **Endpoint:** `GET https://nap-dk.eco-movement.com/datex2/v1/locations`
  with `Authorization: Bearer <DK_ECO_MOVEMENT_TOKEN>`
- **Format:** DATEX II v3, "AFIR Energy Infrastructure" (AEGI) profile, JSON
- **Pagination:** up to 1,000 sites/page; follow the `Link: <url>;
  rel="next"` header (or `?offset=` in steps of 1000). A single call returns
  only page 1 and looks complete — the docs stress always paginating.
- **Content:** two aligned publications per page — static
  (`aegiEnergyInfrastructureTablePublication`: site→station→refillPoint→EVSE)
  and live (`aegiEnergyInfrastructureStatusPublication`: per-EVSE status +
  ad-hoc price), matched by `idG`. Statuses: available / charging /
  outOfOrder / blocked / inoperative / unknown. 60-second server cache.
- **Tier:** live (the endpoint serves current EVSE status) — 6-hourly.

## Why this is the clean DK fix

The SSO path needed a client-credentials OAuth flow the app deliberately
avoids (no client-id/secret pair to babysit, no token refresh in the sync
worker). The direct token is a one-liner credential, identical in spirit to
`NO_NOBIL_API_KEY` and `AT_LADESTELLEN_API_KEY`, and reaches the **same
endpoint** du-portal fronts.

## What's wired

- `app/providers/dk-danish-nap.js` — the provider: token from env, Link/offset
  pagination, AEGI walk (one charger per site: max power, best status,
  connector normalisation, idG-matched status), and a **field-name map
  (`FIELDS`)** at the top. The docs' OpenAPI example only reveals the `idG`
  spine, not the leaf names (power / coordinates / operator / connector), so
  if the first pull parses sites but maps 0 chargers, `load()` logs a compact
  sample raw site — correct the map in one place, no re-guessing. Parse
  logic verified offline against a synthetic AEGI page.
- `app/merge.js` — import, `PROVIDERS["dk-danish-nap"]`, `OWNERSHIP.DK`,
  country-map comments (the "DK blocked" notes removed).
- `app/source-meta.js` — `dk-danish-nap` entry (publisher "Eco-Movement
  (Danish NAP)", tier live). /sources table regenerated (Denmark row in the
  live table; removed from the "Not live yet" table, 13→12).
- `public/index.html` — tagline `15 EU + Switzerland, UK, Norway + Türkiye`
  (Denmark is an EU member → counted in the 15, not named — issue-087
  convention). `public/js/app.js` — `COUNTRY_NAMES.DK` + the count comment
  (15 EU … = 19). `public/sources.html` — lead: 19 countries / 15 EU / 23
  sources.
- `docker-compose.yml` — `sync-dk` service (`COUNTRY: DK`,
  `DK_ECO_MOVEMENT_TOKEN` interpolated from the local `.env`).
- `charge-map-chart/values.yaml` — `DK` added to `sync.countries` and
  `sync.liveCountries` (live tier), env comment names the token.
- Go API — **no change needed**: its country list is built from Redis
  `metadata:refresh` (owner keys), so DK appears once its sync worker runs.
- `.env` — `DK_ECO_MOVEMENT_TOKEN=__FILL_IN_DK_TOKEN__` slot (git-ignored).
- `API_KEYS.md` — DK row rewritten (was "not wired yet"); intro count 17→18
  countries, 3→4 credential-gated. `DATA_SOURCES.md` — architecture tree,
  status table row (blocked → live needs token), decision-log entry, Open
  item checked off. `README.md` — coverage line (15 EU + … + Danmark, DK in
  the country list).

## To go live

1. Add the token to `.env` (replace `__FILL_IN_DK_TOKEN__`), or set
   `DK_ECO_MOVEMENT_TOKEN` in the shell / k8s Secret for the deployment.
2. Pull once (`node app/sync-country.js` with `COUNTRY=DK`, or restart the
   server). Check the log line `[dk-danish-nap] N page(s), M sites -> K chargers…`
   - `K > 0` → done; confirm the map badge + a couple of markers.
   - `K = 0` (but `M > 0`) → the provider printed a sample raw site; set the
     winning leaf names in the `FIELDS` map at the top of the provider and
     re-pull.
3. Update the /sources + DATA_SOURCES counts with the verified DK numbers.

## Deploy-time (out of repo)

The token goes in the same k8s Secret / docker `-e` as the other credentials
(`sync.envFrom`), not in the chart values.
