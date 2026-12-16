# API keys / tokens — what unlocks the remaining countries

The app is **fully functional without any key**: 11 countries run on keyless
open data (CH, FI, NL, BE, IE, FR, PL, LT, **DE, SE, CY**). No key is read at
runtime anywhere.

Two countries are **blocked** because their only public feed answers `401` to
anonymous clients. Neither currently has a wired provider. Once a token is
available, a provider is added and wired into the ownership map — the
ownership rules then guarantee no duplicate points.

| Country | What unlocks it | Where to get it | Env var (when wired) | Notes |
|---|---|---|---|---|
| 🇦🇹 Austria | Eco-Movement token **or** none | `nap-at.eco-movement.com` DATEX II needs a token; alternatively the keyless **ladestellen.at** per-state XLS files | `AT_ECOMOVEMENT_TOKEN` | Either path works; the keyless XLS route needs a small XLS parser, the token route reuses the DATEX-II logic |
| 🇩🇰 Denmark | Transport Agency SSO/OAuth token | du-portal (`distribution.dataudveksler.app.vd.dk`), client `adeba8df-…`; the data endpoint `nap-dk.eco-movement.com/datex2/v1/locations` needs the resulting bearer | `DK_DISTRIBUTION_TOKEN` | The "public overview" the portal advertises is not actually public — metadata is, the data is not |

## Deliberately not using keys for (already live, keyless)

- **CH, FI, NL, BE, IE** — OCPI / AFIR open data (live).
- **FR, PL, LT** — national registers / publications, no auth (live).
- **DE** — Bundesnetzagentur Ladesäulenregister, a public CSV link published on
  the download page (live). No key, no subscription.
- **SE** — TrafficData.SE CKAN catalogue resolves the live Eco-Movement DATEX II
  resource; the URL's `token=…` is part of the *public* resource and rotates,
  so it is re-resolved every refresh. No account. (live)
- **CY** — Traffic4Cyprus XML, public. (live)
- **SI (Slovenia)** — keyless source *exists* (nap.si / Prometej IDACS, DATEX
  II) but its data URL is geo-restricted / behind a login; not wired yet.

## Not covered

- **SK (Slovakia)** — no keyless feed found (nap.si is Slovenia, not Slovakia).
- **chargecloud** — dropped as a source (redundant once the national registers
  are in place; see CHANGELOG).
