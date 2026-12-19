---
title: "CSS: Consolidate duplicate selector definitions"
labels: ["enhancement", "css", "high-priority", "v0.7.3"]
assignee: "Nokius"
---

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

