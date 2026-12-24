# Issue 079 — /sources page leaks feed-mechanics jargon to end users

> **GitHub:** #138 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

The sources page is for **end users** (rule from issue-013-era conventions:
no technical jargon). Two spots still describe *how* the data is fetched
rather than *what* the user gets:

1. The UK hint below the sources table:
   > “…from the national charge-point register (per operator: IONITY and
   > evyve), MFG's open feed, Fastned's own UK API, Be.EV via the Fuuse
   > open-data proxy and Osprey Charging's own API.”

   “per operator”, “open feed”, “API”, “open-data proxy” are fetch-mechanics
   terms; the table's publisher/source columns already name each provider.

2. The same jargon reappears in the **Technical notes → “UK coverage”**
   bullet (“the national register read per operator (IONITY and evyve), MFG
   EV Power's open feed, Fastned's own UK API, Be.EV via the Fuuse
   open-data proxy…”).

## Fix

Both reduced to plain language — the hint keeps the per-operator charger
counts (that's what a reader cares about), the bullet keeps the
“coverage grows as more operators are added” point. No mechanism terms
(API / feed / proxy / per operator) remain in either place. The table
itself (publisher, source, format, link) is the appropriate level of
detail and is unchanged.
