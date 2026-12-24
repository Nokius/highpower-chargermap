---
title: "CSS: Remove all commented code blocks"
labels: ["cleanup", "css", "high-priority", "v0.7.3"]
assignee: "Nokius"
status: "DONE — no commented-out blocks remain (verified 2026-12-24)"
---

> **GitHub:** #62 — mirrors this file (imported 2026-12-24).

## Problem
CSS file contains 13+ commented code blocks like `/* Removed: ... */`, cluttering the codebase.

## Examples
```css
/* Removed: Old 800px rule - replaced with unified 900px */
/* Removed: No longer needed - footer now inside <main> */
```

## Goal
Remove all commented code blocks.

## Approach
1. Search for all `/* Removed:`, `/* FIXME:`, `/* TODO:` comments
2. Delete them (git history preserves the context)
3. Remove empty comment blocks `/**/`
4. Clean up extra blank lines

## Files to Modify
- `public/css/style.css`

## Success Criteria
- [ ] Zero `/* Removed:` comments
- [ ] Zero orphaned TODO/FIXME comments
- [ ] No empty comment blocks
- [ ] Clean, readable CSS

## Command to Verify
```bash
grep -c "Removed:" public/css/style.css  # Should return 0
```

## Estimated Effort
1 day

## Related
- Part of v0.7.3 CSS Quality Sprint
- Low risk, high impact on readability

