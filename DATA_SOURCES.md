# Data sources

Goal: live **DC fast-charging** points across Europe (dataset ≥300 kW, default
view ≥400 kW) with CPO + power + availability, fetched **once a day**, in a
container. Power labels use MW above 1000 kW (1.05 MW, 1.2 MW, …).

Dataset rule: a site is in the dataset iff it has at least one DC connector
**and** reports a known max power ≥ **300 kW** (`MIN_KW` + `isDCCapable` in
`app/merge.js`). AC-only sites (type 2, Schuko, …) and sites with **unknown
power are excluded** — the map never shows “power unknown”. The UI slider
(300–1200, default 400; only the min and max are labelled, MW above 1000)
then only trims the
DC set. Data volume: ~1k chargers / ~0.5 MB payload.

Data flow (performance): the (at most) daily sync runs **in the background**;
requests are answered instantly from the in-memory cache (or sample markers
on first boot) and the browser swaps in the fresh set via a tiny status
poll. No request ever blocks on a provider fetch.

## Architecture

Provider layer with **one owner per country** — no two providers may serve
the same country, so duplicates are structurally impossible:

```
merge.js  (ownership + de-dup backstop + per-provider fallback)
 ├─ swiss-ocpi     CH   ich-tanke-strom.ch (BFE) OCPI + live status
 ├─ finland-afir   FI   Digitraffic AFIR national access point
 ├─ ndw-ocpi       NL   opendata.ndw.nu (Rijkswaterstaat) OCPI snapshot
 ├─ be-roadio      BE   transportdata.be (Belgian NAP) OCPI snapshot
 ├─ ie-tii         IE   TII national OCPI service (data.gov.ie)
 ├─ fr-irve        FR   Base nationale des IRVE (data.gouv.fr) two CSVs
 ├─ pl-eipa        PL   UDT EIPA register (eipa.udt.gov.pl)
 ├─ lt-vialietuva  LT   data.gov.lt / ev.vialietuva.lt DATEX2 publication
 ├─ de-bundesnetz  DE   Bundesnetzagentur Ladesäulenregister CSV
 ├─ se-trafficdata SE   TrafficData.SE CKAN → Eco-Movement DATEX-II XML
 └─ cy-traffic4cyprus CY fixcyprus.cy DATEX-II XML
```

`OWNERSHIP` in `app/merge.js` maps each country to its owner provider; the
merge drops any point a non-owner emits in an owned country. A provider that
fails re-serves its country from the last merged cache (a failed feed never
blanks a country). Sources are URL-overridable via env vars
(`SWISS_OCPI_BASE_URL`, `FI_AFIR_BASE_URL`, `NL_NDW_BASE_URL`,
`BE_ROADIO_URLS`, `IE_TII_URL`, `FR_IRVE_STATIC_URL`, `FR_IRVE_DYNAMIC_URL`,
`PL_EIPA_BASE_URL`, `LT_VIALIETUVA_BASE_URL`, `DE_BNETZA_PAGE_URL`,
`DE_BNETZA_CSV_URL`, `SE_TRAFFICDATA_CKAN_URL`, `CY_TRAFFIC4CYPRUS_URL`) for mirrors/tests.

Key policy: **no API keys anywhere in the running app**. The two countries
whose only feed is auth-gated (AT, DK) are tracked in `API_KEYS.md`.

## Country status

| Country | Status | Source | Endpoint(s) | Verified |
|---|---|---|---|---|
| 🇨🇭 CH | ✅ live | ich-tanke-strom.ch (BFE/swisstopo) | `…/ocpi/locations?limit=1000` (Link next), `…/ocpi/status?date_from=…` | 2026-12-15: 2,548 markers, 65 ≥350 kW, max 400 kW, live status |
| 🇫🇮 FI | ✅ live | AFIR NAP — Digitraffic | `https://afir.digitraffic.fi/api/charging-network/v1/locations?limit=500&cursor=…` (GeoJSON) + `/locations/statuses/all` (full snapshot; **ignores limit**) | 2026-12-15: 4,984 locations / 26,944 statuses, 1,480 ≥350 kW, max 1200 kW. (An earlier "segfault" was transient machine memory pressure; full pipeline verified stable, ~210 MB RSS.) |
| 🇳🇱 NL | ✅ live | opendata.ndw.nu (NDW/Rijkswaterstaat) | `https://opendata.ndw.nu/charging_point_locations_ocpi.json.gz` — one gzip file, OCPI array, status per EVSE | 2026-12-15: 90,759 locations / 229k EVSEs, 208 ≥350 kW (Fastned 59, E-Flux 46, IONITY 21, …). Note: snake_case `max_electric_power`; ~14/229k values corrupt (guarded at 3000 kW) |
| 🇧🇪 BE | ✅ live | transportdata.be → road.io | `https://roaming.road.io/files/9ef09c78-…/locations.json` (OCPI-style, status per EVSE) | 2026-12-15: 3,588 locations, live statuses (the other listed feeds — eco-movement DATEX — need auth; road.io is the public one). Connectors are **snake_case** (`max_electric_power`) like NDW — read both spellings. The feed is mostly AC workplace chargers: 33 DC ≥300 kW sites (31 E-Flux, max 500 kW); the AFIR rapid-charge CPOs sit in the authed DATEX feed |
| 🇮🇪 IE | ✅ live | TII OCPI service (data.gov.ie) | `https://dxp.tii.ie/ocpi/static` — OCPI CPO profile, one GET | 2026-12-15: 13 CPOs / 1,472 locations / 192 connectors ≥350 kW (max 500). Static profile → no live status (`unknown` in UI) |
| 🇩🇪 DE | ✅ live | Bundesnetzagentur Ladesäulenregister (public CSV, ~56 MB) | versioned `Ladesaeulenregister_BNetzA_<date>.csv`, link scraped from the [download page](https://www.bundesnetzagentur.de/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenkarte/start.html) each run; semicolon CSV, German connector names (CCS / CHAdeMO / MCS), per-connector kW, comma decimals | 2026-12-15: 155k rows → 11,170 DC ≥300 kW, 5,748 after the coordinate backstop (strongest charger per ~11 m point) |
| 🇫🇷 FR | ✅ live | Base nationale des IRVE (transport.data.gouv.fr) | rolling CSVs via `proxy.transport.data.gouv.fr/resource/consolidation-transport-irve-statique` (~131 MB: `nom_operateur`, `puissance_nominale` kW, `prise_type_combo_ccs`…) + `…/irve-dynamique` (~10 MB: `id_pdc_itinerance`, `etat_pdc`, `occupation_pdc`); joined on `id_pdc_itinerance` | 2026-12-15: 182k PDC rows → 53,888 stations, **2,281 DC ≥300 kW** (~67% carry live status). Streaming parser (a whole-file string segfaults V8 on constrained hosts); rows folded straight into station aggregates. File also carries overseas-territory + a few foreign stations — geo-filtered to European France | 
| 🇵🇱 PL | ✅ live | UDT EIPA register (eipa.udt.gov.pl, SPA) | index page embeds the full `pools` JSON array (coordinates, `power_range` kW, numeric connector codes 29=CCS2/30=CCS1/11=CHADEMO); targets enriched via `/ajax/pool_html/{id}` (operator, title, address, per-point kW) + `/ajax/status` (live point states). All endpoints need `X-Requested-With: XMLHttpRequest` | 2026-12-15: ~6k pools → **212 DC ≥300 kW** (GreenWay 65, ANWIM 36, ORLEN 24, IONITY 18, …), max 1.2 MW, ~190 with live availability; enrichment ≈3 s at concurrency 6, degrades gracefully per pool | 
| 🇱🇹 LT | ✅ live | data.gov.lt dataset 1854 → ev.vialietuva.lt | DATEX2 XML: `…/publicdata/EnergyInfrastructureTablePublication` (~23 MB: site → station (operator, lat/lon) → refillPoint → connector `connectorType` + `maxPowerAtSocket` kW) + `…/EnergyInfrastructureStatusPublication` (~3.4 MB: `isAvailable` + per-point status, keyed by station id + 1-based `connectorIndex`) | 2026-12-15: 3,712 stations / 47,642 connectors (CCS (Combo 2) / CHAdeMO / Type 2) → **85 DC ≥300 kW** (EV Infrastruktūra 23, Elektrum 12, Ignitis 10, Eldrive 10, Enefit 9, …), max 500 kW, live status. No site names/addresses in the feed — markers named after the CPO |
| 🇨🇾 CY | ✅ live | Traffic4Cyprus – EV chargers XML (DATEX II, `ei:chargingPoint`) | `https://fixcyprus.cy/gnosis/open/api/nap/datasets/electric_vehicle_chargers/` (plain `<latitude>`, power in kW, `ei:powerType` dc/ac) | 2026-12-15: 171 points → 1 DC ≥300 kW (small island register; DC fast charging is rare) |
| 🇦🇹 AT | 🟡 blocked | du-portal (Eco-Movement) DATEX II | `nap-at.eco-movement.com` answers **401** to anonymous clients — the data needs an auth token; ladestellen.at's per-state XLS is the keyless alternative (not wired yet) | no provider yet — add an `at-` provider (XLS parsing) or obtain the Eco-Movement token (`API_KEYS.md`) |
| 🇩🇰 DK | 🟡 blocked | du-portal (Eco-Movement) DATEX II | metadata is public (`businessservice.dataudveksler.app.vd.dk/api/dataset/1170`) but the data endpoint `nap-dk.eco-movement.com/datex2/v1/locations` returns **401** — SSO/OAuth required | no provider yet — the "public overview" the portal advertises needs a token (`API_KEYS.md`) |
| 🇭🇺 HU | ❌ empty | napportal.kozut.hu (Angular, config in `assets/app-config.json`) | `https://napportal.kozut.hu/napp-portal-proxy/api/Map/GetFillingStations` — works but returns `[]` (likely geo-fenced/behind the map's own params) | revisit later |
| 🇬🇷 GR | ❌ none | data.nap.gov.gr (CKAN) | no EV register present — only road weather/toll/MSS datasets | check the Hellenic Electricity / EVSE operators later |
| 🇮🇹 IT | ❌ blocked | piattaformaunicanazionale.it (GSE PUN, React) | `/chargers` is the SPA route; data API not exposed to anonymous clients | revisit: look for the PUN data portal (open data) |
| 🇸🇮 SI | ❌ none | nap.si (NAP, Realis CMS — **Slovenia**) | energy-infrastructure datasets (Prometej IDACS, DATEX II) have no public download endpoint; the promet.si feed is geo-restricted | check their data portal later |
| 🇸🇰 SK | ❌ none | — | no keyless Slovak feed found (nap.si is Slovenia, not Slovakia) | check the Slovak NAP later |
| 🇪🇸 ES | ⚪ open | datos.gob.es catalog (MITECO CKAN behind it) | dataset 6ee8d46f-… / resource 8b73c0ea-… — MITECO host unreachable from this network | retry from another network |
| 🇵🇹 🇨🇿 🇸🇰 🇭🇷 🇷🇴 🇧🇬 🇲🇹 | ⚪ open | — | not started | AFIR NAPs all exist; same pattern (CKAN/OCPI/DATEX II) expected |
| 🇸🇪 SE | ✅ live | TrafficData.SE – Eco‑Movement DATEX‑II XML | CKAN `package_show` resolves the live `…/api/nap/datexii/locations?token=…` resource (token rotates); coordinates+operator on `egi:energyInfrastructureSite`, machine connector codes (`iec62196T2COMBO`…), power in **watts** | 2026-12-15: 678 sites → **13 DC ≥300 kW** (max 400) |

## Decision log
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
- [ ] AT: wire a provider — either the keyless ladestellen.at per-state XLS
      files, or the Eco-Movement `nap-at.eco-movement.com` DATEX II feed
      (needs a token, `API_KEYS.md`).
- [ ] DK: wire a provider — the du-portal/`nap-dk.eco-movement.com` feed
      returns 401 anonymously; needs the SSO/OAuth token (`API_KEYS.md`).
- [ ] SI (Slovenia): find the public download endpoint behind nap.si /
      promet.si (the DATEX II datasets exist but their data URL is
      geo-restricted / behind a login).
- [ ] SK (Slovakia): find a keyless feed — the Slovak NAP (NAP SR) or the
      E-mobilníky register.
- [ ] Remaining countries (PT, CZ, HR, RO, BG, MT): follow the AFIR-NAP
      pattern (CKAN / OCPI / DATEX II).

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
