# Future sources — investigated, not yet wired

Investigation notes for country feeds that are **not** in the live dataset yet.
Each entry records the source, its format, the access mechanism, and exactly
what credential/action is required to wire it. Keep this current — the cost of
re-discovering these endpoints is high.

_Last updated: 2026-12-16._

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
| Spain (ES) | keyless RIPREE register exists | bulk list lacks power/connector; detail endpoint ≈9,800 calls. Deferred. |
| CZ, HR, RO, BG, SI, HU, EE, LV*, LU, SK | no keyless national register | *LV now has one via the NAP (see above) — re-evaluate. |

---

## UK (GB) — data is legally required but the endpoint is in flux

**The good news:** the **Public Charge Point Regulations 2023** (in force
2023-11-24, enforced by OPSS on behalf of OZEV) **legally mandate** that CPOs
hold charge-point data via **OCPI** and that "certain data must be made
public". So a national dataset genuinely exists — it's just not sitting at an
easily-reachable bulk URL right now.
- Guidance page: https://www.gov.uk/guidance/regulations-public-charge-points
- The intended public source is the **National Charge Point Registry (NCPR)**:
  "A real-time view of Publicly Accessible PiV Charge Points within the UK …
  updated daily" (owner: Office for Low Emission Vehicles / OZEV).

**The problem (as of 2026-12-16):** the documented endpoint has **moved / been
relocated** and none of the old hosts are reachable from this server:
| Host | Status |
|---|---|
| `chargepoints.dft.gov.uk/api/help` (the `taxonomy_url` in CKAN metadata) | **dead — no DNS** |
| `data.gov.uk/dataset/e41d8155-...` (NCPR landing) | **404** |
| `olev.gov.uk` / `ozev.gov.uk` | **no DNS** (OLEV→OZEV rebrand dropped the domains) |
| `api.dft.gov.uk` | resolves, no chargepoint routes |
| `data.dft.gov.uk` (new DFT open-data portal) | resolves, **404 on `/`** — content not served from here |
- CKAN (`ckan.publishing.service.gov.uk`) still lists `national-charge-point-registry`
  (id `1ce239a6-d720-4305-ab52-17793fedfac3`) but with an **empty resources
  array** and the stale dead `taxonomy_url`.

**Working alternatives (fragments, not national):** local-authority open-data
portals have live charge-point datasets (Leicester, Oxford, London, Chelmsford,
Perth & Kinross, Causeway Coast…), several served as **ArcGIS/Open Data** layers
(CSV/GeoJSON/Parquet). These could seed a **partial GB** feed but are per-council,
uneven in fields (many lack max-power), and not the clean single national source.

**Verdict / to-do for a GB provider:** locate the **current NCPR endpoint**
(likely behind the new `data.dft.gov.uk` portal, which I couldn't get to serve
content from this server) — or ask OZEV for the post-migration bulk URL. Once
found, check the fields: it must carry per-connector **max power** and **DC
connector type** to satisfy our ≥300 kW filter (the NCPR historically carries
max output per connector, so it should qualify). `planning.data.gov.uk` is a
red herring (113 planning datasets, zero charger data).
