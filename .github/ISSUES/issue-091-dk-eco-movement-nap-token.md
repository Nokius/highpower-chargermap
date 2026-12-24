# Issue 091 — Denmark: Eco-Movement Danish NAP (direct Bearer token)

> **GitHub:** #153 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23 — token supplied, full pull verified live)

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

## Live result (2026-12-23)

The token was supplied and the first pull ran clean: **11 pages / 10,000
sites → 898 chargers mapped → 436 pass the DC ≥300 kW rule** (3 trimmed by
the new DK plausibility box). Top CPOs: Clever 212, Circle K 144, Spirii 27,
IONITY 15, Allego 13, Eviny 8, Fastned 7, Q8 6, Mercedes-Benz 2, Milence 1.
Strongest charger 600 kW; 435 of 436 carry live status. Dataset total
11,893 → **12,329**.

The AEGI leaf field names had to be corrected against a real record — the
public OpenAPI example only showed the `idG` spine. The confirmed paths
(now the accessors at the top of the provider):
- power — `aegiElectricChargingPoint.availableChargingPower[]` (watts, e.g.
  `[400000]` = 400 kW)
- dc/ac — `aegiElectricChargingPoint.currentType.value` ("dc"/"ac")
- connector — `aegiElectricChargingPoint.connector[].connectorType.value`
  (`iec62196T2COMBO` / `iec62196T2` / `chademo`)
- operator — `site.energyDistributor.afacAnOrganisation.name.values[0].value`
- site name — `site.brand.values[0].value`
- lat/lon — `site.entrance[0].locAreaLocation.coordinatesForDisplay.{latitude,longitude}`

The sample-dump-on-0-chargers fallback fired on the first pull (it mapped 0
because the power field is `availableChargingPower`, not `maxElectricPower`),
printed a raw site, and the accessors were corrected in one pass.

## Deploy-time (out of repo)

The token goes in the same k8s Secret / docker `-e` as the other credentials
(`sync.envFrom`), not in the chart values.
