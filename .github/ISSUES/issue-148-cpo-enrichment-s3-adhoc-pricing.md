# Issue 148 — CPO enrichment S3: adhoc pricing in the map UI

**GitHub:** #222
**Status:** open
**Part of:** CPO enrichment pipeline (issue 144 / #218)

## Goal
Where a feed publishes adhoc tariffs, the popup shows the price,
e.g. `Adhoc: 0.658 GBP/kWh`.

## State (from the S0 matrix)
- **Ready for 3 UK feeds:** Fastned (tariffs endpoint live-verified:
  0.6583 GBP/kWh + 20% VAT), Osprey, Gridserve. Same OCPI tariff shape
  on all three hosts — one mapper change, three feeds.
- **n/a:** NO/SE (national registers carry no price field), DE and
  most registers. The UI renders "no public adhoc price" — never a
  blank, never a guess.

## Work
1. Provider-side fetch of the per-feed tariff at sync time
   (Fastned proven; verify Osprey + Gridserve — same shape expected).
   Stored as `adhoc_price {kwh, currency, asOf}`.
2. The popup line.
3. Sources-page footnote: the price is the feed's published adhoc rate.

## Cost
~1–2 days total (fetch + UI + tests). Cheaper than it looks because the
OCPI tariff shape is identical across the three UK hosts.
