# Issue 154 — Remove the filter-panel "Live availability" legend; the in-popup legend is the one

**GitHub:** #232
**Status:** DONE on dev — rides the v0.7.10 hotfix (PR #231)
**Implemented:** markup (`index.html`), `fillLegend()` injector (`app.js`)
and the `#panel .legend-card` CSS block all removed. Verified in-browser:
the panel now starts at the CPO card; the GB dot popup still shows its
one-line legend ("free / in use / broken / no data"); node 128/128 +
UI smoke 4/4, zero console errors.
**Part of:** S2 dot display follow-ups (issue 147 / #221, shipped v0.7.9)

## Decision (owner, 2026-12-26)

The v0.7.9 rollout put the dot legend in two places:

1. a persistent `legend-card` at the top of the filter panel
   (`index.html` + `fillLegend()` in app.js + a CSS block in style.css), and
2. a one-line legend inside every popup that renders dots (`popup-legend`).

The panel card just spends vertical space above the map; the in-popup legend
is exactly where the user is looking when they need it. Both are generated
from the same `DOT_GLYPHS` / `DOT_LEGEND` objects, so removing the panel
copy loses nothing and cannot let the two drift.

## Change

- `public/index.html`: drop the `<section class="legend-card">` block
- `public/js/app.js`: drop the `fillLegend()` IIFE (the `dot-legend` element
  it targets disappears with the markup)
- `public/css/style.css`: drop the `#panel .legend-card` block

Keep: the `popup-legend` inside the popup (it is THE legend), and the
`S2_PROVIDERS` gate / `DOT_GLYPHS` objects untouched.

## Verify

- sources/panel: no legend card; panel top starts with the CPO card
- a GB dot popup still shows its one-line legend (free / in use / broken /
  no data)
- UI smoke + node suite green; no console errors
