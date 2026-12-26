# Issue 147 — CPO enrichment S2: connector count + breakdown in the map UI

**GitHub:** #221
**Status:** DONE — shipped in v0.7.9 (2026-12-26). Approved design E: shape-coded per-socket marks (dot free / half-moon in use / cross broken / ring no-data), 6-cap + '+N' chips, legend in every popup and in the filter panel, opt-in per provider (S2_PROVIDERS, the 6 GB OCPI feeds). Widening the rollout is one line.
**Part of:** CPO enrichment pipeline (issue 144 / #218)

## Goal
The map popup shows how many sockets a site has and which standards,
e.g. `7 connectors: 6× CCS2 (400 kW), 1× CHAdeMO (50 kW)`.

## State
- **Extraction: DONE and tested.** `app/ocpi-map.js` (all 6 UK feeds),
  the NOBIL core (`no-nobil.js`, shared NO+SE) and
  `app/providers/de-bundesnetz.js` now emit `n_connectors` and
  `connectors_detail` (`[{type,n,kw}]`) alongside the existing fields.
  ~12,900/14,400 rows carry the breakdown. 126/126 tests green.
- **Remaining:** the small, isolated client change — read those two
  keys in `public/js/app.js`'s popup and render the line.

## Why shipping the data was already safe
The Go API serves Redis verbatim and the existing client ignores
unknown keys, so adding the fields was backward-compatible. This stage
is purely the UI read — no schema break, no migration.

## Reach
Every CPO on the extended feeds (UK ×6, DE, NO, SE). The remaining
registers are `to-add` cells in the S0 matrix and extend the same way.

## Acceptance
- Popup shows count + types for enriched rows.
- Shows nothing (no zero, no guess) for rows without the fields.
- Existing popup content unchanged otherwise.
- UI smoke tests extended.

## Decisions (2026-12-26, user-approved after mockups)
- **Layout: V2 (dots)** — one dot per socket, green = free / blue = in use /
  hollow = no live status; a free-count chip next to the dots is authoritative
  (dots are decorative). Chosen over rows/pills/bars.
- **Plug pictograms next to each type name** — hand-drawn 14 px inline SVGs
  (currentColor, one set for popup/filter list/CPO card): CCS2, CHAdeMO,
  MCS (hexagonal), Type 2, Type 1 + a dashed-circle fallback.
- **Pictogram tracking table** (full inventory from the dataset):
  CCS2 27,601 sockets (DE/SE/NO/GB) · CHAdeMO 2,670 (GB/NO/SE/DE) ·
  Type 2 1,036 (NO/GB/SE/DE) · MCS 45 (NO/SE/DE) · Type 1 8 (SE) ·
  "unspecified" 1 (SE — mapper bug, untrimmed NOBIL string, fix not icon) ·
  Domestic F 1 (DE — fallback today, own glyph if it ever grows).
  The audit tool's new-type check is the tripwire for any future type.
- **Freshness line in the popup** — "Data: fetched X ago" + the publisher's
  own update stamp where the feed provides one (e.g. Fastned DE: fetched 5 h
  ago, publisher updated 18 days ago — both shown, honestly).
- **Integration rule:** the rows go INSIDE the existing Leaflet popup
  (one popup per marker, nothing added) — the mockup map page demonstrates
  this against the real tile server.
- **Honesty rule (implemented in the data layer):** `status_known` per
  type row — OCPI rows are all-known (a "0 free" site is live-but-occupied),
  NOBIL rows are 0..n. Absent data renders "no status", never a zero.

## Cost
~half a day (UI read + tests). The expensive part — parsing every feed
format — is already paid for.
