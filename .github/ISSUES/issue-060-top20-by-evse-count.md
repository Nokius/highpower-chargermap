# Issue 060 — Top 20 list refactored to "largest by EVSE count" (ChargeViz)

> **GitHub:** #119 — mirrors this file (imported 2026-12-24).

**Area:** CPO list / Top 20
**Status:** FIXED
**Reported by:** user (2026-07-13), source list provided as
https://gist.github.com/Nokius/2774ed57a49b86779d0b262beb63b01f

## Problem

The "Top 20" block ordered CPOs by *brand awareness* (a hand-crafted
"most recognised in the EV-driver community" list). The user provided a
data-driven ranking — Europe's largest fast-charging CPOs by **EVSE count
(≥100 kW)**, from the ChargeViz treemap (23 European countries, as of
5 Dec 2026) — and asked for the list to be refactored to that source.

## Fix

`tools/cpo-top20.json` (the source of truth) is now the 22 rows of the
provided list, in the source's order:

Tesla, EnBW, Powerdot, IONITY, BP Pulse\*, Allego, Electra, Shell
Recharge, Circle K, TotalEnergies, E.ON, Izivia, Fastned, Eviny, EWE Go,
InstaVolt, Atlante, Mer, Plenitude, Lidl, Iberdrola, Recharge
(\* bp pulse includes Aral pulse — our `bp` key covers it).

The generator's top20 emit keeps the curated order and only drops keys
absent from the dataset, so `public/js/cpo-top20.js` now lists the **21
of the 22** entries we actually have chargers for (only InstaVolt is not
in our data — it is a UK operator and we cover no UK countries; the file
header says so, and the source list is kept complete so it reappears
automatically if a provider adds it). Several source names map to
different data keys (the first-word normaliser): Powerdot is keyed
`power`, Eviny is keyed `bilkraft` (its BNetzA-registered legal name),
and "Iberdrola | bp pulse" is keyed `charging` (the operator string the
PT Mobi.e register uses for it — issue-062). The top-20 list uses those
keys, not the display names.

## User-facing text changes

The "brand awareness" wording no longer matches the data, so:

- section header: "Top 20 — brand awareness" →
  **"Top 20 — largest by EVSE count (≥100 kW)"**
- detail card stat: "top-20 brand" → "top 20 by EVSE count"
- README feature list updated to match

No test asserted on the old wording.

## Other top lists checked

The Top 20 block is the only user-facing ranked list. `tools/research/
cpo-top60.json` / `cpo-rest.json` are generator *inputs* for display
names and logos (not a displayed ranking) and need no change.

## Verification

- The Top 20 block now shows the 20 present operators in the source's
  order (Tesla, EnBW, Powerdot, …, Eviny at #14, …, Recharge last of the
  block).
- Checking "Top 20" focuses exactly those 20 (back chip "← Top 20 ·
  all operators"); Eviny's row spotlights its 81 German stations.
  The full regression passes, zero console errors.
- Follow-up 1: the first pass used the display name "powerdot" as the
  data key; the actual key is `power` (first word of "Powerdot"), so
  Powerdot was silently dropped. Fixed by keying it `power` and
  capitalising the display name to "Powerdot".
- Follow-up 2: Eviny was likewise dropped — **not** because we lack its
  data, but because its German stations are registered under the legal
  name "Bilkraft" in the BNetzA register, so they normalise to the
  `bilkraft` key (already displayed "Eviny"). The list now keys it
  `bilkraft`; "Iberdrola | bp pulse" is keyed `charging` (issue-062); only InstaVolt is genuinely absent.
