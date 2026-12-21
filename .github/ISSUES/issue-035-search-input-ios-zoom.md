# Issue 035 — Search input: 11 px font / 25 px tall (M3)

**Status:** OPEN
**Severity:** low (iOS Safari auto-zooms on focus of any < 16 px input)
**Found:** issue-027 (QA sweep), item M3

`.cpo-search-input` is **11 px** font and **25 px** tall on phones —
focusing it on iOS triggers a page zoom (< 16 px guard), and the height
is below touch guidelines.

**Fix (≤700 px media query):** font-size 16 px, height ≥ 44 px on
`.cpo-search-input`. The 11 px footer links are also below comfortable
tap size (15 px tall) — bump or de-emphasize if they stay.
