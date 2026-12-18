---
title: "CSS: Reduce !important usage from 187 to <100"
labels: ["enhancement", "css", "high-priority", "v0.7.3"]
assignee: "Nokius"
---

## Problem
Currently using 187 `!important` declarations in `public/css/style.css`, making the CSS hard to maintain and override.

## Current State
```bash
$ grep -c '!important' public/css/style.css
187
```

## Goal
Reduce to <100 `!important` declarations (47% reduction).

## Approach
1. Audit all `!important` usages
2. Replace with more specific selectors where possible
3. Keep `!important` only for:
   - Critical overrides (sharp corners, footer width)
   - Library/framework overrides
   - Cases where specificity can't be increased

## Files to Modify
- `public/css/style.css`

## Success Criteria
- [ ] `grep -c '!important' public/css/style.css` returns < 100
- [ ] All visual tests pass (8/8 test suite)
- [ ] No visual regressions in footer, tables, status badges

## Testing
- Run test suite after each major refactor
- Manual browser testing on all static pages
- Verify sharp corners, footer width, status badges still work

## Estimated Effort
3-4 days

## Related
- Part of v0.7.3 CSS Quality Sprint
- Follows up on v0.7.2 footer unification work

