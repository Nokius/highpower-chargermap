# Issue 086 — /sources lead paragraph: longer, accurate, a touch more technical

> **GitHub:** #148 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) — version **C** applied, extended with the UK/PCPR sentence · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

The `.lead` paragraph at the top of the sources page is thin. The user wants
a **better, longer** one that may carry light technical points (EVSE,
threshold) and states **which countries we support**. Facts verified from
`app/source-meta.js` + the live cache before writing:

- **18 countries**: 14 EU member states (AT BE CY DE FI FR GR IE LT MT NL
  PL PT SE) **plus** Switzerland, the UK, Norway, Türkiye.
- **22 sources** (national registers, EU AFIR access points, operator
  open-data).
- **~11,840 chargers ≥300 kW** in the live dataset; max **1 MW**.
- Two-tier refresh: live availability feeds **every 6 h**, large static
  registers **daily**.
- Availability is operator-reported and can lag.

## Note — pre-existing tagline bug

`public/index.html` tagline reads **"15 EU + UK + Norway + Türkiye"**, but
the live set is **14 EU + Switzerland + UK + Norway + Türkiye** — it counts
Switzerland as an EU member. Total (18) is correct either way. Fix to
"14 EU + Switzerland, UK, Norway + Türkiye" (or "14 EU + 4 more").

## Drafts (pick one; all replace the current 4-sentence lead)

### A — Balanced (recommended)
This map plots ultra-fast EV chargers across **18 European countries — 14
EU member states plus Switzerland, the UK, Norway and Türkiye**. It
currently shows around **11,800 chargers**, each drawn from an official
national register, an EU AFIR access point, or an operator's own open-data
feed. We only map **DC fast chargers of at least 300 kW** (an **EVSE** —
Electric Vehicle Supply Equipment), up to full **1 MW** megawatt-class
chargers, so the map is a view of the very fastest stations rather than
every socket. Availability is pulled straight from the operators: **live
feeds refresh every six hours**, the large static registers refresh daily,
and the status shown is the operator's last report — a charger marked
in use or unknown may in fact be free. Every marker links back to the exact
register or feed it came from; the table below lists all 22 sources.

### B — More technical
Each marker on this map is a single **EVSE** — an Electric Vehicle Supply
Equipment point, i.e. one high-power DC charging socket — and we only plot
those rated at **300 kW or more**, up to the **1 MW** "megawatt" chargers
now appearing in the fleet. That threshold is what makes this an
**ultra-fast** map: it deliberately excludes the slow AC and low-power DC
sockets that dominate a normal charging map. Today it covers **18
countries — 14 EU member states plus Switzerland, the UK, Norway and
Türkiye** — from **22 official sources**: national charging registers, the
EU **AFIR** (Alternative Fuels Infrastructure Regulation) access points,
and operator open-data feeds exchanged over standard formats such as
**OCPI** and **DATEX II**. Freshness runs on two tiers: live availability
feeds are re-pulled **every six hours**, while the large static registers
are re-fetched **once a day**. Availability is reported by the operators
themselves, so it can lag reality — an "in use" or "unknown" status may
not be current. Every marker links to the specific register or feed behind
it, and the full source list is in the table below.

### C — Middle (less technical than B)
This map shows **ultra-fast EV chargers — DC chargers of at least 300 kW,
up to 1 MW** — across **18 countries: 14 EU member states plus
Switzerland, the UK, Norway and Türkiye**. Every point is a single charger
(**EVSE**) drawn from an official source: a national charging register, an
EU **AFIR** access point, or an operator's open-data feed. Data is kept
current on a **two-tier schedule** — live availability feeds refresh
**every six hours** and the larger static registers refresh daily.
Availability comes straight from the operators and may lag real-time
status, so a charger shown as in use or unknown might actually be free.
Each marker links to the register or feed it comes from, and the table
below lists all 22 sources.

## Resolution

Version **C** applied, with one extension per user request: a sentence
grounding the **UK** in the **Public Chargepoint Regulation (PCPR)** — the
national charge point register the regulation requires operators to keep up
to date, cast as the UK equivalent of AFIR's role in member states (and
accurate: UK coverage combines the PCPR register with operator feeds).
Verified in a real browser, no page errors.

### Still open

- The `index.html` tagline says "15 EU + UK + Norway + Türkiye" — the live
  set is **14 EU + Switzerland + UK + Norway + Türkiye** (Switzerland is not
  an EU member; total 18 is correct either way). Awaiting user decision.
