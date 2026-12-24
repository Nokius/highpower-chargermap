# Issue 035 — Search input: 11 px font / 25 px tall (M3)

> **GitHub:** #94 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Severity:** low (iOS Safari auto-zooms on focus of any < 16 px input)
**Found:** issue-027 (QA sweep), item M3

`.cpo-search-input` is **11 px** font and **25 px** tall on phones —
focusing it on iOS triggers a page zoom (< 16 px guard), and the height
is below touch guidelines.

**Fix (≤700 px media query):** font-size 16 px, height ≥ 44 px on
`.cpo-search-input`. The 11 px footer links are also below comfortable
tap size (15 px tall) — bump or de-emphasize if they stay.

## Shipped
In the `≤700px` media query: `.cpo-search-input` is now **16px / 44px**
(iOS no longer auto-zooms; touch target OK). Also bumped the footer legal
links that were still 11px: `#app footer .src-link` and the `Data sources`
badge to 13px (`#app` raises specificity past the `!important` 11px rules
further down the sheet). Desktop footer links stay 11px. Verified at 375px:
all three footer links render 13px; search input 44px tall.
