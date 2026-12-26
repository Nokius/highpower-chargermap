# Data sources

Goal: live **DC fast-charging** points across Europe (dataset ≥300 kW, default
view ≥400 kW) with CPO + power + availability, on a **two-tier refresh
cadence** (live feeds every 6 h, static registers once a day), in a
container. Power labels use MW above 1000 kW (1.05 MW, 1.2 MW, …).

Dataset rule: a site is in the dataset iff it has at least one DC connector
**and** reports a known max power ≥ **300 kW** (`MIN_KW` + `isDCCapable` in
`app/merge.js`). AC-only sites (type 2, Schuko, …) and sites with **unknown
power are excluded** — the map never shows “power unknown”. The UI slider
(300–1200, default 400; only the min and max are labelled, MW above 1000)
then only trims the
DC set. Data volume (24 providers, 2026-12-24): **13,227 chargers** in 19
countries (20 wired; MT contributes 0 — see below), ~6.6 MB raw payload
(~1.1 MB gzipped). Note: Malta (MT) is a verified-live source that currently
contributes 0 markers — the national register's strongest DC pillar is
60 kW, below the 300 kW threshold (see below).

Data flow (performance): the sync runs **in the background**; requests are
answered instantly from the in-memory cache (or sample markers on first boot)
and the browser swaps in the fresh set via a tiny status poll. No request ever
blocks on a provider fetch. **Refresh cadence is per-source (two tiers**,
defined in `app/source-meta.js`): live-availability feeds (CH, FI, BE, DK, IE, PT, GR, FR) refresh every **6 h**, the remaining registers (NL, PL, LT, DE, SE, CY, ES, MT, AT, TR, GB, NO) once a
**day** — with FR decoupled internally: its 6 h turn only re-pulls the small
status feed and re-joins it onto the last register structure; the ~131 MB
register itself is re-streamed at most once a day (issue-016). Each scheduled sync re-fetches only the sources whose tier window has
elapsed and **reuses the cached data for the rest** — so a 6-hourly live turn
over does NOT re-pull the multi-megabyte daily feeds. (The old public `?refresh=1` /
`POST /api/sync` force-refresh levers were removed in issue-028; a forced full
re-pull now happens by restarting the container or re-triggering the sync job.)
Per-source freshness — who publishes,
when we last fetched, when the publisher last published, the cadence, and any
error — is exposed at `/api/status` and rendered on the data-sources page
(`sources.html`, the “Data status & freshness” table); a failed source shows
its error in red while its last-good data keeps being served.

## Architecture

Provider layer with **one owner per country** — no two providers may serve
the same country, so duplicates are structurally impossible:

```
merge.js  (ownership + de-dup backstop + per-provider fallback)
 ├─ swiss-ocpi     CH   ich-tanke-strom.ch (BFE) OCPI + live status
 ├─ finland-afir   FI   Digitraffic AFIR national access point
 ├─ ndw-ocpi       NL   opendata.ndw.nu (Rijkswaterstaat) OCPI snapshot
 ├─ be-eco-nap     BE   Eco-Movement Belgian NAP (nap-be.eco-movement.com) DATEX II v3, Bearer token
 ├─ dk-danish-nap  DK   Eco-Movement Danish NAP (nap-dk.eco-movement.com) DATEX II v3, Bearer token
 ├─ ie-tii         IE   TII national OCPI service (data.gov.ie)
 ├─ fr-irve        FR   Base nationale des IRVE (data.gouv.fr) two CSVs
 ├─ pl-eipa        PL   UDT EIPA register (eipa.udt.gov.pl)
 ├─ lt-vialietuva  LT   data.gov.lt / ev.vialietuva.lt DATEX2 publication
 ├─ de-bundesnetz  DE   Bundesnetzagentur Ladesäulenregister CSV
 ├─ se-nobil         SE   NOBIL national register (countrycode=SWE) — same key as NO
 ├─ cy-traffic4cyprus CY fixcyprus.cy DATEX-II XML
 ├─ pt-mobie       PT   Mobi.e MOBI.Data (NAP) stations.json
 ├─ es-ripree      ES   MITECO RIPREE national register (datos.gob.es) — keyless bulk CSV
 ├─ gr-ypfahi      GR   data.gov.gr CKAN → Μ.Υ.Φ.Α.Η. register (OCPI-style)
 ├─ mt-rews        MT   REWS "Charge My Ride" pillar register (Google My Maps KML)
 ├─ at-ladestellen AT   E-Control register export (ladestellen.at XLSX)
 ├─ tr-epdk        TR   EPDK Şarj@TR register (gateway JSON)
 ├─ gb-eco-movement GB  Eco-Movement PCPR (open-chargepoints.com) OCPI, per-CPO tokens — GB owner
 ├─ gb-mfg         GB   MFG EV Power open OCPI (keyless)
 ├─ gb-fastned     GB   Fastned UK own API (custom-header auth)
 ├─ gb-be-ev       GB   Be.EV via the Fuuse open-data proxy (keyless)
 ├─ gb-osprey      GB   Osprey Charging own API (HTTP Basic)
 ├─ gb-gridserve   GB   Gridserve own API (ec-subscription-key) — sixth GB provider, key-gated
 └─ no-nobil       NO   NOBIL national register datadump (API key)
```

`OWNERSHIP` in `app/merge.js` maps each country to its owner provider; the
merge drops any point a non-owner emits in an owned country. A provider that
fails re-serves its country from the last merged cache (a failed feed never
blanks a country). Sources are URL-overridable via env vars
(`SWISS_OCPI_BASE_URL`, `FI_AFIR_BASE_URL`, `NL_NDW_BASE_URL`, `IE_TII_URL`,
`FR_IRVE_STATIC_URL`, `FR_IRVE_DYNAMIC_URL`,
`PL_EIPA_BASE_URL`, `LT_VIALIETUVA_BASE_URL`, `DE_BNETZA_PAGE_URL`,
`DE_BNETZA_CSV_URL`, `SE_TRAFFICDATA_CKAN_URL`, `CY_TRAFFIC4CYPRUS_URL`,
`PT_MOBIE_STATIONS_URL`, `GR_YPFAHI_CKAN_URL`, `MT_REWS_KML_URL`,
`AT_LADESTELLEN_BASE_URL`) for mirrors/tests; credentials are read from the
environment the same way (never from the repo — see the key policy below).

Key policy: **no credential is stored in this repository** (AGENTS.md). Five
wired countries need a credential, all read from the environment (`.env`
locally / compose, a k8s Secret via Helm `sync.envFrom` in-cluster):
`AT_LADESTELLEN_API_KEY`, `BE_ECO_MOVEMENT_TOKEN`, `DK_ECO_MOVEMENT_TOKEN`,
`NO_NOBIL_API_KEY`, and for GB the per-CPO token list
`GB_ECO_MOVEMENT_TOKENS` plus Fastned's `GB_FASTNED_HEADER_KEY`/
`GB_FASTNED_HEADER_VALUE` and Osprey's `GB_OSPREY_USERNAME`/
`GB_OSPREY_PASSWORD`. Without one, that provider fails cleanly and the last
good cache is served (e.g. GB's token-gated feeds simply contribute 0 markers
until supplied). The remaining wired sources are keyless open data (MFG and
Be.EV among them). The full per-country key table — issuer, where to get it,
env var, fallback behaviour — lives in [`API_KEYS.md`](API_KEYS.md).

## Country status

| Country | Status | Tier | Source | Endpoint(s) | Verified |
|---|---|---|---|---|---|
|---|---|---|---|---|---|
|---|---|---|---|---|
| 🇨🇭 CH | ✅ live | live (6 h) | ich-tanke-strom.ch (BFE/swisstopo) | `…/ocpi/locations?limit=1000` (Link next), `…/ocpi/status?date_from=…` | 2026-12-15: 2,548 markers, 65 ≥350 kW, max 400 kW, live status |
| 🇫🇮 FI | ✅ live | live (6 h) | AFIR NAP — Digitraffic | `https://afir.digitraffic.fi/api/charging-network/v1/locations?limit=500&cursor=…` (GeoJSON) + `/locations/statuses/all` (full snapshot; **ignores limit**) | 2026-12-15: 4,984 locations / 26,944 statuses, 1,480 ≥350 kW, max 1200 kW. (An earlier "segfault" was transient machine memory pressure; full pipeline verified stable, ~210 MB RSS.) |
| 🇳🇱 NL | ✅ live (daily) | daily | opendata.ndw.nu (NDW/Rijkswaterstaat) | `https://opendata.ndw.nu/charging_point_locations_ocpi.json.gz` — one gzip file, OCPI array, status per EVSE | 2026-12-15: 90,759 locations / 229k EVSEs, 208 ≥350 kW (Fastned 59, E-Flux 46, IONITY 21, …). Note: snake_case `max_electric_power`; ~14/229k values corrupt (guarded at 3000 kW) |
| 🇧🇪 BE | ✅ live (token set) | live (6 h) | Eco-Movement Belgian NAP (the AFIR Article 20 register for transportdata.be; Bearer token, `BE_ECO_MOVEMENT_TOKEN`, never hardcoded) | `GET https://nap-be.eco-movement.com/datex2/v1/locations?limit=1000&offset=…` with `Authorization: Bearer …`. DATEX II v3, AFIR Energy Infrastructure profile: one page = up to 1,000 sites, two aligned publications (static `aegiEnergyInfrastructureTablePublication` + live `aegiEnergyInfrastructureStatusPublication`) matched by `idG`. Follow the `Link: <url>; rel="next"` header (or step `?offset=` by 1000) — a single call returns only page 1 (~6% of BE) and looks complete. CC BY 4.0 | replaces the old road.io OCPI snapshot, which carried only the AC workplace chargers — the DC ≥300 kW rapid-charge CPOs (Allego, E-Flux, …) live in this authed register. ~16,678 sites / 17 pages / ~6 MB each. AEGI leaves confirmed for the Danish NAP of the same API family: `availableChargingPower[]` W, `currentType` dc, `connector[].connectorType.value` |
| 🇮🇪 IE | ✅ live | live (6 h) | TII OCPI service (data.gov.ie) | `https://dxp.tii.ie/ocpi/static` — OCPI CPO profile, one GET | 2026-12-15: 13 CPOs / 1,472 locations / 192 connectors ≥350 kW (max 500). Static profile → no live status (`unknown` in UI) |
| 🇩🇪 DE | ✅ live | daily | Bundesnetzagentur Ladesäulenregister (public CSV, ~56 MB) | versioned `Ladesaeulenregister_BNetzA_<date>.csv`, link scraped from the [download page](https://www.bundesnetzagentur.de/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenkarte/start.html) each run; semicolon CSV, German connector names (CCS / CHAdeMO / MCS), per-connector kW, comma decimals | 2026-12-15: 155k rows → 11,170 DC ≥300 kW, 5,748 after the coordinate backstop (strongest charger per ~11 m point) |
| 🇫🇷 FR | ✅ live | live (6 h) | Base nationale des IRVE (transport.data.gouv.fr) | rolling CSVs via `proxy.transport.data.gouv.fr/resource/consolidation-transport-irve-statique` (~131 MB: `nom_operateur`, `puissance_nominale` kW, `prise_type_combo_ccs`…) + `…/irve-dynamique` (~10 MB: `id_pdc_itinerance`, `etat_pdc`, `occupation_pdc`); joined on `id_pdc_itinerance` | 2026-12-15: 182k PDC rows → 53,888 stations, **2,281 DC ≥300 kW** (~67% carry live status). Streaming parser (a whole-file string segfaults V8 on constrained hosts); rows folded straight into station aggregates. File also carries overseas-territory + a few foreign stations — geo-filtered to European France |
| 🇵🇱 PL | ✅ live | daily | UDT EIPA register (eipa.udt.gov.pl, SPA) | index page embeds the full `pools` JSON array (coordinates, `power_range` kW, numeric connector codes 29=CCS2/30=CCS1/11=CHADEMO); targets enriched via `/ajax/pool_html/{id}` (operator, title, address, per-point kW) + `/ajax/status` (live point states). All endpoints need `X-Requested-With: XMLHttpRequest` | 2026-12-15: ~6k pools → **212 DC ≥300 kW** (GreenWay 65, ANWIM 36, ORLEN 24, IONITY 18, …), max 1.2 MW, ~190 with live availability; enrichment ≈3 s at concurrency 6, degrades gracefully per pool |
| 🇱🇹 LT | ✅ live | daily | data.gov.lt dataset 1854 → ev.vialietuva.lt | DATEX2 XML: `…/publicdata/EnergyInfrastructureTablePublication` (~23 MB: site → station (operator, lat/lon) → refillPoint → connector `connectorType` + `maxPowerAtSocket` kW) + `…/EnergyInfrastructureStatusPublication` (~3.4 MB: `isAvailable` + per-point status, keyed by station id + 1-based `connectorIndex`) | 2026-12-15: 3,712 stations / 47,642 connectors (CCS (Combo 2) / CHAdeMO / Type 2) → **85 DC ≥300 kW** (EV Infrastruktūra 23, Elektrum 12, Ignitis 10, Eldrive 10, Enefit 9, …), max 500 kW, live status. No site names/addresses in the feed — markers named after the CPO |
| 🇨🇾 CY | ✅ live | daily | Traffic4Cyprus – EV chargers XML (DATEX II, `ei:chargingPoint`) | `https://fixcyprus.cy/gnosis/open/api/nap/datasets/electric_vehicle_chargers/` (plain `<latitude>`, power in kW, `ei:powerType` dc/ac) | 2026-12-15: 171 points → 1 DC ≥300 kW (small island register; DC fast charging is rare) |
| 🇦🇹 AT | ✅ live | daily | E-Control Ladesäulenregister — "Export der Ladepunktdaten" of ladestellen.at | `GET /api/point-data-export/xlsx` with the `apikey` header (value supplied via the `AT_LADESTELLEN_API_KEY` env var — never hardcoded, AGENTS.md) + the site's own `Referer` (the register API is origin-gated). ~4 MB XLSX = ZIP(sheet XML), one row per EVSE (42,459): Station, EVSE_ID, Operator, Capacity kWh, Connectors, lat/lon, city, OCPI-ish Status. Parsed by a minimal built-in ZIP reader (no npm deps). DC spelled `CCCS2` / `IEC_62196_T2_COMBO` / `CHADEMO` | 2026-12-16: 12,513 DC EVSEs → **3,677 DC ≥300 kW** (799 after the coordinate backstop), max 1.2 MW, live status (3,046 available). Replaces the blocked `nap-at.eco-movement.com` 401 path |
| 🇩🇰 DK | ✅ live (token set) | live (6 h) | Eco-Movement Danish NAP (direct token, replaces the SSO-gated du-portal path) | `GET https://nap-dk.eco-movement.com/datex2/v1/locations?limit=1000&offset=…` with `Authorization: Bearer …` (`DK_ECO_MOVEMENT_TOKEN`, never hardcoded). DATEX II v3, AFIR Energy Infrastructure profile: one page = up to 1,000 sites, two aligned publications (static `aegiEnergyInfrastructureTablePublication` + live `aegiEnergyInfrastructureStatusPublication`) matched by `idG`. Follow the `Link: <url>; rel="next"` header (or step `?offset=` by 1000) — a single call returns only page 1 and looks complete | 2026-12-23: 11 pages / 10,000 sites → **436 DC ≥300 kW** (Clever 212, Circle K 144, Spirii 27, IONITY 15, Allego 13, Eviny 8, Fastned 7, Q8 6, …), max **600 kW**, 435 with live status (AEGI leaves confirmed: `availableChargingPower[]` W, `currentType` dc, `connector[].connectorType.value`) |
| 🇭🇺 HU | ❌ empty | napportal.kozut.hu (Angular, config in `assets/app-config.json`) | `https://napportal.kozut.hu/napp-portal-proxy/api/Map/GetFillingStations` — works but returns `[]` (likely geo-fenced/behind the map's own params) | revisit later |
| 🇮🇹 IT | ⏳ gated | piattaformaunicanazionale.it (GSE PUN — Italy's AFIR access point) | the register is real and the right one, but every path is behind GSE single sign-on: the React SPA's data routes (`/api/v1/…`, `/chargers`) serve only the app shell to anonymous clients; the three ArcGIS dashboards on `gse-sta.maps.arcgis.com` return "permission denied" (blank render). GSE's open-data portal (opendata.gse.it, 161 datasets) was checked in full — incentive/certificate lists only, **no PUN dataset**. Like AT/DK/BE, it needs a GSE PUN account to see the data; revisit once access is possible (researched 2026-12-23) |
| 🇸🇮 SI | ❌ none | nap.si (NAP, Realis CMS — **Slovenia**) | energy-infrastructure datasets (Prometej IDACS, DATEX II) have no public download endpoint; the promet.si feed is geo-restricted | check their data portal later |
| 🇱🇻 LV | ⏳ gated | transportdata.gov.lv — Latvian NAP "Transports. Mobilitāte" (VSIA "Latvijas Valsts ceļi") | a national register **does exist** (the AFIR Article 20 NAP): dataset 65 "Elektroauto uzlādes infrastruktūra", DATEX II v3 `EnergyInfrastructureTablePublication`, `refillPoint` → `maxPowerAtSocket` (watts) + OpenLR lat/lon, CC Zero, "Pastāvīgi" (continuously) updated. The full live file (`NPP_DK_65.xml`, last modified 2026-09-11) sits behind the NAP SSO login (`sso.transportdata.gov.lv`); only an 8 KB sample is public (and it's a generic Oslo example, not real LV points). The MVT map layer isn't anonymously readable. Same DATEX v3 shape as the LT/BE/DK/SE feeds — a **strong integration candidate** once access is granted; request access from lvceli@lvceli.lv (researched 2026-12-23) |
| 🇸🇰 SK | ❌ none | — | no keyless Slovak feed found (nap.si is Slovenia, not Slovakia) | check the Slovak NAP later |
| 🇪🇸 ES | ✅ live | daily | MITECO RIPREE national register (datos.gob.es dataset e05068001) | `POST https://energia.serviciosmin.gob.es/Ripree/ExportarInstalaciones/GenerarExcel` body `{"model":null,"soloConsolidado":true}` — one ~46 MB UTF-16LE semicolon CSV, one row per charging point, keyless, irregular batch (daily tier) | 2026-12-23: 43,824 rows → 12,239 sites → **238 DC ≥300 kW** (202 after the coordinate backstop), max **1.0 MW**, no live status (static register → `unknown`). Coordinates arrive Excel-escaped (`="38.346"`), power is `350,00 kW` (comma decimal); a per-field CSV parser handles the mixed quoted/unquoted format |
| 🇨🇿 🇸🇰 🇧🇬 | ⚪ open | — | no keyless national feed found (researched 2026-12-16: data.gov.cz down, data.slovensko.sk 502, data.egov.bg 403); OSM/Overpass is the only keyless option but power tags are sparse; revisit (RO documented separately — see its own row) |
| 🇭🇷 HR | ❌ none | data.gov.hr (`/ckan/`, CKAN 2.9, keyless, 3,982 datasets) | only **one** charging dataset — Zagreb city's "Geoportal električne punionice" (40 chargers, no power field, no operator; 9 DC-capable). All other platforms checked (geoportal.dgu.hr / dgu.hr / oss.uredjenazemlja.hr) are geodetic/land-cadastre, no EV data. No national register (HPE/HEP doesn't publish one openly); research 2026-12-23, not integrated |
| 🇺🇦 UA | ❌ none | data.gov.ua (CKAN, keyless API, 37,052 datasets) | **no national register** — charging is published as ~33 municipal feeds (one per `міська рада`, skewed to Chernivtsi oblast towns). 3 delimiters (`,`/`;`/JSON), ~5 schemas, several ".xlsx" that are actually JSON; big metros missing/WAF-blocked. Merged ≈ 150 sites, power fields empty for ~99% (one 350 kW + a few ≤120 kW); a shared `CATUTTC` code is the only clean join key. Pre-national coverage — documented, not integrated (researched 2026-12-23) |
| 🇲🇩 MD | ❌ none | dataset.gov.md (CKAN, keyless API, 1,237 datasets) | full-catalog scan: **zero** EV-charging datasets — no national register, no municipal layers (unlike UA/HR); the ~14 energy datasets are macro statistics (electricity volumes/tariffs, no locations). ANRE/IP CNED publish building/industry energy-audit registries only. Not integrated (researched 2026-12-23) |
| 🇷🇴 RO | ❌ none | data.gov.ro (CKAN 2.8, keyless, 5,300 datasets — full catalog scanned) | only **one** charging dataset — MDRAP's "Statii reincarcare vehicule electrice finantate prin PNRR": a single sheet of **station counts per municipality** (județ, beneficiar, număr de stații; 2,393 rows), i.e. funding statistics with no coordinates, no operator, no power. No national register and no AFIR access point in the open-data portal; the "AFIR" datasets there are the *agricultural* AFIR agency (procurement lists, DOP products). No keyless NAP found; revisit when Romania's access point publishes (researched 2026-12-23) |
| 🇲🇨 MC | ❌ restricted | data.gouvernement.mc (data platform, 672 datasets; metadata API keyless) | one charging dataset — **EVzen "stations de recharge de véhicules électriques"**, live every 5 min (Fiware/NGSI → Trino), ideal schema (per socket: `sockettype`, `status`, `voltage`×`amperage` → kW, `address`). But access is **`Restreint`** (SSO-gated; the export endpoint serves open datasets and 500s on this one) — needs a data-platform account / EVzen agreement, like a token. Non-EU, so no AFIR obligation. Not integrated; candidate for a future access request (researched 2026-12-23) |
| 🇬🇧 GB | ✅ daily (token) | daily | Eco-Movement PCPR (UK national access point) — OCPI 2.2 | `GET https://open-chargepoints.com/api/ocpi/cpo/2.2.1/locations?limit=…&offset=…` with `Authorization: Token …` (from `GB_ECO_MOVEMENT_TOKENS`, never hardcoded). Bulk pull once a day; locations[] carry operator/suboperator, string lat/lon, `country` `GBR`, evses[] with status + connectors[] (`standard`, `max_electric_power` W). Maps 1:1 onto the NL feed | wired (issue-066); one token per CPO, and three are live now — IONITY, evyve (issue-071) and Shell Recharge (issue-089) — together **149 UK chargers ≥300 kW** |
| 🇬🇧 GB | ✅ daily | daily | MFG EV Power — Motor Fuel Group's own open OCPI endpoint (no key) | `GET https://opendata.motorfuelgroup.net/locations` — one page, 608 locations, all operator "MFG EV Power", same OCPI 2.2 shape as the Eco-Movement feed. Aggressive rate limit (observed ~3 req/min): bulk pull once a day | wired (issue-067); 127 UK chargers ≥300 kW (300–600 kW, CCS2 + CHAdeMO) |
| 🇬🇧 GB | ✅ daily | daily | Fastned's own UK API (custom-header auth) | `GET https://uk-public.api.fastned.nl/uk-public/ocpi/cpo/2.2.1/locations?limit=…&offset=…` with the auth header Fastned issued (`GB_FASTNED_HEADER_KEY`/`GB_FASTNED_HEADER_VALUE`, never hardcoded); `/tariffs` available but not needed for the map | live (issue-069): 49 locations → 40 chargers ≥300 kW (400 kW CCS2/CHAdeMO, all-UK incl. Scotland); feeds the **UK half of the existing "Fastned" CPO** (the NL fleet comes from NDW — the two must stay one operator in the app) |
| 🇬🇧 GB | ✅ daily | daily | Be.EV, via the Fuuse open-data proxy (keyless) | `GET https://api.fuuse.io/opendata/b1a1caa4-44f8-44b7-8147-17288e5164d4/location` — one call, 627 locations, all operator "Be.EV", same OCPI 2.2 envelope (the proxy rate-limits hard: one pull a day). `/tariff` present but unused. Be.EV is mostly AC; ~20 sites carry a DC ≥300 kW connector | wired (issue-070); 20 UK chargers ≥300 kW (300 kW CCS2/CHAdeMO), CPO key `be.ev` |

| 🇬🇧 GB | ✅ daily | daily | Osprey Charging's own open-data API (OCPI 2.2.1, username/password as HTTP Basic) | `GET https://apigw.ospreycharging.co.uk/portal/backend/opendata/ocpi221` with the issued `user:pass` as HTTP Basic (the CPO's own curl) — the base URL serves a bulk dump `{tariffs, locations}`; the `/locations` sub-path is the one that wants Bearer. Two-tier gateway, verified with the real pair (issue-073) | live (issue-073): 412 locations → **55 chargers ≥300 kW** (300 kW CCS2); CPO key `osprey` |
| 🇸🇪 SE | ✅ live (daily) | daily | NOBIL national charging register (Svea Vägen) | `POST /api/server/datadump.php` with the `NO_NOBIL_API_KEY` header value as the `apikey` form field + `countrycode=SWE` — the **same API, key and schema as Norway** (the Energimyndigheten developer page points at NOBIL for the Swedish register, issue-142). Typed-attribute JSON, one object per connector; `Availability` (10,631 of 10,741 stations "Public") and per-EVSE `Vehicle type` (all stations) | 2026-12-25: 10,741 stations (10,631 “Public”) → **1,106 DC ≥300 kW** (max 1,300 kW; Circle K 214, Eviny Sverige 101, Virta 98, …). Replaces the Trafikverket Eco-Movement feed, which the catalogue labelled “TEST – … Static” (a snapshot with no live status; ~16 markers) — that is why Sweden was previously flagged as test data on the /sources page |
| 🇵🇹 PT | ✅ live | live (6 h) | Mobi.e MOBI.Data (NAP) — `data.mobie.pt/data/stations.json` | one ~3.8 MB JSON: 9,019 stations / 20,039 sockets, per-socket `kw` + connector (CCS/CHAdeMO/Mennekes) + status; nationwide incl. Azores & Madeira; regenerated daily | 2026-12-16: 3,910 DC sites → **379 DC ≥300 kW** (174 after the coordinate backstop), max 1.0 MW, live status, 14 CPOs (Charging Together 152, Galp 52, EDP 37, Cepsa 27, IONITY 20, …) |
| 🇬🇷 GR | ✅ live | live (6 h) | Μ.Υ.Φ.Α.Η. national e‑mobility register (Ministry of Infrastructure & Transport), CKAN dataset `dimosios-prosvasima-simeia-fortisis` on data.gov.gr | ~29 MB OCPI-style JSON (`Locations[].evses[].connectors[]`, `max_electric_power` in **watts**, `power_type` DC/AC); the resource URL is a time-signed blob behind a 302, re-resolved via CKAN `package_show` each refresh | 2026-12-16: 3,744 locations / 9,140 connectors → **36 DC ≥300 kW** (max 480 kW), live status. A "dynamic every 10 min" resource exists in CKAN but its URL is empty |
| 🇹🇷 TR | ✅ live | daily | EPDK (Energy Market Regulatory Authority) — national charging-point register (Şarj@TR), keyless REST API on the regulator's API gateway | `GET https://apigateway.epdk.gov.tr/sarjIstasyonlari/` with an **empty JSON body** (a bare request 400s — the gateway validates the body; Node's fetch rejects GET-with-body, so the provider goes through the raw `https` module). One call returns the whole country (~17,400 stations); power is already in **kilowatts** (`soketGucu`), the row array sits under `data`. The gateway rate-limits (burst → 429), so pulls back off exponentially (1 s…5 min, ≤4 retries) | 2026-12-16: 17,400+ stations → **503 DC ≥300 kW** (Electrip, Astor, Doğuş, Trugo, Eşarj, BoreNco, OTOJET, Shell & Turcas, AKSA, …) — 2026: the EPDK register renamed the top operator from **ZES** to **Electrip** (electripglobal.com); the provider takes the operator name verbatim, so the map followed, and `normalizeCPO` aliases any pre-rebrand spelling onto `electrip`
| 🇲🇹 MT | ✅ live (0 ≥300 kW) | daily | REWS "Charge My Ride" national pillar register (rews.org.mt), exported as a Google My Maps KML | 243 placemarks: `Operator`, `Charging Connector Type`, `Maximum Power Output` (kW per CP), `AC/DC`, coordinates — keyless | 2026-12-16: 35 DC pillars (32 with CCS/CHAdeMO), strongest is **60 kW** → **0 kept** (the whole network is below the 300 kW threshold). Wired so MT counts as a verified-live country and starts contributing the day a 300 kW+ pillar is added; a contradictory "250 kW DC over Type 2 plugs" row is dropped |
| 🇳🇴 NO | ✅ live (needs key) | daily | NOBIL national charging register (operated by Enova SF, the state's green-transition company; CC BY 4.0) | `POST https://www.nobil.no/api/server/datadump.php` form `apikey=…&countrycode=NOR&fromdate=YYYY-MM-DD&format=json` — one full-country dump (the key is supplied via `NO_NOBIL_API_KEY`, never hardcoded). Typed-attribute records: `csmd` (id, name, `Position "(lat,lon)"`, `Operator`, `International_id`) + `attr.conn.<n>` per connector (type + `Charging capacity` e.g. "400 kW DC"). Norwegian-only (NOBIL dropped DK/FI/IS in Oct 2025) | live (issue-074): the real pull returned the full dump — 51 MB in one response (this box's egress truncates bodies at ~39 MB; the completeness guard + date-chunk fallback in the provider cover that). The 3,326 complete stations read from the partial body give **603 stations ≥300 kW** (after the coordinate backstop), max **1.0 MW** (Circle 123, Evinity 113, Uno-X 83, Shell Recharge 59, IONITY 36) — the full-NO count will be higher once it runs on a healthy connection |

## Decision log
- 2026-12-23: **RO investigated — none; IT re-checked — gated.** **Romania**
  (`data.gov.ro`, CKAN 2.8, keyless, 5,300 datasets, full catalog scanned) has
  exactly one charging dataset: MDRAP's "Statii reincarcare vehicule electrice
  finantate prin PNRR" — a single XLSX sheet of **station counts per municipality**
  (județ / beneficiar / număr de stații, 2,393 rows), i.e. recovery-plan funding
  statistics with no coordinates, no operator, no power. No AFIR access point in
  the open-data portal; the "AFIR" datasets there belong to the *agricultural* AFIR
  agency (procurement lists, DOP/IGP products). `pun.ro` is a forms-template site,
  not a register. **Italy** was re-checked after the earlier "blocked / revisit":
  the PUN platform is Italy's real AFIR access point (GSE, "PUN: Piattaforma
  Unica Nazionale"), but every data path is behind GSE single sign-on — the SPA's
  data routes return the app shell to anonymous clients, the three ArcGIS
  dashboards on `gse-sta.maps.arcgis.com` deny access (blank render, "permission
  denied" via REST), and GSE's open-data portal (`opendata.gse.it`, 161 datasets)
  carries no PUN dataset (incentive/certificate lists only). So IT moves from
  "blocked" to **gated** (like Latvia: real register, needs an account) and RO is
  a clean **none**. No provider, no merge change, no coverage-string change.
- 2026-12-23: **LV investigated — a real AFIR register, but login-gated.** Unlike the
  four dead-ends above, Latvia *does* have a national access point
  (transportdata.gov.lv, "Transports. Mobilitāte", run by VSIA "Latvijas Valsts
  ceļi"): dataset 65 "Elektroauto uzlādes infrastruktūra", a DATEX II v3
  `EnergyInfrastructureTablePublication` — the same format already parsed for
  LT/BE/DK/SE — with `refillPoint` → `maxPowerAtSocket` (watts) + OpenLR
  coordinates, CC Zero, updated continuously. But the full live file is behind the
  NAP SSO login; only an 8 KB sample is public (and it's a generic Oslo example),
  and the map's MVT layer isn't anonymously readable. So it's a **strong
  integration candidate once access is granted** (one email to lvceli@lvceli.lv,
  then a DATEX v3 provider like the others) — recorded as gated, not integrated.
- 2026-12-23: **HR + UA investigated — not integrated.** Both countries' open-data
  portals were checked for EV-charging data. **Croatia** (`data.gov.hr`, CKAN, the
  real catalog at `/ckan/`, 3,982 datasets) has exactly one charging dataset —
  Zagreb city's 40-charger "Geoportal električne punionice" (no power column, no
  operator); the other three platforms offered (`geoportal.dgu.hr`, `dgu.hr`,
  `oss.uredjenazemlja.hr`) are geodetic / land-cadastre systems with no EV data.
  **Ukraine** (`data.gov.ua`, CKAN, 37,052 datasets, fully open API) has *no*
  national register — charging is published as ~33 separate municipal feeds (one
  per `міська рада`, skewed to Chernivtsi-oblast towns) across 3 delimiters and
  ~5 schemas, several ".xlsx" that are actually JSON; the big metros are absent or
  WAF-blocked. Merging all feeds yields ≈150 sparse sites with power fields empty
  for ~99% (one 350 kW, a few ≤120 kW). Both are *pre-national* coverage — a country
  a few years before it grows a real register (cf. Spain before RIPREE) — so neither
  meets the one-clean-register-per-country bar. Documented in the "not covered"
  table; a shared `CATUTTC` address code would be the join key if a national feed
  ever appears. No provider, no merge change, no coverage-string change. **Moldova**
  (`dataset.gov.md`, CKAN, 1,237 datasets, keyless) is the cleanest negative: a
  full-catalog scan finds **zero** charging datasets — no national register, no
  municipal layers; the energy datasets are macro statistics (electricity
  volumes/tariffs, no locations). **Monaco** (`data.gouvernement.mc`, 672 datasets) is
  the inverse case: it *does* have a live EVzen charging-station feed (every 5 min,
  per-socket type/status/voltage/amperage/address — an ideal schema) but it is
  flagged `Restreint` behind the platform SSO (verified: the same export endpoint
  serves an open dataset and 500s on this one), so it needs an account/access
  agreement rather than being scrapable; no AFIR obligation applies (non-EU). All
  four documented in the "not covered" table.
- 2026-12-23: **Spain live** (issue-099) — the MITECO RIPREE national register
  (datos.gob.es dataset e05068001) is keyless and complete: one POST to
  `energia.serviciosmin.gob.es/Ripree/ExportarInstalaciones/GenerarExcel`
  (`{"model":null,"soloConsolidado":true}`) returns the whole register as a
  single ~46 MB UTF-16LE semicolon CSV, one row per charging point (43,824
  rows / 12,239 sites) — including the `POTENCIA MAXIMA` kW and
  `TIPO CONECTOR` columns the earlier research thought were missing (that
  reading was of the geoportalgasolineras.es fuel-station list, which is a
  different, thinner dataset). The export is a **daily** register — the
  catalogue declares update frequency "IRREG" (row stamps span months) and
  `ESTATUS` is a static "OPERATIVO" flag, not live availability — so it sits
  in the daily tier and its status maps to `unknown` (never a false green).
  The format needed a bespoke parser: coordinates arrive Excel-formula-escaped
  (`="38.3466000"`), power is `350,00 kW` (comma decimal + unit), and the
  file mixes genuinely-quoted fields with unquoted fields that contain literal
  quotes — a whole-stream quote toggle swallowed line breaks (only 7,961 of
  43,824 rows parsed), so the parser is per-field (RFC 4180 field-start
  semantics): a field is quoted only if its first character is `"`. Result:
  5,421 DC sites → **238 DC ≥300 kW** (202 after the coordinate backstop),
  max **1.0 MW** (CHARGING TOGETHER / IBERDROLA), incl. 3 Canary sites.
  Operator identity: the register spells IBERDROLA's retail fleet
  "IBERDROLA CLIENTES" (key `iberdrola`) and its BP-Pulse arm "CHARGING
  TOGETHER" (key `charging`) — one company, so `iberdrola` is folded into the
  branded `charging` entry via `CPO_ALIASES`; "(ZUNDER)…" is unwrapped in the
  provider so it lands on the existing `zunder` key; the register's
  "CHARG-ELECTRA SPAIN SL" is aliased to the existing Electra brand
  (`charg-electra → electra`). Logos added for Endesa (site favicon), Wenea
  (its "W" mark), Repsol (favicon) and Remo (favicon), each with its real
  domain; "IBERDROLA | BP PULSE" carries a per-country `domains` map
  (.es / .pt) since it spans ES and PT. Dataset 13,005 → **~13,207**; ES is
  the 16th EU
  country (the tagline/count prose was bumped 15→16 EU, 19→20 total, guarded
  by the coverage-strings test).
- 2026-12-23: **Denmark live** (issue-091) — the token was supplied and the
  first pull returned the full register: 11 pages / 10,000 sites → **436 DC
  ≥300 kW** (Clever 212, Circle K 144, Spirii 27, IONITY 15, Allego 13,
  Eviny 8, Fastned 7, Q8 6, Mercedes-Benz 2, Milence 1), max **600 kW**, 435
  with live status. The AEGI leaf field names had to be corrected against a
  real record (power is `availableChargingPower[]` in **watts** per EVSE,
  operator is `energyDistributor.afacAnOrganisation.name.values[0].value`,
  coordinates are `entrance[0].locAreaLocation.coordinatesForDisplay`,
  connectors are `connector[].connectorType.value` like `iec62196T2COMBO`) —
  the sample-dump-on-0-chargers fallback made that a one-pass fix. Dataset
  total 11,893 → **12,329**.
- 2026-12-23: **Denmark wired** via the Eco-Movement Danish NAP — the direct
  Bearer token for `nap-dk.eco-movement.com/datex2/v1/locations` (DATEX II
  v3, AFIR Energy Infrastructure profile) unlocks the whole Danish register,
  replacing the SSO-gated du-portal path that had kept DK blocked. One
  token, whole country, static + live status in one paginated feed
  (1,000-site pages, `Link: rel="next"`); live tier (6-hourly). Env var
  `DK_ECO_MOVEMENT_TOKEN` (env only, never the repo). The provider keeps the
  AEGI leaf field names in one map and, on a first pull that parses sites
  but maps 0 chargers, logs a sample raw site so the mapping is corrected in
  seconds rather than guessed.
- 2026-12-23: **Fastned UK wired** (issue-069) as GB's third provider — Fastned's own
  token-gated OCPI 2.2 API (`uk-public.api.fastned.nl`, Bearer token). It is
  dormant until the `GB_FASTNED_HEADER_KEY`/`GB_FASTNED_HEADER_VALUE` pair is supplied, and when it is, it feeds the
  **UK half of the existing "Fastned" CPO** (NL half = NDW register) — the
  first-word normaliser keeps both halves as one operator. No token: zero
  markers, other UK sources unaffected (verified).
- 2026-12-23: **Osprey Charging live** (issue-073) as GB's fifth provider — its own OCPI 2.2.1 open-data API on `apigw.ospreycharging.co.uk`. The gateway is two-tiered: the base URL accepts the issued username/password as HTTP Basic and serves the whole dataset as a bulk dump (`{tariffs, locations}`); the `/locations` sub-path is the one that wants a Bearer token. The provider sends the pair on the base URL (the CPO's own curl) — no token exchange needed. First pull: 412 locations → **55 chargers ≥300 kW** (300 kW CCS2); the CPO key is `osprey`.
- 2026-12-23: **NOBIL live** (issue-074) — the first Norwegian provider, and NO's owner. NOBIL is the national charging register run by **Enova SF** (the state's green-transition company), licensed **CC BY 4.0** (credited on the data-sources page). `datadump.php` is a POST-only, whole-country dump (`apikey` + `countrycode=NOR` + `format=json`), typed-attribute records (one object per connector carrying its type and `Charging capacity`). The key (requested at `info.nobil.no/api`, issued Mon/Wed/Fri) is passed as the `apikey` **request parameter** — exactly how NOBIL's own client test page sends it — in `NO_NOBIL_API_KEY` (env only, AGENTS.md). The feed is **Norwegian-only** (NOBIL dropped DK/FI/IS in Oct 2025), so one key unlocks all of NO. Two connection quirks shaped the provider: the ~51 MB body truncates mid-stream on this egress (same class as the BNetzA cap), so `load()` validates completeness and falls back to date-chunked dumps (`fromdate` = station `Updated` date, newest window first) when the full dump is cut off; and the server throttles rapid pulls to empty 200s, so chunks are spaced ~25 s apart and a failing window is skipped, not fatal. Real pull: the full dump arrived (51 MB); the local copy read ~3,326 complete stations → **603 stations ≥300 kW** (607 before the coordinate backstop), max 1.0 MW (Circle 123, Evinity 113, Uno-X 83, Shell Recharge 59, IONITY 36, …) — the count goes up on an egress that delivers the whole body.
- 2026-12-23: **evyve live** on the Eco-Movement source (issue-071) — its UK fleet rides the same per-CPO token mechanism as IONITY: one labeled entry in `GB_ECO_MOVEMENT_TOKENS`, no code. First pull: 229 evyve locations, of which **8 pass DC ≥300 kW** (300 kW CCS2); the rest of the fleet is AC and stays out of the map. CPO branding (display name, green favicon, evyve.co.uk link) was wired ahead of the token, so the fleet appeared with the right identity on its first sync.
- 2026-12-23: **Be.EV wired** (issue-070) as GB's fourth provider — Be.EV's own network, keyless via the Fuuse open-data proxy (`api.fuuse.io/opendata/…/location`, one call, 627 locations). Same OCPI 2.2 envelope, so it reuses the shared mapper. Be.EV is mostly AC; the ~20 DC ≥300 kW sites (300 kW CCS2/CHAdeMO) are what the map shows. The dotted brand name "Be.EV" first-words to the CPO key `be.ev` (dual-key manifest entry, logo = site favicon). GB is now a four-provider country.
- 2026-12-23: **MFG EV Power wired** (issue-067) as GB's second provider — a keyless open OCPI 2.2 endpoint (`opendata.motorfuelgroup.net/locations`, 608 locations). GB becomes the first two-provider country: the sync worker loads both (owner first), combines and de-duplicates them, and keeps independent freshness rows per provider on the data-sources page ("United Kingdom" + "United Kingdom (MFG)"). Both UK feeds share the single OCPI mapper (`app/ocpi-map.js`). 127 MFG chargers ≥300 kW join the 88 IONITY ones → 215 UK markers.
- 2026-12-23: **UK (GB) wired** via the Eco-Movement PCPR (`open-chargepoints.com`,
  the UK's national access point) — OCPI 2.2 `locations`, bulk pull once a day,
  mapped 1:1 onto the NL feed's shape. The API is token-gated
  (`Authorization: Token …`) and **each token is scoped to one charge-point
  operator**: the IONITY token issued in a handshake serves exactly IONITY's
  fleet (94 sites, 88 ≥300 kW after our filters — verified live). So the
  provider takes a **JSON list of labeled tokens** (`GB_ECO_MOVEMENT_TOKENS`,
  or a single `GB_ECO_MOVEMENT_TOKEN`), one per CPO; coverage grows per token
  and a bad token is skipped without failing the rest. Charger ids are
  fleet-scoped (`gb:eco:<cpo-slug>:<location id>`). Tokens are supplied via
  env (`.env` / compose / k8s Secret), never the repo (AGENTS.md). See
  `API_KEYS.md` and issue-066.
- 2026-12-16: **AT unblocked** — the ladestellen.at "Export der Ladepunktdaten"
  (`/api/point-data-export/xlsx`) is the full E-Control register (42,459
  EVSEs); it needs the site's web-app key + its own Referer header (the API
  is origin-gated). The key is supplied via the `AT_LADESTELLEN_API_KEY`
  env var — never hardcoded in the repo (AGENTS.md secrets rule). Adds 3,677
  DC ≥300 kW sites (799 after de-dup). The XLSX is parsed with a minimal
  built-in ZIP reader to keep zero npm deps. The Eco-Movement 401 path for
  AT is no longer needed.
- 2026-12-16: **PT, GR, MT added** (official open-data registers, keyless).
  Malta keeps 0 markers by design: its whole network is ≤60 kW DC, so no
  site can qualify for the ≥300 kW dataset — the source is still wired and
  reported, so MT counts as a verified-live country and starts contributing
  automatically when a 300 kW+ pillar appears. ES is deferred (its keyless
  bulk list lacks power; the complete register needs ~9,800 detail calls per
  refresh — conflicts with the "don't over-fetch" policy). CZ/HR/RO/BG/SI
  have no keyless national register; OSM is the only keyless option and is
  deferred (sparse power tags).
- 2026-12-15: dataset tightened to **DC with known power ≥300 kW**
  (`MIN_KW=300`): “power unknown” chargers are excluded from the dataset
  entirely; slider minimum moved 400 → **300** (default stays 400) so users
  can also see the 300–399 kW DC tier.
- 2026-12-15: **DC-only map + 400 kW default**; AC-only sites dropped
  server-side (103,019 → 4,839; payload 43 MB → 2.2 MB). Rationale: the map
  is for high-power DC charging, and the 100k AC sites made the app slow.
- 2026-12-15: non-blocking data flow — background daily sync, instant
  cache/sample responses, status-poll for the fresh swap-in. Fixes the slow
  first page load; per-page-load fetching is gone.
- 2026-12-15: threshold 500 → **350 kW** default; slider 0–1000, client-side.
  (superseded by the 400 kW default above; the 350 kW tier is still one
  slider step away)
- 2026-12-15: Swiss ich-tanke-strom.ch OCPI adopted for CH (official, keyless,
  live status); status strategy = retained last-known map + recent deltas.
- 2026-12-15: chargecloud **removed** — OAuth key not obtainable after
  account creation, and the national registers now cover its value (DE/AT
  would come from the official registers / OCM instead).
- 2026-12-15: Finland AFIR verified (the "segfault" was transient memory
  pressure; stable in the full pipeline). `/statuses/all` returns the full
  snapshot in one page — treat as snapshot, not paginated.
- 2026-12-15: NL/BE/IE wired in from verified keyless feeds (NDW gzip file,
  road.io via transportdata.be, TII OCPI). NDW connectors are snake_case and
  contain a few corrupt power values (>3 MW) — guarded.
- 2026-12-15: **BE bug** — road.io also uses snake_case `max_electric_power`,
  which be-roadio.js did not read, so every Belgian charger had max_kw 0 and
  the ≥300 kW filter silently dropped the whole country. Fixed (read both
  spellings + 3000 kW guard); 33 BE sites restored (30 E-Flux).
- 2026-12-15: cache stores each charger exactly once (per-provider `retained`
  keeps only cross-refresh state, e.g. the Swiss status map); NL parse spikes
  RSS to ~1.6 GB transiently → set `NODE_OPTIONS=--max-old-space-size=4096`
  in the container for headroom.
- 2026-12-15: per-country source attribution page added to the UI
  (`/sources.html`) + `source` shown in every popup.
- 2026-12-15: **FR + PL + LT go live** (8 countries):
  - FR: Base nationale des IRVE, two rolling CSVs (131 MB static + 10 MB
    dynamic) joined on `id_pdc_itinerance`; 2,281 DC ≥300 kW. The static
    file is parsed as a **stream** — one whole-file string segfaulted V8 on
    this host (same transient OOM class as the Finland "segfault" from
    before). Rows are folded directly into station aggregates; the file also
    carries overseas-territory + a few foreign stations, geo-filtered out.
  - PL: the EIPA index page embeds the full `pools` array; DC ≥300 kW sites
    (~212) are enriched one by one via `/ajax/pool_html/{id}` for operator,
    name, address and per-point kW (all endpoints require the
    `X-Requested-With: XMLHttpRequest` header or they answer 400). ~3 s at
    concurrency 6, per-pool failures degrade gracefully. The `/ajax/status`
    file is keyed by the register's *internal* numeric point ids (the
    `pointsToRefresh.push(…)` values in the detail HTML), not EIPA ids.
  - LT: the data.gov.lt dataset resolves to two DATEX2 XML publications on
    `ev.vialietuva.lt` (no auth): a table (operator, coordinates, connectors
    with kW) + a status file keyed by station id + 1-based `connectorIndex`
    → 85 DC ≥300 kW with live availability. **Note:** the previously
    identified "LT" endpoint (transportdata.gov.lv) is actually the Latvian
    NAP — sources.html fixed.

## Open
- [x] DK: wired — the Eco-Movement Danish NAP token (env var
      `DK_ECO_MOVEMENT_TOKEN`) unlocks the full register directly; the
      SSO/OAuth du-portal route is no longer needed.
- [ ] SI (Slovenia): the official B2B DATEX II feed (`b2b.nap.si/data/…`) is
      Basic-auth gated (free credentials from NCUP); the open-data portal
      (podatki.gov.si) is 407 from some networks. No keyless endpoint.
- [ ] SK (Slovakia): no keyless feed — data.slovensko.sk returned 502 during
      research; the only keyless national option with full fields would be
      OpenChargeMap (key-gated) or OSM (sparse power tags).
- [ ] CZ, HR, RO, BG: no keyless national register found (data.gov.cz down,
      data.gov.hr has only a Zagreb subset, data.gov.ro only funding stats,
      data.egov.bg 403). Only keyless option is OSM via Overpass (power tags
      sparse) — not wired.
- [ ] MT: live but contributes 0 markers until a 300 kW+ pillar exists
      (register's strongest DC pillar is 60 kW as of 2026-12-16).
- [ ] Tier-2 (OSM/Overpass fallback for CZ/HR/RO/BG/SI/AT/HU): one shared
      provider, deferred — crowd-sourced power tags are incomplete and the
      feeds are fair-use limited.

- 2026-12-16: **provider audit + fixes** (branch `more-data-soruces`).
  - DE: rewrote `de-bundesnetz` — the register is a **semicolon** CSV (the
    old parser split on commas → 0 rows), has a preamble before the header
    row, German decimal commas, and up to 6 connector slots with per-connector
    kW + EVSE ids; the versioned CSV URL is now scraped from the download page
    each run. 11,170 DC ≥300 kW → 5,748 after the coordinate backstop.
  - SE: rewrote `se-trafficdata` — coordinates/operator live on
    `egi:energyInfrastructureSite` (not the station), connector types are
    machine codes (`iec62196T2COMBO`, `chademo`), and `maxPowerAtSocket` is
    in **watts**. The resource URL is resolved via the TrafficData.SE CKAN
    `package_show` each run (the token rotates). 13 DC ≥300 kW.
  - CY: rewrote `cy-traffic4cyprus` for the actual `ei:chargingPoint`
    structure (plain `<latitude>`, kW, `ei:powerType`). 1 DC ≥300 kW.
  - Removed the bogus `sk-nap` provider: nap.si is **Slovenia** (Prometej),
    not Slovakia, and has no public data endpoint. SK is now documented as
    "no keyless feed".
  - Fixed the merge backstop to keep the **strongest** charger per ~11 m
    coordinate point (a 300 kW charger no longer hides a 400 kW one).
  - Docs: AT/DK reclassified **live → blocked** (both Eco-Movement feeds
    answer 401 to anonymous clients); DE removed from the "needs a key"
    list (its register is public).
