# API keys / tokens — what unlocks the remaining countries

The app is **fully functional without any key you register**: 14 countries run
on keyless open data (CH, FI, NL, BE, IE, FR, PL, LT, DE, SE, CY, PT, GR, MT)
and AT uses the public web-app key that ladestellen.at ships in its own JS
bundle (no account needed — a self-registered key can be substituted). No key
is read at runtime that requires a signup.

One country is **blocked** because its only public feed answers `401` to
anonymous clients. Once a token is available, a provider is added and wired
into the ownership map — the ownership rules then guarantee no duplicate
points.

| Country | What unlocks it | Where to get it | Env var (when wired) | Notes |
|---|---|---|---|---|
| 🇩🇰 Denmark | Transport Agency SSO/OAuth token | du-portal (`distribution.dataudveksler.app.vd.dk`), client `adeba8df-…`; the data endpoint `nap-dk.eco-movement.com/datex2/v1/locations` needs the resulting bearer | `DK_DISTRIBUTION_TOKEN` | The "public overview" the portal advertises is not actually public — metadata is, the data is not |

## Optional key (already live without one)

- **AT (Austria)** — the E-Control register export at `www.ladestellen.at/api/point-data-export/xlsx`
  is called with the `apikey` header. The app ships the *public* key the
  ladestellen.at front-end uses (embedded in its JS bundle); the API is
  origin-gated, so the request also sends `Referer: https://www.ladestellen.at/`.
  Registering at `admin.ladestellen.at` gives you your own key — put it in
  `AT_LADESTELLEN_API_KEY` to use it instead. Nothing breaks if the public
  key is ever revoked: the provider then fails and the last good cache is
  served (the normal fallback).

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
