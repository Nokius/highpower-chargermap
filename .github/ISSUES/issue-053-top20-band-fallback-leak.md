# Issue 053 — Top 20 view ignores the selected band (per-CPO fallback leak)

> **GitHub:** #112 — mirrors this file (imported 2026-12-24).

**Status:** FIXED
**Severity:** high (shows chargers the user explicitly filtered out)

## Problem

With **all CPOs** selected and the slider at **1 MW (1000 kW)** the map
correctly shows 14 stations. Checking **Top 20** then shows **611** — of
which **607 are below 1 MW** (bp@600, ionity@600, fastned@600, …). The
issue-048 per-CPO band fallback was being applied to every one of the 20
operators, widening each down to its own largest band, so the 1 MW filter
was effectively ignored in the Top 20 view.

The fallback exists to keep a *focused* one/few-CPO view from going empty
when that CPO has nothing in the selected band. It is wrong for a broad
multi-operator view where the band is the user's explicit selection.

## Fix

`viewEngine.passFor` now skips the per-CPO fallback when `topFocus` is
set (the Top 20 view) and applies the strict band: a charger shows only
if `max_kw >= selected band`. Single- and multi-CPO focus keep the
fallback (issues 048/052); all-operators and country views are untouched
(`passFor` == `passes` there).

## Verification

- All CPOs: 400→2926, 500→173, 700→26, 1000→14, 1200→8 (unchanged).
- Top 20: 300→6288, 400→1471, 500→65, 700→6, **1000→4, 1200→4** — exactly
  the Top-20 chargers at/above the band (the only ≥1 MW top-20 owners are
  ORLEN's 4). Zero chargers below the band displayed.
- The exact repro (all → 1 MW → Top 20) yields 4, not 611.
