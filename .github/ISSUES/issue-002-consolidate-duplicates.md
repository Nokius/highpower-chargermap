---
title: "CSS: Consolidate duplicate selector definitions"
labels: ["enhancement", "css", "high-priority", "v0.7.3", "needs-design-decision"]
assignee: "Nokius"
status: "BLOCKED — footer !important rules are load-bearing"
---

> **GitHub:** #61 — mirrors this file (imported 2026-12-24).

> **Status (v0.7.3, Dec 2026):** Not completed. A verified A/B harness (intercepts
> the CSS, compares computed styles of every footer element on panel + static
> pages) showed that removing even an obviously-duplicate rule shifts rendering
> (e.g. footer-bottom width 860→99px) — each `!important` in the later "FORCE"
> blocks exists to suppress an earlier conflicting rule. The dead/malformed rules
> *were* removed in `5402cf1`/`ed5279e` (brace balance restored, 2 dangling `}`
> and the orphaned `box-sizing` block gone). A true consolidation to one rule per
> selector is a from-scratch footer redesign that needs the target look approved
> with before/after screenshots before it can be merged without drift.

## Problem
Multiple definitions of the same selectors create specificity conflicts and maintenance burden.

## Current Duplicates
- `.footer-bottom`: 6 definitions
- `.footer-top`: 5 definitions
- `.version-line`: 10 definitions
- Total: 21+ duplicate selector definitions

## Goal
Consolidate to one definition per selector type.

## Approach
1. Find all duplicate selectors
2. Merge properties into single definition
3. Organize by category (layout, typography, colors, etc.)
4. Remove redundant/override rules

## Files to Modify
- `public/css/style.css`

## Success Criteria
- [ ] One definition per selector (`.footer-bottom`, `.footer-top`, `.version-line`)
- [ ] No visual regressions
- [ ] CSS file is better organized
- [ ] All 8 test cases pass

## Testing
- Visual comparison before/after
- Test all static pages (sources, impressum, datenschutz, disclaimer)
- Verify footer layout on desktop and mobile

## Estimated Effort
2-3 days

## Related
- Part of v0.7.3 CSS Quality Sprint
- Depends on Issue #001 (!important refactoring)

