---
title: "CSS: Reduce !important usage from 187 to <100"
labels: ["enhancement", "css", "high-priority", "v0.7.3", "needs-design-decision"]
assignee: "Nokius"
status: "BLOCKED — !important rules are load-bearing; see status below"
---

> **GitHub:** #60 — mirrors this file (imported 2026-12-24).

> **Status (v0.7.3, Dec 2026):** Not reduced to <100. A verified A/B harness
> (intercepts the served CSS, compares computed styles of every footer element on
> the panel + static pages) proved each `!important` in the later "FORCE" blocks
> is load-bearing: removing even an obviously-duplicate rule shifts rendering
> (footer-bottom width 860→99px, version-line wrapping, colors). The count went
> 187 → 133 from removing *dead/malformed* rules (`5402cf1`/`ed5279e`: orphaned
> `box-sizing` block, 2 unbalanced `}`, dangling `.mode-badge:hover,`) — that part
> is safe and done. Cutting toward <100 requires a from-scratch footer redesign
> whose target look is approved with before/after screenshots first; tracked as a
> separate design task, not a mechanical cleanup.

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

