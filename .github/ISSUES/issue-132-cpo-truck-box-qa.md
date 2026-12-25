> **GitHub:** #203
* Status: done — QA found no defect; scope decision 2026-12-25: **keep the superset** (tier table + data-verified operators)
* Area: `public/js/app.js` (truck box handlers + `passFor` HDV gate + `?debug` probe)

# Issue 132 — CPO-list truck box QA: HDV-only + provider scope, and Top-20-like uncheck

User QA request (2026-12-25): the truck (Heavy-duty CPO) checkbox in the CPO
list must (a) show **only** HDV-only and HDV-provider operators when checked,
and (b) **behave like Top 20** when unchecked. Track + investigate.

## QA result: no defect — 19/19 checks pass on dev AND live (v0.7.5)

Real UI clicks on the actual labels/inputs; counts measured via a
`?debug`-gated `window.__hpcm` probe that calls the exact `passFor()` the map
renders with (so "shown" = what the user sees, not what the selection is):

| step | dev (pre-release) | live v0.7.5 |
|---|---|---|
| home, all CPOs | 4,136 sites / 583 operators | 4,101 sites |
| truck box checked | **71 sites / 11 operators** | 38 sites |
| truck box unchecked | **4,136 sites / 583 operators** | 4,101 sites |
| Top 20 box unchecked (reference) | 4,136 sites / 583 operators | — |

The check matrix (all PASS on dev):

- check → box checked, selection == the 11 truck-oriented operators, rows mirror
- check → shown < home, and **every passing site is HDV-marked** (`shown == shownTruck`)
- the 5 mixed car+truck operators in the set (orlen, uno-x, st1, q8, kempower) do
  **not** leak their car fleet — the `is_truck` gate in `passFor` does the work
  (issue-129a)
- uncheck → box unchecked, ALL CPOs re-checked (583 rows), full 4,136-site view —
  byte-identical to the Top 20 uncheck behaviour (issue-046)
- back chip ("← Heavy-duty CPO · all operators") → all CPOs, box unchecked
- truck box checked *on top of* a single-CPO focus → selection becomes the truck
  set; unchecking again → all CPOs (not the old single CPO) — same rule Top 20
  follows for focus edits
- slider swept across bands while in the truck view → passing set stays 100%
  HDV-marked at every band (strict master view, issue-053/131f)
- zero page/console errors

## The one nuance: "HDV-only + HDV provider" = 8 operators, the box selects 11

The box selects the **truck-oriented set** (`truckOrientedKeys()`): the HDV tier
table (8 — milence/electrofleet/nanuq `only`, orlen/uno-x/st1/q8/kempower
`operator`) **plus 3 operators not in the tier table**: **yaway, g&v, evn**.
Those three qualify by the data rule (≥2 HDV-marked sites, ≥25% of their
≥300 kW fleet, intent-only signals at the 98% precision bar). That is the
documented design of issue-095 option A: the per-row truck chip and the master
box both select exactly this set; the tier table adds the *badge*, the data
adds the *sites*.

**Decision needed (with the user):**
1. **Keep the superset** — close as confirmed-correct (docs already say so), or
2. **Restrict the master box to tier-table operators** — yaway/g&v/evn drop out
   of the box (−3 operators, their ~9 HDV sites; still reachable via the per-row
   truck icon). The box label would then read exactly "HDV-only + HDV provider".

## Artifacts

- `window.__hpcm` debug probe in `public/js/app.js` (`?debug`-gated, 15 lines,
  no-op without the param): `cpo() count() countTruck() truckKeys() slider() setSlider(i)`
- QA scripts (kept in the sandbox, not the repo): `truckbox-qa.mjs`
  (the 19-check matrix), `truckbox-keys.mjs` (tier vs data-verified breakdown),
  `truckbox-visual.mjs` (screenshots)
- `tools/classify-hdv.mjs` re-derives the same candidates from the dataset

## Resolution

QA complete: the box behaves as intended and the uncheck path is byte-identical
to Top 20's. Scope decision (2026-12-25, with the user): **keep the superset** —
the master box selects the full truck-oriented set (HDV-only + HDV-provider +
data-verified operators). Rationale: the data-verified three (yaway, g&v, evn)
clear the same 98% intent-signal bar as the per-row truck chip, and their HDV
sites are exactly what a heavy-duty driver needs; the tier table stays the badge
/ identity layer, the data rule the site layer. Docs already state this
(issue-095 option A). No code change. #203 closed.
