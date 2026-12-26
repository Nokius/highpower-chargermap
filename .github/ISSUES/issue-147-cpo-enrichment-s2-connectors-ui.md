# Issue 147 — CPO enrichment S2: connector count + breakdown in the map UI

**GitHub:** #221
**Status:** open (extraction done; UI read remaining)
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

## Cost
~half a day (UI read + tests). The expensive part — parsing every feed
format — is already paid for.
