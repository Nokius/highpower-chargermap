# Issue 060 — Top 20 list refactored to "largest by EVSE count" (ChargeViz)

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
absent from the dataset, so `public/js/cpo-top20.js` now lists the **19
of the 22** entries we actually have chargers for (Eviny, InstaVolt and
Iberdrola are not in our data — the file's header says so, and the source
list is kept complete so those reappear automatically if a provider adds
them). Note: Powerdot is keyed `power` in the data (the first-word
normaliser), so the top-20 list uses the `power` key, not `powerdot`.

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

- The Top 20 block now shows the 19 present operators in the source's
  order (Tesla, EnBW, Powerdot, …, Recharge last of the block).
- Checking "Top 20" focuses exactly those 19 (back chip "← Top 20 ·
  all operators"); the full regression passes, zero console errors.
- Follow-up: the first pass used the display name "powerdot" as the data
  key; the actual key is `power` (first word of "Powerdot"), so Powerdot
  was silently dropped from the served list. Fixed by keying it `power`
  and capitalising the display name to "Powerdot".
