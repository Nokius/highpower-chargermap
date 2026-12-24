# Issue 048 — Focusing a CPO with no charger in the selected band shows an empty map

> **GitHub:** #107 — mirrors this file (imported 2026-12-24).

**Status:** FIXED
**Severity:** medium (a CPO focus is a dead end for any operator whose
max power is below the band — 241 of 484 CPOs at the default 400 kW band)
**Found:** user report (2026): "when searching for a CPO and selecting one
that has no charger at 400 kW, the map shows empty — show its chargers at
the next smaller available value instead."

## Problem

The zoom-ladder filter is `passes(c) = activeCpos.has(c.cpo) &&
c.max_kw >= KW_STEPS[slider.value]`. A CPO focus (`focusCpo` / selecting a
single CPO via the list) draws exactly the chargers that pass this test. If
the focused CPO has **no charger in the selected band** — e.g. **varo**
(max 396 kW) at the default 400 kW band — zero chargers pass and the map is
blank, with the chip still pointing at the (empty) focus. The same CPOs are
invisible in the all-operators view too, but there that is expected (the
band is a filter); in a *focus* it reads as a bug, because the user asked
to see that operator.

241 CPOs have a max below 400 kW (varo, kia, van, road, mick-e, kaufland,
load, g.leclerc, eponet, nero, nxt50five, …), so the dead-end is common,
not an edge case.

## Spec

- **A CPO focus never lands on an empty map because of the band.** When the
  focused CPO has no charger in the selected band, render it at the **next
  smaller available value**: the highest band ≤ the selected one in which
  the CPO has at least one charger ("next smaller available value").
- **The fallback is scoped to the CPO focus.** It applies only while
  `activeType === "cpo"`. The all-operators view, the country view, and
  badges/clusters keep the plain `passes()` (the band is a real filter
  there) — a below-band CPO must **not** be force-shown in the home view.
- **No fallback when the CPO has chargers in the band** (ionity at 400 kW
  renders at 400 kW, unchanged).
- **Per-CPO, not global:** in a multi-CPO focus each operator falls back on
  its own data.
- **The slider and the power-card readout are untouched** by the fallback —
  the user keeps the band they chose; only the focused CPO's discs use the
  effective band.
- Rebuild the per-CPO band histogram on load and on background refresh.

## Implementation

- `cpoEffectiveBand` — a per-CPO histogram of chargers per band, rebuilt on
  load / refresh. `forCpo(cpo, selectedIdx)` returns the selected band when
  the CPO has charger(s) there or above, else the highest lower band with
  charger(s), else the selected band (nothing below either).
- `viewEngine.passFor(c, scope)` — `passes()` plus the per-CPO fallback,
  gated on `activeType === "cpo"`. `showDiscs` uses it (the single- and
  multi-CPO focus always render discs, so this is the one path a CPO focus
  takes).
- The meta line keeps the normal `· CPO` label; the count now reflects the
  fallback band (e.g. "2 of 10688 stations · Varo" instead of "0 of …").

## Verification (Playwright)

- **varo** (max 396 kW) at the default 400 kW band: **2 stations shown**
  (was 0). At the 800 kW band (above its max): 2 shown — fell back to its
  highest lower band (300 kW). Back at 400: 2 shown.
- **ionity** (has 400 kW chargers) at 400: 84 shown — no fallback needed,
  unchanged.
- **Multi focus** ionity+varo: both focused, discs rendered.
- **Back** from the focus restores the pre-focus selection, chip hidden.
- **No leakage:** the all-operators view at 400 kW shows exactly the
  plain-filter count (2926) — below-band CPOs are **not** force-shown in
  the home view.
- issue-041/042/043/044/045/046/047 suites still pass, zero console errors.
