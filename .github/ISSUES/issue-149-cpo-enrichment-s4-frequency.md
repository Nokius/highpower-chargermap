# Issue 149 — CPO enrichment S4: higher-frequency pulls for live feeds

**GitHub:** #223
**Status:** open
**Part of:** CPO enrichment pipeline (issue 144 / #218)

## Goal
Feeds that carry *live* state (availability, adhoc price where present)
refresh more often than the daily tier — without rate-limit damage or
useless churn on feeds that can't change intraday.

## What the S0 matrix says
- **Live availability today:** all 6 UK OCPI feeds + FR.
- **NO/SE:** status lives in the daily bulk file — sub-daily pulls
  re-download the same file.
- **Static registers** (DE, CH, PL, …): the value is the register's
  publication date, not our poll rate. Sub-daily polling adds zero
  signal.

## Design sketch
A second, shorter tier for the live feeds (e.g. 1 h). The volume
canary records per-country counts per version, so a regression is
visible within the poll interval, not at the next release.

Rate-limit behaviour must be characterised first: Eco-Movement already
429s under sequential page pulls (the retry/backoff handles it, but the
tier decision needs the numbers).

## Acceptance
- Freshness on the live feeds improves measurably.
- No 429 storms (canary + upstream behaviour).
- Static registers untouched.
