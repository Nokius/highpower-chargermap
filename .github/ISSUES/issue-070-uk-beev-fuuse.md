# Issue 070 — UK (GB): Be.EV via the Fuuse open-data proxy

> **GitHub:** #129 — mirrors this file (imported 2026-12-24).

**Status:** FIXED — live with 20 chargers ≥300 kW (2026-12-23)
**Priority:** medium (new UK coverage)

## What Be.EV provides

Be.EV (be-ev.co.uk) publishes its network through Fuuse's open-data
proxy — **keyless**, OCPI 2.2 envelope (`status_code`/`data`,
`operator.name`, string lat/lon, `evses[].connectors[]` with
`max_electric_power` in watts), so it reuses the shared `ocpi-map.js`:

- `GET https://api.fuuse.io/opendata/b1a1caa4-44f8-44b7-8147-17288e5164d4/location`
  (the proxy serves the full set in one page — 627 locations; the
  endpoint is the singular `/location`, not `/locations`)
- `GET …/tariff` — present but not needed for the map

It is a distinct publisher from the other three UK providers (Eco-Movement
PCPR, MFG, Fastned's own API), hence its own provider `gb-be-ev`.

## Feed characteristics (verified 2026-12-23)

- 627 locations, all GBR, operator "Be.EV" (a dotted brand name → CPO
  key `be.ev`; the manifest carries the dual key `be.ev` per the
  E.Leclerc convention so the logo/dot resolves)
- Be.EV is predominantly AC: only **20 sites carry a DC ≥300 kW
  connector** (all exactly 300 kW, CCS2/CHAdeMO; the rest of the network
  is 3-phase AC ≤22 kW) → those 20 are the map's survivors
- Aggressive rate limiting (1015 / 429 on a second quick call) → one
  pull per day, with escalating back-off on 429 (same pattern as gb-mfg)

## One CPO, four feeds

Be.EV is a UK-only operator in our data; its 20 chargers are added to the
GB slice. The CPO shows in the filter as **Be.EV** with its green "BE.EV"
favicon (be-ev.co.uk, downscaled to the 32×32 standard).

## Wiring (as shipped)

- [x] `app/providers/gb-be-ev.js` — keyless, single GET on `/location`,
  429-aware, `file://` override for tests, ids `gb:beev:<loc.id>`
- [x] `merge.js` — fourth provider for GB
- [x] `source-meta.js` + generated `public/sources.html` — the fourth UK
  row "United Kingdom (Be.EV)"
- [x] `public/js/cpo-logos.js` + research JSON — `be.ev` display name
  "Be.EV", logo `logos/be-ev.png`, domain `be-ev.co.uk`
- [x] compose `sync-gb` + Helm already cover it (the worker loads every
  provider registered for the country)
- [x] Go status fixture — fourth `gb-*` row (contract-tested)

## Verified live (2026-12-23)

- 627 locations → **20 chargers ≥300 kW** (300 kW CCS2/CHAdeMO; e.g.
  "Asda Express Toller Lane", Manchester)
- `/api/status` row `gb-be-ev`: 627 fetched / 20 kept, no error
- The "Be.EV" CPO row in the filter shows the green favicon; GB total
  rises accordingly; `npm test` and `go test` pass

## Display

- Data-sources page: fourth UK row "United Kingdom (Be.EV)", keyless,
  daily — publisher "Be.EV (via the Fuuse open-data proxy)"
- CPO filter: "Be.EV" with its favicon
