> **GitHub:** #203
* Status: done — no defect found; scope refined 2026-12-25: the master box selects **every operator with ≥1 HDV EVSE** (box == the per-row chip set)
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
to Top 20's. Scope decision (2026-12-25, with the user), **refined the same
day**: the user asked why the box shouldn't show *all* HDV-related EVSEs —
right, and the audit exposed a real inconsistency: **52 operators wear a
per-row truck icon** (each promising "show only this operator's HDV
locations") while the box selected only **11** (`oriented` = ≥2 HDV sites
**and** ≥25 % share). Box and chips disagreed.

**Fix (shipped):** the master box now selects `truckHdvKeys()` — every
operator with **at least one HDV-marked charger** — the exact set whose rows
wear the truck icon. `oriented` is no longer read by the box; it still steers
the per-row chip. Tier table = badge/identity layer; data rule = both the
chip and the box. Verified: box selection == chip set (52), 143 HDV sites
shown (was 71), every passing site `is_truck` at every slider band, uncheck
still == Top 20 semantics (all CPOs, full view). #203 closed.
