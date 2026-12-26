# Future sources — investigated, not yet wired

Investigation notes for country feeds that are **not** in the live dataset yet.
Each entry records the source, its format, the access mechanism, and exactly
what credential/action is required to wire it. Keep this current — the cost of
re-discovering these endpoints is high.

_Last updated: 2026-12-17._

> **Türkiye (TR) is now live** (v0.4.1) — the EPDK national register API
> (`apigateway.epdk.gov.tr/sarjIstasyonlari/`, one keyless call, 17,000+
> stations) is wired in `app/providers/tr-epdk.js`. It adds 495 DC ≥300 kW
> chargers (300–720 kW, top CPOs: Electrip — renamed from ZES in the 2026 EPDK register — Astor, Doğuş, Trugo, Eşarj). Quirk:
> the gateway rejects a bodyless GET (400), so the provider sends a JSON `{}`
> body via raw `node:https` and backs off on 429. It no longer belongs in this
> "future" list — kept mentioned here only for provenance.

---

## Latvia (LV) — ✅ recommended next country

Two feeds on Latvia's official **National Access Point** (transportdata.gov.lv,
Drupal + React SPA, DATEX II 3.4 XML). Both CC0, both under EU RTTI
(Delegated Regulation 2022/670).

### 1. "Electric Vehicle Charging Infrastructure" (Eco-Movement B.V.) — THE one we want
- **Card:** https://www.transportdata.gov.lv/en/card/d8e419c3-1585-4666-9067-85712befd2c4
- **Publisher / owner:** Eco-Movement B.V.
- **Frequency:** Daily · **License:** CC0 · **Format:** DATEX II 3.4 XML over HTTP
- **Fields present (all we need):** site name, WGS84 lat/lon, city, postcode,
  street, **operator** (`fac:operator > fac:name > com:value`),
  **connector type** (`egi:connectorType`), **charging mode**
  (`egi:chargingMode`, `mode4DC` = DC), **max power** (`egi:maxPowerAtSocket`, in watts)
- **Parsed sample:** 241 sites → **29 with DC ≥300 kW** = 27× Elektrum Drive
  (300 kW CCS2) + 2× IONITY (350 & 400 kW).
- **Access — two tiers:**
  | File | Content | Access |
  |---|---|---|
  | `sample latvia chargepoint data_0.xml` (842 KB) | ~31% subset, geo-spread, snapshot **2025-10** | ✅ free, plain GET |
  | `latvia.xml` (2.7 MB) | complete, **daily** | 🔒 NAP SSO login |
  - **Free sample URL (works today, no auth):**
    `https://www.transportdata.gov.lv/npp-s3/sample%20latvia%20chargepoint%20data_0.xml`
    (space is URL-encoded as `%20`; returns `application/xml`)
  - **Full file:** metadata `fid=162429`, `getwithpost: true`. The download
    button triggers a **Keycloak** flow on `sso.transportdata.gov.lv`
    (realm `npp`, client `NPP-PUBLIC`, PKCE S256). Login is **email + password
    + reCAPTCHA**; new users must "Create a profile" first. **No
    client_credentials / service-account path** — a human must register once.
  - **Metadata endpoint (no auth):**
    `https://www.transportdata.gov.lv/en/api/v1/metadata/data/<card-uuid>`
    → JSON with `field_download_url[].field_file[]` (fid, size, getwithpost) and
    `field_update_datetime`.
- **DATEX parsing notes:**
  - Site = `egi:energyInfrastructureSite`; each `egi:refillPoint` = one socket.
  - DC = `<egi:chargingMode>` contains `DC` (e.g. `mode4DC`); AC = `mode3AC*`/`mode1/2`.
  - `egi:maxPowerAtSocket` is **watts** (150000 = 150 kW).
  - Connector types seen: `iec62196T2COMBO` (CCS2), `chademo`, `iec62196T2` (Type 2 AC).
  - **Operator field is nested** — read `fac:operator/fac:name/com:value`, NOT
    the site `fac:name` (that's the station label, often an internal code like
    `PLVRIXZP20_EDLV-657`). IONITY sites carry operator `IONITY`.
  - `xsi:type="egi:ElectricChargingPoint"`; external id `fac:externalIdentifier`
    (e.g. `LV*IOY*E311271`).
- **To wire (option B — full file):** user creates a NAP profile, we drive
  `latvia.xml` via the authenticated session (cookie), refresh per `API_KEYS.md`
  pattern. **Option A — sample:** zero-key, but partial + stale.

### 2. "Tesla Supercharger charging point availability" (Tesla Latvia SIA) — wrong shape
- **Card:** https://www.transportdata.gov.lv/en/card/530e4cde-efac-490b-ab0a-9d75f27a3fe9
- **Format:** DATEX II 3.4 XML **over MQTT** (push on status change), `EnergyInfrastructureStatusPublication`
- **Only real-time availability** (available/occupied/out-of-order) — **no power or
  connector data**, so it can't feed the ≥300 kW DC map. Not a candidate unless we
  later want live status badges. `field_download_url` is empty (MQTT only).

---

## Denmark (DK) — SSO-gated, needs a client secret

- **Portal:** "the data exchanger", `du-portal-ui.dataudveksler.app.vd.dk`
  (Angular SPA; a dataset is a UUID, e.g.
  `a5e6698f-00ae-4e7b-a4a4-72080ae0b3d7` = the page, not raw data).
- **Backends (from the SPA's `env.js`):**
  - distribution: `https://distribution.dataudveksler.app.vd.dk/api/`
    → **401 on every path** (`/distributions/<uuid>`, `/content`, `/download`)
  - business service: `businessservice.dataudveksler.app.vd.dk/api/` → 401
  - CMS: `strapi.dataudveksler.app.vd.dk/` (catalog; not the data)
  - public `clientId`: `adeba8df-4a85-4baa-b53b-4d8cd749bcb3`
- **OAuth (Keycloak):** `https://idp.vejdirektoratet.dk/runtime/oauth2`
  - token endpoint: `.../token.idp`
  - grant types supported: `client_credentials`, `password`, `device_code`,
    `authorization_code`, `refresh_token`, `jwt-bearer`, `saml-bearer`
  - `client_credentials` with the public clientId → **`invalid_client` — a
    client_secret is required** (not exposed publicly).
  - `device_code` works without a secret but a **human must approve** on the
    IdP pairing page → not usable for unattended sync.
- **IdP is the Danish national SSO (Ny Pass).** No keyless alternative found.
- **To wire:** obtain a `client_secret` from vejdirektoratet (or a service
  account). Then provider does `client_credentials` → token → fetch XML.
  Provider skeleton already exists: `app/providers/dk-du-portal.js` (disabled
  until `DK_CLIENT_ID`/`DK_CLIENT_SECRET` or `DK_ACCESS_TOKEN` set).

---

## Blocked / no keyless register found (revisit if they appear)

| Country | Status | Note |
|---|---|---|
| NO | 2 charging datasets on transportportal.no | detail/download endpoint not resolved yet; "NOBIL – ladestasjoner for elbiler" is the national one (see section above) |
| IT | PUN/GSE register found (83,155 points) | anon API: minimal records only; full data needs a GSE PUN account (SPID SSO). SigV4+Cognito recipe ready |
| ES | register home (mityec.gob.es / RITE) dead | ministry reorg; datos.gob.es serves 0 bytes. Re-check mitma.gob.es + datos.gob.es later |
| CZ | registr.dopravniinfo.cz = traffic only; data.cz empty | revisit after data.cz migration / check CEDA |
| BG | BGNAP = public transport only (95 datasets, 0 charging) | AFIR charging publication not surfaced |
| HR, RO, SI, HU, EE, LU, SK | no keyless national register found | as before |
| LV* | NAP feed found (241 sites) | *now has one — see above |

---

## Norway (NO) — national charging datasets exist but are not machine-readable

- **transportportal.no** is the official Norwegian NAP (Vegvesenet) for road/transport data.
  Its search API works unauthenticated:
  `POST https://transportportal.no/api/search/entities` with
  `{"query":"lade","lang":"nb","size":15}` → JSON `{hits[],page{totalElements},aggregations}`.
- The query returns exactly two charging datasets:
  1. **"NOBIL – ladestasjoner for elbiler"** (national, id
     `90c256d6-72f5-3261-ac37-250f65930df2`)
  2. "Ladestasjoner for elbiler i Stavanger" (city level)
- **Blocker:** the SPA's dataset-detail endpoint is unknown (tried
  `/api/catalog/dataset/<id>`, `/api/dataset/<id>`, `/api/organization-catalog/dataset/<id>`
  → all 404), and I could not resolve the catalog URL from the bundle. One more
  reverse-engineering pass (or a manual browser session to read the download URL)
  would unblock it. If the NOBIL dataset publishes per-connector power (typical
  for Norwegian EV data — NOBIL is the national registry), NO would slot in as a
  standard daily provider.
- No AFIR OCPI endpoint is published on the portal ("AFIR" search → 0 hits).

## Italy (IT) — national register (PUN/GSE) found; full data behind a login wall

- **PUN** (Piattaforma Unica Nazionale dei punti di ricarica) at
  `piattaformaunicanazionale.it` is GSE's **official national register** —
  **83,155 charge points** (anon `/v1/chargepoints/public/count` →
  `{"Idrs":83155}`).
- Backend: AWS API Gateway (`api.pun.piattaformaunicanazionale.it`,
  `eu-south-1`), SigV4-signed. The **anonymous** web role comes from a Cognito
  identity pool: **`eu-south-1:e3b2ab05-2046-43dd-8ed0-c0f14c69d507`**
  (in the SPA's localStorage / Amplify config).

### Working anon recipe (reproduced, 200s)
```
1. POST https://cognito-identity.eu-south-1.amazonaws.com
     x-amz-target: AWSCognitoIdentityService.GetCredentialsForIdentity
     {"IdentityId":"eu-south-1:<any-created-identity>"}   → Credentials{AccessKeyId,SecretKey,SessionToken}  (1 h)
   (a fresh identity id appears in localStorage as
    com.amplify.Cognito.eu-south-1:<pool-id>.identityId = eu-south-1:<uuid>)
2. SigV4-sign with service=execute-api, region=eu-south-1, host=
   api.pun.piattaformaunicanazionale.it; signed headers: host;x-amz-date;x-amz-security-token
3. POST /v1/chargepoints/public/map/search
     body {"search_area":{"longitude":12.496,"latitude":41.9,"range":500},
           "page":0,"size":N, "max_electric_power":{"minPower":300,"maxPower":45000}}
```
**Works** — verified: unfiltered → 83,155 total; with the 300 kW+ filter →
**51,075 total** charging points. Pagination: 3/page in the UI; max page size
unknown (test up to 100). Note: `range` is **ignored** — the API returns
nationwide results regardless, so a full crawl = `ceil(totalElements/size)`
sequential pages.

### The wall
- **Anon items are minimal:** `{_id, status, coordinates{lat,lon}, evse_id}`.
  **No power value, no CPO name, no address, no connectors** in the payload.
- `GET /v1/chargepoint/<id>` (detail) and `POST /v1/chargepoints/search`
  → **403** for the unauth role ("no identity-based policy allows
  execute-api:Invoke"). The logged-in GSE portal (CPO/PA accounts via
  `auth.gse.it` OAM SSO) presumably unlocks the rich records (the same API also
  has `/v1/chargepoints/download`, `/v1/chargepoints/reports/download`,
  `/v1/chargepoints/bulk` — clearly the CPO/admin tools).
- The embedded ArcGIS layers ("Mappa dei punti di ricarica old") hold only
  **aggregate counts per comune/provincia** (tables, no points).

### Verdict / to-do
- **Option A (keyless, partial):** crawl `map/search` with `minPower:300` →
  51k sites with coords + status, but **no power value and no CPO** → violates
  our dataset rule (known power, real CPO) → not shippable as-is. Could serve
  as a "300 kW-class" heatmap at most.
- **Option B (account):** a GSE PUN account (free CPO/PA registration on the
  site) likely unlocks detail/download with full fields → clean provider.
  Needs a human registration (SPID-like SSO) — same pattern as LV's full file.
- The SigV4+Cognito recipe above is ready to drop into a provider (`it-pun.js`)
  the moment we decide A (accept thin data) or B (credentials env vars).

## Spain (ES) — the register's home (mityec.gob.es) is dead

- `nap.transportes.gob.es` (the URL checked) is the **bus-stop / multimodal**
  NAP — 19 MB of embedded imagery, zero EV-charging content (its "AFIR"/"OCPI"
  grep hits were base64 noise). Not an EV source.
- The actual EV register **RITE** (Registro de Infraestructuras de Terminales de
  Carga, former MITYC/RIPTEE) lived on **`mityec.gob.es`** — the ministry was
  reorganised and the domain is **NXDOMAIN** (confirmed via DoH, both Google
  and Cloudflare). The register has moved to the successor ministry
  (`mitma.gob.es` / `www.transportes.gob.es`), but:
  - no charging section is linked from the ministry site (checked /ministerio,
    /movilidad-sostenible, site search — JS-rendered, nothing found)
  - the Spanish NAP **`datos.gob.es` serves 0 bytes** to curl *and* the browser
    (mid-migration, empty server) and its old CKAN API is gone.
- **Conclusion:** no keyless ES dataset reachable from this server right now.
  Re-check `mitma.gob.es` for the relocated RITE portal and `datos.gob.es`
  when it comes back. (A national RITE API has historically existed at
  `api.mityec.gob.es` — dead along with the host.)

## Czechia (CZ) — traffic registry confirmed wrong domain; portal empty

- **registr.dopravniinfo.cz** (checked at user request) is the **national
  traffic-information** registry (the traffic side of AFIR): road network
  (INSPIRE), timetables (NeTEx), OneTicket fares, DATEX II traffic events /
  cameras / weather / rest-area status, TMC/TPEG, TomTom traffic. **Zero
  charging datasets** (the only "charg" matches were OneTicket fare
  *surcharges* — bikes and dogs). Wrong AFIR domain.
- **data.cz** (general open-data portal) serves **0 bytes** from both curl and
  a real browser — dead/mid-migration; its old CKAN API 404s. The charging
  register would be there if it were published.
- **Conclusion:** no keyless CZ feed reachable. Revisit after data.cz's
  migration, or check if CEDIT/CEDA hosts a charging layer.

## Bulgaria (BG) — BGNAP is public-transport only

- `sipbg.gov.bg/bgnap/portal` has a clean REST catalog API:
  `GET /api/catalog/datasets?locale=en` → 95 datasets, all public transport
  (bus 91, trolleybus 4, tram 1, train 1, subway 1) + two parking-occupancy
  sets. `vehicle_types` field: **no EV/charging entries at all**.
- **Conclusion:** BG-NAP is the traffic NAP; no charging data. Bulgaria's
  AFIR charging publication (if any) would be elsewhere (e.g. the Ministry of
  Transport) — not surfaced on the portal.

## UK (GB) — ✅ found: the Eco-Movement PCPR (wired, awaiting a token — issue-066)

**Update 2026-12-23:** the endpoint question is answered. The UK's national
access point is operated by **Eco-Movement** as the **Public Charge Point
Register (PCPR)** — a documented OCPI 2.2 outbound API:

| | |
|---|---|
| Base URL | `https://open-chargepoints.com/api/ocpi/cpo/2.2.1/` |
| Auth | `Authorization: Token …` on every request. The token printed in the public docs is a **placeholder** (rejected); a real one is issued only via a handshake: “contact your Eco-Movement representative” (support@eco-movement.com) |
| Endpoints | `locations` (bulk, `limit`≤1000 + `offset`, plus `date_from`/`date_to`), `statuses` (real-time EVSE), `tariffs` |
| Cadence | docs recommend one full pull per day → **daily tier** |
| Schema | standard OCPI 2.2: `locations[] { id, name, address, city, postal_code, country: "GBR", coordinates {lat,lon} (strings), operator {party_id,name}, suboperator, evses[] { uid, evse_id, status, connectors[] { id, standard, max_voltage, max_amperage, max_electric_power (W) } } }` — maps 1:1 onto the NL NDW feed; `data.id` is unique per location |
| Note | there is a second Eco-Movement **Data API** (`api.eco-movement.com`, multi-country) — we use the UK-specific **PCPR** host instead |

**Status:** provider `app/providers/gb-eco-movement.js` is wired end-to-end
(merge.js, source-meta, client GB name/tagline, Helm, compose) and is
**multi-token**: `GB_ECO_MOVEMENT_TOKENS` is a JSON list of `{label, token}`
entries — one per charge-point operator (a bare `GB_ECO_MOVEMENT_TOKEN` still
works for a single fleet). Verified live: each token is scoped to its CPO
(the IONITY token serves 94 IONITY sites, 88 ≥300 kW → 88 markers). Coverage
grows per token; a bad token is skipped without failing the rest. Tokens come
from env (`.env` / compose / k8s Secret — never the repo, AGENTS.md); with
nothing set GB contributes 0 markers and everything else runs normally. **Remaining:
the user must obtain a token from Eco-Movement, then drop it in `.env`** —
verification against the live feed (counts, CPO names, map render) is the
last step.

_History (2026-12-16, superseded):_ the old NCPR
(chargepoints.dft.gov.uk) was dead and the endpoint looked “in flux” — the
PCPR above is where the national data now lives.

## Iceland (IS) — checked 2026-12: no machine-readable source exists

Investigated both leads that were pointed at the national open-data
infrastructure; both are the wrong kind of thing:

| URL | What it actually is |
|---|---|
| `island.is/en/o/digital-iceland/webservices` ("Web Service Catalog") | **X-Road government e-services** catalogue (driver's license, applications, registry lookups). Enumerated the full embedded catalogue — **zero** charging/EV/energy datasets. Not a data portal. |
| `uos.is/orka/orkuskipti/loftslags-og-orkusjodur/rafbilastyrkir` | The **EV purchase-subsidy** page (Rafbílastyrkir) of the Environment & Energy Administration — grant rules for *buying* EVs (500k→400k kr, 8M kr price cap), no infrastructure data at all. |

Also checked: there is no CKAN portal (`data.island.is` = 404/NXDOMAIN;
`opendata.is` has no DNS record), and island.is full-text search for
"hleðslustöðvar"/"charging stations" returns no dataset. Orka ehf (orka.is,
the main power company) has no EV section or API — the site is a
car-accessories retail store.

**Why it matters:** Iceland is an EEA member, so an **AFIR charging-point
register** exists in principle (Finland/SE/DE publish clean ones we already use),
but it is **not published openly** as of this check.

**Verdict / to-do:** no provider to build. Revisit if (a) Iceland publishes an
AFIR register in a keyless format (check the Samgöngustofa / UOS open-data
corners), or (b) a CPO there (e.g. Orka's charging arm) exposes a station list
we could scrape.

## Åland (AX) — checked 2026-12: ÅSUB has statistics, not station data

`asub.ax` (Ålands statistik- och utredningsbyrå, the regional
statistics & survey office) was pointed at as a possible source. It is a
**statistics bureau**, not an open-data portal:

- Its "Databaser" section (`/sv/databaser`) exposes 14 categories
  (Arbetsmarknad, Befolkning, Boende och byggande, …, **Miljö och energi**,
  Turism/transporter) — all **PXWeb statistical cubes**
  (`pxweb.asub.ax/PXWeb/pxweb/sv/Statistik/…`).
- Rendered the full "Miljö och energi" table list: electricity
  production/sales 1980–2025, waste, water supply, nature reserves, weather —
  i.e. **aggregate time series, no coordinates, no station-level rows**.
  "Transport och kommunikationer" is the same shape.
- No charging-station table, no GIS layer, no CKAN, no API for infrastructure
  exists on the site.

**Verdict / to-do:** nothing to build — and **we currently have zero Åland
stations**: the Finnish AFIR feed's westernmost points sit on the mainland
(Rauma, lon ≈ 21.47) and the island (lon ≈ 20.8–21.4, lat ≈ 60.0–60.35) is
entirely absent from it, verified in `cache.json`. If charger data ever appears
it will come from a CPO on the island or an AFIR-style register — neither
exists as a keyless feed today.
