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
 └─ ie-tii         IE   TII national OCPI service (data.gov.ie)
```

`OWNERSHIP` in `app/merge.js` maps each country to its owner provider; the
merge drops any point a non-owner emits in an owned country. A provider that
fails re-serves its country from the last merged cache (a failed feed never
blanks a country). Sources are URL-overridable via env vars
(`SWISS_OCPI_BASE_URL`, `FI_AFIR_BASE_URL`, `NL_NDW_BASE_URL`,
`BE_ROADIO_URLS`, `IE_TII_URL`) for mirrors/tests.

Key policy: **no API keys anywhere in the running app**. Countries that need
a free key (AT, DK, DE) are tracked in `API_KEYS.md`.

## Country status

| Country | Status | Source | Endpoint(s) | Verified |
|---|---|---|---|---|
| 🇨🇭 CH | ✅ live | ich-tanke-strom.ch (BFE/swisstopo) | `…/ocpi/locations?limit=1000` (Link next), `…/ocpi/status?date_from=…` | 2026-12-15: 2,548 markers, 65 ≥350 kW, max 400 kW, live status |
| 🇫🇮 FI | ✅ live | AFIR NAP — Digitraffic | `https://afir.digitraffic.fi/api/charging-network/v1/locations?limit=500&cursor=…` (GeoJSON) + `/locations/statuses/all` (full snapshot; **ignores limit**) | 2026-12-15: 4,984 locations / 26,944 statuses, 1,480 ≥350 kW, max 1200 kW. (An earlier "segfault" was transient machine memory pressure; full pipeline verified stable, ~210 MB RSS.) |
| 🇳🇱 NL | ✅ live | opendata.ndw.nu (NDW/Rijkswaterstaat) | `https://opendata.ndw.nu/charging_point_locations_ocpi.json.gz` — one gzip file, OCPI array, status per EVSE | 2026-12-15: 90,759 locations / 229k EVSEs, 208 ≥350 kW (Fastned 59, E-Flux 46, IONITY 21, …). Note: snake_case `max_electric_power`; ~14/229k values corrupt (guarded at 3000 kW) |
| 🇧🇪 BE | ✅ live | transportdata.be → road.io | `https://roaming.road.io/files/9ef09c78-…/locations.json` (OCPI-style, status per EVSE) | 2026-12-15: 3,588 locations, live statuses (the other listed feeds — eco-movement DATEX — need auth; road.io is the public one). Connectors are **snake_case** (`max_electric_power`) like NDW — read both spellings. The feed is mostly AC workplace chargers: 33 DC ≥300 kW sites (31 E-Flux, max 500 kW); the AFIR rapid-charge CPOs sit in the authed DATEX feed |
| 🇮🇪 IE | ✅ live | TII OCPI service (data.gov.ie) | `https://dxp.tii.ie/ocpi/static` — OCPI CPO profile, one GET | 2026-12-15: 13 CPOs / 1,472 locations / 192 connectors ≥350 kW (max 500). Static profile → no live status (`unknown` in UI) |
| 🇩🇪 DE | 🟡 found | BNA Ladesäulenregister via NAP marketplace (mobilithek.info) | catalog: `POST /mdp-api/mdp-msa-metadata/v2/offers/search` (public, 144 charging offers, incl. BNA register + per-CPO AFIR feeds). Final distribution endpoint to be pulled from the offer detail | key possibly needed (`API_KEYS.md`) |
| 🇫🇷 FR | 🟡 found | Base nationale des IRVE (transport.data.gouv.fr) | static ~131 MB CSV (resource 84013: `nom_operateur`, `puissance_nominale`, `prise_type_combo_ccs`…) + dynamic ~1.8 MB CSV (resource 84098: `id_pdc_itinerance`, `etat_pdc`, `occupation_pdc`) | columns confirmed; download+parse to implement |
| 🇵🇱 PL | 🟡 found | UDT EIPA register (eipa.udt.gov.pl, SPA) | `/ajax/point_stats`, `/ajax/charging_stats`, `/ajax/nearest/…` discovered in the app bundle; base = `statistics.udt.gov.pl/s3/` | endpoints to probe |
| 🇱🇹 LT | 🟡 found | NAP "Nacionālā piekļuves punkta datu kopas" (data.gov.lt CKAN → transportdata.gov.lv) | EV card: `transportdata.gov.lv/lv/card/978835ee-f55b-481c-9791-ba0395d3619a` ("Elektroauto uzlādes infrastruktūra"); backend `transportdata.gov.lv/sc-backend` (SPA) | dataset located; data endpoint to resolve |
| 🇨🇾 CY | 🟡 found | data.gov.cy dataset 1081 | `https://www.data.gov.cy/sites/default/files/e-Charging%20Locations_0.csv` (cols: `Locatrion_Code, Municipality, Name, Address, Hours, Tel_No, No_of_Connectors, Latitude, Longitude` — **no power column**) | CSV verified; low value (no kW) — implement as fallback only |
| 🇦🇹 AT | 🟡 key | E-Control Ladestellenverzeichnis (via mobilitydata.gv.at) | `https://api.e-control.at/charge/1.0/` — free API key required (register: admin.ladestellen.at) | 401 verified; see `API_KEYS.md` |
| 🇩🇰 DK | ❌ blocked | NAP "data exchanger" (dataudveksler.app.vd.dk) | API bases found in `env.js` (businessservice/distribution); all endpoints 401 anonymously | SSO token needed; see `API_KEYS.md` |
| 🇭🇺 HU | ❌ empty | napportal.kozut.hu (Angular, config in `assets/app-config.json`) | `https://napportal.kozut.hu/napp-portal-proxy/api/Map/GetFillingStations` — works but returns `[]` (likely geo-fenced/behind the map's own params) | revisit later |
| 🇬🇷 GR | ❌ none | data.nap.gov.gr (CKAN) | no EV register present — only road weather/toll/MSS datasets | check the Hellenic Electricity / EVSE operators later |
| 🇮🇹 IT | ❌ blocked | piattaformaunicanazionale.it (GSE PUN, React) | `/chargers` is the SPA route; data API not exposed to anonymous clients | revisit: look for the PUN data portal (open data) |
| 🇸🇮 SI | ❌ none | nap.si (NAP, Realis CMS) | e-mobility section is informational; no public data endpoint found | check their data portal later |
| 🇪🇸 ES | ⚪ open | datos.gob.es catalog (MITECO CKAN behind it) | dataset 6ee8d46f-… / resource 8b73c0ea-… — MITECO host unreachable from this network | retry from another network |
| 🇵🇹 🇨🇿 🇸🇰 🇭🇷 🇷🇴 🇧🇬 🇸🇪 🇲🇹 | ⚪ open | — | not started | AFIR NAPs all exist; same pattern (CKAN/OCPI/DATEX II) expected |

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

## Open
- [ ] DE: pull the BNA register distribution endpoint from the mobilithek
      offer detail (or get the free key — `API_KEYS.md`).
- [ ] AT/DK: wire providers once the free keys arrive (`API_KEYS.md`).
- [ ] FR: implement the two-CSV join (static 84013 × dynamic 84098 on
      `id_pdc_itinerance`).
- [ ] PL: probe `eipa.udt.gov.pl` ajax endpoints.
- [ ] LT: resolve the transportdata.gov.lv data endpoint behind the SPA.
- [ ] Remaining countries (PT, CZ, SK, HR, RO, BG, SE, MT): follow the
      AFIR-NAP pattern (CKAN / OCPI / DATEX II).
