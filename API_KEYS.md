# API keys / tokens — what unlocks the remaining countries

The app runs on **open-data registers** for 20 countries (DE, AT, FR, NL, BE,
DK, NO, ES, PT, GR, FI, IE, LT, PL, SE, CY, MT + CH, GB, plus Türkiye via the
EPDK register). Five of those (AT, BE, DK, GB, NO) use an API that needs a
credential; every credential is read from the
**environment, never from the repo** (see the secrets rule in
`AGENTS.md`): a key is supplied by the deployment (`.env` for local /
compose, a k8s Secret via Helm `sync.envFrom`, or CI secrets) and the code
only ever sees the variable name. If a required credential is absent, that
provider fails cleanly and the last good cache is served — the app never
hard-codes a fallback credential.

The operator's credential register — which key, which issuer, where its value
lives, when it was last rotated — is `SECRETS.md` at the repo root (git-ignored,
local-only; references variables, never values).

| Country | What it needs | Where to get it | Env var | If unset |
|---|---|---|---|---|
| 🇬🇧 United Kingdom | `Authorization: Token …` for the Eco-Movement PCPR (`open-chargepoints.com`, OCPI 2.2, bulk `/locations` once a day). **Each token is scoped to one charge-point operator** — it unlocks that CPO's fleet only (verified: the IONITY token serves 94 IONITY sites). The IONITY token ships with the deployment; further fleets are added by adding tokens. | contact Eco-Movement (`support@eco-movement.com` / your representative) for a token **per CPO** | `GB_ECO_MOVEMENT_TOKENS` (JSON list, one `{label, token}` per CPO) or `GB_ECO_MOVEMENT_TOKEN` for a single one | the configured fleets contribute no markers; the MFG feed and the rest run normally |
| 🇬🇧 United Kingdom (MFG) | **nothing** — MFG EV Power publishes its network openly (`opendata.motorfuelgroup.net`, OCPI 2.2) as a second GB provider (issue-067). Listed here so the "needs a key" story stays complete. | — | — | always works |
| 🇬🇧 United Kingdom (Fastned) | a **custom auth header** — Fastned issues a header name and its value (AWS API Gateway custom authorizer, not a Bearer token); the request carries `<key>: <value>` (e.g. `X-API-Key: …`) on `uk-public.api.fastned.nl/uk-public/ocpi/cpo/2.2.1` (`GET /locations`, paginated). Third GB provider (issue-069); feeds the UK half of the existing **Fastned** CPO (NL half comes from NDW). | Fastned (the header pair is held by the maintainer; supplied out-of-band) | `GB_FASTNED_HEADER_KEY` (header name) + `GB_FASTNED_HEADER_VALUE` (the secret) | the source contributes no markers; the other UK sources run normally |
| 🇬🇧 United Kingdom (Be.EV) | **nothing** — Be.EV's network is published openly through Fuuse's open-data proxy (`api.fuuse.io/opendata/…/location`, OCPI 2.2) as a fourth GB provider (issue-070). Listed here so the "needs a key" story stays complete. | — | — | always works |
| 🇬🇧 United Kingdom (Osprey) | the issued **username + password** (both secret, never the repo) — sent as HTTP Basic on Osprey's own OCPI 2.2.1 API. The gateway is two-tiered: the base URL `…/portal/backend/opendata/ocpi221` accepts the pair and serves the whole dataset as a bulk export; only the `/locations` sub-path wants a Bearer token (not needed — the base URL is the data path). Exactly the CPO's documented curl: `curl …/ocpi221 -u user:pass` (issue-073). | Osprey Charging (the pair is held by the maintainer; supplied out-of-band) | `GB_OSPREY_USERNAME` + `GB_OSPREY_PASSWORD` (`GB_OSPREY_TOKEN` / `GB_OSPREY_TOKEN_URL` exist as the Bearer alternative, currently unused) | the source contributes no markers and the /sources row says exactly what to set; the other UK sources run normal |
| 🇬🇧 United Kingdom (Gridserve) | a single subscription key sent as the `ec-subscription-key` header on `api.gridserve.com/ocpi/v1` (`GET /locations` → `{locations:[…], …}`, OCPI 2.2; `GET /tariffs` available but not needed for the map). Sixth GB provider (issue-140); one CPO — **Gridserve** — so no token-per-CPO scoping. Verified tokenless: the endpoint answers 401 "missing subscription key" without it. | Gridserve (the key is held by the maintainer; supplied out-of-band, doc: "Gridserve PCPR Open Data — API Developer Documentation") | `GB_GRIDSERVE_API_KEY` | the source contributes no markers and the /sources row says exactly what to set; the other UK sources run normal |
| 🇦🇹 Austria | `apikey` header for the ladestellen.at XLSX export (origin-gated; also sends `Referer: https://www.ladestellen.at/`) | the key the site's own front-end uses, or your own from `admin.ladestellen.at` | `AT_LADESTELLEN_API_KEY` | AT serves its last good cache |
| 🇳🇴 Norway | an **API key** (sent as the `apikey` request parameter) for the NOBIL national register datadump (`www.nobil.no/api/server/datadump.php`, form POST, `countrycode=NOR&format=json`). NOBIL is operated by Enova SF; the data is CC BY 4.0 (credited on the /sources page). Since Oct 2025 the NO feed is Norwegian-only (DK/FI/IS dropped). **The same key also unlocks Sweden's register** (countrycode=SWE — the Energimyndigheten developer page points at NOBIL for it), so one key covers NO + SE (issue-074, issue-142). | request a key at `info.nobil.no/api` (issued Mon/Wed/Fri) | `NO_NOBIL_API_KEY` | NO contributes no markers; the other countries run normally |
| 🇩🇰 Denmark | `Authorization: Bearer <token>` for the Eco-Movement **Danish NAP** (`nap-dk.eco-movement.com`, DATEX II v3, AFIR Energy Infrastructure profile). One token unlocks the **whole Danish register** — static sites plus each EVSE's live status and ad-hoc price, paginated in 1,000-site pages (follow the `Link: rel="next"` header). This is the direct token for the endpoint the SSO-gated du-portal used to front, so no OAuth dance is needed (issue-089-era). Free, issued on request. | email Eco-Movement (`support@eco-movement.com`) for a Danish NAP token | `DK_ECO_MOVEMENT_TOKEN` (also accepts `DK_DANISH_NAP_TOKEN`) | DK contributes no markers; the other countries run normally (last good cache served) |
| 🇧🇪 Belgium | `Authorization: Bearer <token>` for the Eco-Movement **Belgian NAP** (`nap-be.eco-movement.com`, DATEX II v3, AFIR Energy Infrastructure profile — the AFIR Article 20 register published for transportdata.be). One token unlocks the **whole Belgian register** — static sites plus each EVSE's live status and ad-hoc price, paginated in 1,000-site pages (follow the `Link: rel="next"` header; a single call returns only page 1). Free, issued on request; data CC BY 4.0. Replaces the old keyless road.io OCPI snapshot, which carried only the AC workplace chargers. | email Eco-Movement (`support@eco-movement.com`) for a Belgian NAP token | `BE_ECO_MOVEMENT_TOKEN` (also accepts `BE_NAP_TOKEN`) | BE serves its last good cache (the sources page shows the missing-token error) |

> DK and BE are both live via the direct Eco-Movement NAP tokens above — the
> SSO-gated du-portal route and the keyless road.io OCPI snapshot are no longer
> needed (the tokens reach the same / better endpoints).

## Supplying the key (no value ever lands in the repo)

The same patterns apply to both `AT_LADESTELLEN_API_KEY` and
`GB_ECO_MOVEMENT_TOKEN` (and future `…_TOKEN`/`…_API_KEY` vars):

- **Local runs** (`npm start`, dev server) — put the variable in a
  git-ignored `.env` at the repo root (auto-loaded by `app/env.js`), e.g.
  `AT_LADESTELLEN_API_KEY=…`. The UK takes a **JSON list**, one labeled
  token per operator (add CPOs as tokens arrive):
  `GB_ECO_MOVEMENT_TOKENS='[{"label":"IONITY","token":"…"},{"label":"evyve","token":"…"},{"label":"Shell Recharge","token":"…"}]'`
  — a bare `GB_ECO_MOVEMENT_TOKEN=…` still works for a single fleet.
- **Docker Compose** — compose interpolates the variable for the relevant
  `sync-*` worker from that same local `.env` (or your shell).
- **Single container** (deployed image) — the container has no `.env`, so
  pass it at run time: `docker run -e AT_LADESTELLEN_API_KEY=… -e
  GB_ECO_MOVEMENT_TOKEN=…` (or `--env-file` pointing at a secret file).
- **Helm (Kubernetes)** — create a Secret and reference it, e.g.
  `helm upgrade --set-json sync.envFrom='[{"secretRef":"chargemap-secrets"}]'`,
  or add entries under `sync.env`. Do **not** paste values into
  `values.yaml`.
- **CI** — reference it from the `secrets` context only.

## Deliberately not using keys for (already live, keyless)

- **CH, FI, NL, BE, IE** — OCPI / AFIR open data (live).
- **FR, PL, LT** — national registers / publications, no auth (live).
- **DE** — Bundesnetzagentur Ladesäulenregister, a public CSV link published on
  the download page (live). No key, no subscription.
- **SE** — TrafficData.SE CKAN catalogue resolves the live Eco-Movement DATEX II
  resource URL each refresh; no account, no stored credential. (A rotating
  fallback token that had been committed in code was removed during the
  public-secrets hardening — the catalogue is the sole URL source, and a
  catalogue failure falls back to the last good cache.) (live)
- **CY** — Traffic4Cyprus XML, public. (live)
- **PT** — Mobi.e MOBI.Data (NAP) `stations.json`, public. (live)
- **ES** — MITECO RIPREE national register on datos.gob.es; a keyless POST
  export returns the whole register as one bulk CSV (power + connector
  included). No account, no key. (live, daily tier — issue-099)
- **GR** — Μ.Υ.Φ.Α.Η. register on data.gov.gr; the CKAN resource URL is a
  time-signed blob, re-resolved each refresh. No account. (live)
- **MT** — REWS "Charge My Ride" register (Google My Maps KML), public. (live;
  0 ≥300 kW for now)
- **SI (Slovenia)** — keyless source *exists* (nap.si / Prometej IDACS, DATEX
  II) but its data URL is geo-restricted / behind a login; not wired yet.

## Not covered

- **SK (Slovakia)** — no keyless feed found (nap.si is Slovenia, not Slovakia).
- **chargecloud** — dropped as a source (redundant once the national registers
  are in place; see CHANGELOG).
