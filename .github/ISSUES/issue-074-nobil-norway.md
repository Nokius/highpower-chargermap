# Issue 074 — NOBIL (Norway) live as the first NO provider

> **GitHub:** #133 — mirrors this file (imported 2026-12-24).

Status: **FIXED** (wired + verified against a real pull) · Severity: data-coverage · Milestone: 0.7.3

> **Related:** the NOBIL dump carries a per-EVSE `Vehicle type` attribute
> ("Rechargeable Medium or heavy truck" / "Rechargeable buses and trucks")
> that this provider currently discards. The 2026-12-25 raw-feed audit
> (issue-095 / #157) found it is populated for 938 truck/bus-class EVSEs
> (~191 stations) — a structured heavy-duty signal a future phase could parse
> instead of relying on site-name matching. See issue-095.

## What

Wire NOBIL — the Norwegian national charging register, operated by **Enova SF**
(the state's green-transition company) — as the first (and owner) Norway
provider. License is **CC BY 4.0**, so the data-sources page credits Enova/NOBIL.

Since **Oct 2025 NOBIL no longer includes DK/FI/IS** — the feed is Norwegian
stations only — so one key unlocks all of NO.

## Endpoint (recon, 2026-12-23)

- **Dump**: `https://www.nobil.no/api/server/datadump.php` — **POST-only**,
  form-encoded: `apikey=…&countrycode=NOR&fromdate=YYYY-MM-DD&format=json`.
  One request returns the whole country (~40 MB, `{"Provider","Rights",
  "apiver","chargerstations":[…]}`).
- **Search**: `search.php` (bbox / nearby) returned empty 200s for every
  param combination tried — unusable. The datadump is the data path.
- **Key**: passed as the `apikey` **request parameter** (the same way NOBIL's
  own client test page sends it) — not a header. Requested at
  `info.nobil.no/api`; issued **Mon/Wed/Fri**. Env var `NO_NOBIL_API_KEY`
  (NO_ prefix, consistent with the GB_ UK vars). Never in the repo (AGENTS.md).

## Record shape (typed attributes)

```
{ csmd: { id, name, Street, House_number, Zipcode, City, County,
          Position: "(lat,lon)", Operator, International_id: "NOR_01355",
          Number_charging_points, Station_status, Land_code, Updated },
  attr: { st: {…},
          conn: { "1": { <id>: {attrname:"Connector", trans:"CCS/Combo"},
                          <id>: {attrname:"Charging capacity", trans:"400 kW DC"},
                          <id>: {attrname:"EVSE UID", attrval:"14409"} }, … } } }
```

- A connector's **type and power live in the same `attr` group** → pair 1:1.
- Power is a string: `"400 kW DC"`, `"62,5 kW DC"` (decimal **comma**),
  `"22 kW - 400V 3-phase max 32A"`. `"DC"` in the string = DC.
- Connectors: CCS/Combo → `ccs2`, CHAdeMO → `chademo`, Type 2 → `type2`,
  Type 1 → `type1`, Tesla → `tesla`, MCS → `mcs`; biogas (LBG/`Biogas`) is
  non-electric → ignored.
- `Position` is usually `"59.9139,10.7514"` (decimal point) but occasionally
  `"59.9139,10,7514"` (decimal **comma** in the longitude) — the parser
  splits on the first comma, joins the rest with `.`. Out-of-globe values
  (a corrupt `(999,999)`) → dropped.

## What changed

- `app/providers/no-nobil.js` — new provider (POST datadump; `toCharger`
  mapper; `parsePosition`/`capacityKw`/`plugFromNobil` exported for the
  contract test). Completeness guard + date-chunked fallback for the
  truncated full dump (see below).
- `app/merge.js` — `OWNERSHIP.NO`, `PROVIDERS["no-nobil"]`, `COUNTRY_TO_PROVIDER.NO`,
  and a `NO` plausibility box (measured register extent `lat 58.0–71.0,
  lon 4.9–31.1` + margin = `[57.4, 71.7, 4.2, 31.8]`) so a corrupt point can't
  zoom the map to the corner of the earth (issue-019 class).
- `app/source-meta.js` — the `no-nobil` row (publisher **Enova SF — NOBIL**,
  CC BY 4.0, daily tier). The country label reads **Norway** (NOT "Norway
  (NOBIL)") — single-source country, so no source suffix (corrected 2026-12-23,
  see "Open" below); the source column already names NOBIL.
- `charge-map-chart/values.yaml` — NO added to `sync.countries`.
- `docker-compose.yml` — `sync-no` service (`NO_NOBIL_API_KEY` interpolated
  from `.env`; empty → NO contributes 0 markers, everything else runs).
- `tools/gen-sources-table.mjs` / `public/sources.html` — regenerated (NO
  row, no domain in the publisher cell — the Enova credit lives there).
- `public/index.html` tagline → **15 EU + UK + Norway + Türkiye**.
- `README.md`, `API_KEYS.md` (17 countries, the NO row), `DATA_SOURCES.md`
  (country-status row + decision-log entry).
- `.env` — `NO_NOBIL_API_KEY=__FILL_IN_NOBIL_API_KEY__` slot (git-ignored).
- `test/fixtures/nobil-nor.json` — a small representative dump (a 400 kW CCS
  + CHAdeMO multi, a 250 kW CCS, several AC-only, and a corrupt-coordinate
  record) so the mapper is pinned without the live key.
- `test/nobil-mapping.test.mjs` — the NOBIL mapper contract test (position /
  power / connector parsing, decimal-comma handling, corrupt-coordinate drop,
  DC-≥300 selection), added to the `npm test` list.
- **CPO branding** — hand-added to `public/js/cpo-logos.js` (per the issue-022
  convention, NOT the generator): 11 new NO keys (eviny, uno-x, kople,
  fastcharge, emes, posten, stella, asko, avinor, oslo, current) with official
  display names; logos acquired (32×32 PNG, `public/logos/`) for **Kople,
  Uno-X, FastCharge, EMES, Posten, Asko** (Eviny's site serves no favicon —
  letter badge). Existing logos cover Circle K, Shell Recharge, IONITY,
  Fastned (now a 6-country CPO), St1, Porsche, Tesla, Mer. The file pins are
  also recorded in `tools/research/cpo-rest.json` so a future generator run
  reuses them instead of orphan-pruning them.
- **Top 20** — `tools/cpo-top20.json` + `public/js/cpo-top20.js`: added the
  two NOBIL networks that are genuinely in Europe's top 20 by EVSE count,
  **Evinity (113)** and **Kople (26)**; `regenerate cpo-top20.js` from the
  seed (the hand-written file is what ships — the generator's orphan-prune is
  not run over the hand-curated logo set, issue-022).

## Connection quirks that shaped the provider

1. **The ~40 MB dump truncates mid-stream on this egress** (same class as the
   BNetzA proxy cap, issue-016). `load()` therefore validates that the JSON is
   complete (ends closed, `chargerstations` array intact) and, if not, retries
   once and then **falls back to date-chunked dumps** (`fromdate` = station
   `Updated` date, newest window first; a station's newest update wins).
2. **The server throttles rapid pulls to empty 200s** (observed after the
   initial pull; persists for minutes). Chunks are spaced ~25 s apart and a
   failing window is **skipped, not fatal** — the rest of the register still
   ships (and the last good cache is served).

## Verified

- `toCharger` on the fixture: 400 kW CCS/CHAdeMO multi → kept (passes
  `passesDataRule`); AC-only → `max_kw 0`, filtered by the 300 kW rule;
  the corrupt `(999,999)` record → dropped by `parsePosition`.
- `parsePosition`/`capacityKw`/`plugFromNobil` unit checks (incl. the
  decimal-comma cases `"62,5 kW DC"` and `(59.9139,10,7514)`).
- A **real** `datadump.php` pull (the real key) returned the full dump —
  **51 MB** in one 200 response. This egress truncates bodies above ~39 MB,
  so the local copy cut off at ~3,326 complete stations → **603 stations
  ≥300 kW** kept (607 before the coordinate backstop) on real operator
  strings (Circle 123, Evinity 113, Uno-X 83, Shell Recharge 59, IONITY 36,
  …), max **1.0 MW**, all within the NO plausibility box. The completeness
  guard correctly flags the cut-off body (and the date-chunk fallback covers
  it); on a deploy with a healthy egress the same request delivers the whole
  file and the count is simply higher.
- `npm test` green; `go test ./...` green (the Go API builds the countries
  list dynamically from `metadata:refresh`, so NO appears with no Go change).

## Open

- [x] **Country label** — read "Norway (NOBIL)" but NO now has exactly one
  source, so it should read **Norway** (single-source convention; the source
  column already says NOBIL). *(user request 2026-12-23; tracked here.)*
  **Fixed**: `source-meta.js` `no-nobil.countryLabel` → "Norway"; the table
  regenerated (`🇳🇴 Norway`). The end-user freshness list is unaffected (it
  shows country + publisher, not `countryLabel`).
- [x] **Non-public-locations note** — add a Norway note parallel to the UK
  one: the register also includes locations that are not open to the public
  (fleet, depot and truck chargers). The NOBIL dump carries no public/private
  flag, so we **disclose rather than filter**. Wording (option B, user-chosen)
  sits in a `<p class="hint">` below the sources table (where the UK note
  lives): *"The register also includes non-public locations (fleet, depot and
  truck chargers) — all of them appear here."* Plus the same sentence appended
  to `source-meta.js` `desc` for the API. *(user request 2026-12-23.)*
- ~~Data-freshness list showed Norway **without its flag**~~ — **fixed**
  (2026-12-23). Cause: the local cache entry had a corrupted
  `country: "\"NO\""` (quoted), and the flag helper only accepted exactly-2-char
  codes. Fixed two ways: `/api/status` now takes `country` from the source
  registry (same way it already takes publisher/url/format), so a corrupted
  cache entry can't strip the flag, and the freshness table's `flag()` strips
  stray quotes before checking length. Verified: all 21 rows render flags.
- **Confirm the full-NO count** on a deploy with a healthy egress (this box
  truncates at ~39 MB; the dump is ~51 MB — the chunk fallback covers the
  gap, a normal connection does not need it). The full dump will also lift
  smaller Norwegian operators (Uno-X, Kople, Posten…) past the 300 kW rule's
  per-point backstop, likely adding a few more markers.
- **Eviny logo** — the site (eviny.com / ww38.eviny.com) serves no favicon and
  403s asset probes; it currently uses the letter badge. A manually supplied
  official mark (or a working CDN path) would close this.
