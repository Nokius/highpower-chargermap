# Issue 062 — "Iberdrola | bp pulse" in the Top 20: present in PT as the "charging" key

> **GitHub:** #121 — mirrors this file (imported 2026-12-24).

**Area:** CPO list / Top 20
**Status:** FIXED
**Reported by:** user (2026-12-23)

## Question

The ChargeViz source list (issue-060) has a row "Iberdrola | bp pulse"
(2.1K EVSEs ≥100 kW, #21). It was missing from our Top 20 — why?

## Investigation (2026-12-23)

1. **"bp pulse" itself IS in the list** — #5, keyed `bp` (596 stations:
   562 DE incl. all "Aral Pulse", 27 FR, 5 NL, 2 AT). The gist footnote
   "bp pulse includes Aral pulse" matches: the German Aral Pulse stations
   fold into the same `bp` key.
2. The user pointed to a 1 MW site at **Avenida do Emaús nº 5, Vila
   Franca de Xira** shown as "IBERDROLA | BP PULSE" in PT. In the raw
   Mobi.e register that station ("A01 - Nó 3A - Plataforma Logística
   Lisboa Norte #1", 1000 kW CCS) carries the raw operator string
   **"Charging Together"** (partyId FCT).
3. Our manifest **already** maps the first-word key `charging` to the
   display name "IBERDROLA | BP PULSE" (logo `charging.png`) — i.e. the
   entity is in our data under the key `charging`: 355 raw PT stations,
   49 of them ≥300 kW DC in the dataset (43 ≥400 kW, incl. the 1000 kW
   Emaús site).
4. The **separate** operator string `IBERDROLA` in the same register
   (197 stations) is a different, smaller fleet: 176 AC-only, the 21 DC
   ones top out at 180 kW — none reach the 300 kW threshold. The Top 20
   list had keyed the gist row `iberdrola` (→ 0 chargers, silently
   dropped) instead of `charging`.

## Fix

`tools/cpo-top20.json` position 21 now keys **`charging`** (the
operator string the PT register uses for the Iberdrola | bp pulse
network) instead of `iberdrola`. The served `cpo-top20.js` therefore
lists the 21 of 22 ranked operators present in the data — only
**InstaVolt** (a UK CPO; we cover no UK countries) is absent. The
block shows it at #20 displaying "IBERDROLA | BP PULSE" with its logo
and the top badge; the Top 20 view focuses all 21 (1,290 stations at
400 kW).

## Correction

My first pass at this issue wrongly concluded "no matching data": I
had looked only for the literal operator string "Iberdrola" and
missed that the 1 MW PT sites belong to the `charging` key, whose
display name already reads "IBERDROLA | BP PULSE". The data was there;
only the list's key was wrong.
