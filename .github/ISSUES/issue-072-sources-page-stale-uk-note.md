# issue-072 — Data-sources page still describes a two-operator UK

> **GitHub:** #131 — mirrors this file (imported 2026-12-24).

- **Date:** 2026-12-23
- **Status:** FIXED
- **Type:** docs (end-user data-sources page)
- **Part of:** 0.7.3 (PR #59)

## Report

After Fastned (issue-069), Be.EV (issue-070) and evyve (issue-071) landed,
the static text on the public data-sources page still described the UK as
IONITY + MFG only:

> "UK: IONITY's high-power fleet (~88 chargers ≥300 kW) and MFG EV Power's
> network (~127 chargers ≥300 kW) — more UK operators will be added as
> their data is included."

and the "UK coverage" bullet listed only IONITY and MFG.

## Fix

Both texts now list the five operators and the four distinct sources they
arrive on — in plain English (the page is for end users, no token/OCPI
jargon):

- IONITY (~88), evyve (~8), MFG EV Power (~127), Fastned (~40) and Be.EV
  (~20) — **283 chargers ≥300 kW**
- Sources: the national charge-point register (per operator — IONITY and
  evyve), MFG's open feed, Fastned's own UK API, and Be.EV via the Fuuse
  open-data proxy

The generated table already carried all four rows (regenerated in the
provider commits); only these two hand-written notes lagged.

## Note for future provider work

`tools/gen-sources-table.mjs` regenerates only the table block; the hint
paragraph and the coverage bullets are static. Adding a UK (or any
country's) operator with a new source row should also re-check that text.
