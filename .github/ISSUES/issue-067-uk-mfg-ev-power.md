# Issue 067 — UK: add MFG EV Power (keyless OCPI feed, own provider)

> **GitHub:** #126 — mirrors this file (imported 2026-12-24).

**Area:** Data source — United Kingdom (second provider for GB)
**Status:** DONE (live — 127 UK chargers via the MFG OCPI feed; the 12-24 import closed this)
**Requested by:** user (explicit, 2026-12-23)
**Feed:** `https://opendata.motorfuelgroup.net/locations` (keyless, no token)
**Note from user:** MFG publishes to the PCPR endpoints but is **not** an
Eco-Movement provider — it is MFG's own open-data publication, so it gets its
own provider + its own row on the data-sources page.

## The feed (verified 2026-12-23)

- Same OCPI 2.2 envelope as the Eco-Movement PCPR:
  `{timestamp, status_code: 1000, status_message, data: [ locations ]}` —
  the existing location→charger mapping applies 1:1 (`GBR`, string lat/lon,
  `operator.name` = "MFG EV Power", evses/connectors with `max_electric_power` W,
  `power_type`).
- **608 locations**, all GBR, all operator "MFG EV Power"; location ids unique
  within the feed (3–625) → charger id `gb:mfg:<location.id>`.
- Connectors: 2,272 CCS2 + 823 CHAdeMO; max power in feed **600 kW**.
- Through our dataset rule (DC-capable, ≥300 kW, plausibility, ~11 m de-dupe)
  **127 chargers** survive (300–400 kW sites; a few 500–600 kW CHAdeMO sites
  are excluded by the plausibility/power guards — to be confirmed against the
  final merged set).
- **Paging:** the endpoint ignores `limit` (returns the full list) and
  rejects `offset` (429). So: one GET `/locations` per refresh.
- **Rate limit:** aggressive — my probing triggered HTTP 429
  `{"statusCode":429,"message":"Rate limit is exceeded. Try again in 30
  seconds."}` (note: camelCase `statusCode`, a different error shape than the
  PCPR's). One pull per day sits far below it; the provider backs off on
  429 (≥30 s, escalating) and throws a `RATE_LIMIT:`-prefixed error only if
  every retry is still limited, so the merge layer backs the source off for
  5 h instead of hammering it.
- No human page at the feed root (404) and no reachable corporate site found
  → the Link column documents the feed URL as the publication, per the
  issue-014 convention.

## Design decision — GB becomes a two-provider country

The repo's ownership model is "one provider owns a country"
(`OWNERSHIP` / `COUNTRY_TO_PROVIDER` / `providerForCountry`, per-country Redis
hashes `chargers:GB` + `metadata:sources:GB`, the per-country sync worker,
and the Go API's country list built from those keys). Two providers for GB
needs a minimal, honest generalization:

- **`gb-eco-movement` stays GB's primary owner** (registered first, and the
  national-register side). `OWNERSHIP.GB` / `COUNTRY_TO_PROVIDER.GB` keep it.
- **`gb-mfg` is a secondary provider** (new `PROVIDERS` entry,
  `countries: ["GB"]`). The merge layer's ownership backstop accepts the
  owner **or any provider registered for that country** — a foreign provider
  still can't dump points into an owned country.
- **Single-container mode:** no model change needed — `mergeAll` already
  loops all providers; MFG just joins the combined set with its own
  backoff/failure handling.
- **Micro-service mode** (the real change): the `sync-gb` worker writes
  **both** providers into one `chargers:GB` hash (IONITY + MFG, after the
  de-dupe) and writes **two** freshness hashes: `metadata:sources:GB`
  (primary, as before) and `metadata:sources:GB:mfg` (MFG). The Go API
  builds the charger cache from `chargers:*` (no change) but lists a country
  once — it now ignores the `:mfg`-suffixed metadata key in the *country*
  list while still surfacing it in `sources` (→ two UK rows on /sources:
  "United Kingdom" and "United Kingdom (MFG)").
- Both UK providers are **daily** tier → the one `sync-gb` cron covers both.

## CPO / display

- `cpo` = `mfg` (the first-word normaliser of "MFG EV Power"); the
  CPO_LOGOS manifest gets a **hand-maintained display entry** per the
  issue-022 convention (the generator must not drop/rename it — it is
  curated, not research-derived): `"mfg": { display: "MFG EV Power",
  file: "logos/mfg.png", domain: "www.motorfuelgroup.com" }`. They offer
  no logo package, so the favicon from their own site is used (192×192
  asset downscaled to the 32×32 standard); the domain links the row and
  detail card to www.motorfuelgroup.com.
- MFG is not in the Top 20 list (not a top-20 CPO in the research data) —
  no change to `cpo-top20.js`.

## Tasks

- [x] `app/providers/gb-mfg.js` (single GET, 429-aware, mapping reused,
      `gb:mfg:<id>` ids, `file://` override for the test)
- [x] `merge.js`: secondary-provider ownership (backstop + doc)
- [x] `app/source-meta.js`: `gb-mfg` row (daily tier)
- [x] `app/sync-country.js`: multi-provider per-country write
      (`chargers:GB` + `metadata:sources:GB:mfg`)
- [x] `api/main.go` + `api/status_test.go`: country list ignores suffixed
      metadata keys; sources keep both rows (case preserved so the client
      can name them)
- [x] Client: `sources-freshness.js` names "United Kingdom (MFG)"; /sources
      page: generated table + UK hint/bullet updated for IONITY + MFG
- [x] `tools/gen-sources-table.mjs`: MFG link = the feed URL
- [x] compose `sync-gb` + Helm cronjob: worker covers both providers
- [x] Docs: DATA_SOURCES.md (row + decision log), API_KEYS.md (MFG keyless),
      README country line, research file
- [x] `test/gb-mapping.test.mjs` (or a sibling): MFG mapping pinned in CI
      (file:// sample, no network)
- [x] Full regression: `npm test`, `go test ./...`, live boot, /sources render

## Counts to verify after merge

- GB total = 88 (IONITY) + ~127 (MFG) − any colocated ~11 m duplicates
  (strongest charger wins those).
- /sources shows both UK rows, both "fresh", no error.
