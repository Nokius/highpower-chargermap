# Issue 068 — label the Eco-Movement UK row "United Kingdom (Eco-Movement)"

> **GitHub:** #127 — mirrors this file (imported 2026-12-24).

**Status:** FIXED
**Priority:** low — display clarity on the data-sources page
**Fixed by:** this change (2026-12-23)

## Report

The data-sources page shows two UK rows: "United Kingdom" and
"United Kingdom (MFG)". The first one is the Eco-Movement PCPR feed —
but its row label doesn't say so, so neither users nor we can tell at
a glance which network a row tracks. The publisher column says
"IONITY GmbH, via the Eco-Movement charge point register", which helps,
but the country cell should carry the same distinction the MFG row has.

## Fix

`gb-eco-movement`'s `countryLabel` is now **United Kingdom (Eco-Movement)**
(`app/source-meta.js`). The label flows through both deployment shapes
(Node `/api/status` and the Go API) into both tables — the static
"Live countries" table (regenerated) and the dynamic "Data freshness"
table. The Go contract fixture carries the same label.

## Follow-up to keep connected

- When more UK fleets come via the Eco-Movement register (issue-066's
  multi-token design), the row stays "United Kingdom (Eco-Movement)"
  and grows — the label is the *source*, not the CPO.
- If a third UK feed ever appears (e.g. OSM or another operator's open
  endpoint), the pattern is already set: its own row + its own
  `countryLabel`.
