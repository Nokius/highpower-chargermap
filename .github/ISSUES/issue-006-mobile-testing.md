---
title: "Testing: Mobile responsiveness testing on real devices"
labels: ["testing", "mobile", "medium-priority", "v0.7.3"]
assignee: "Nokius"
---

## Problem
Mobile testing is currently done primarily in DevTools emulation, not real devices.

## Goal
Test on real mobile devices and document findings.

## Test Matrix
| Device | OS | Browser | Status |
|--------|----|---------|--------|
| iPhone 13 | iOS 15+ | Safari | [ ] |
| iPhone SE | iOS 15+ | Safari | [ ] |
| Samsung Galaxy S21 | Android 12+ | Chrome | [ ] |
| Google Pixel 5 | Android 12+ | Chrome | [ ] |
| iPad | iPadOS 15+ | Safari | [ ] |

## Test Scenarios
- [ ] Map renders correctly on all viewports
- [ ] CPO filter is usable on mobile
- [ ] kW slider works with touch
- [ ] Footer displays properly (no overflow)
- [ ] Popups are readable and dismissible
- [ ] Data Freshness table scrolls horizontally if needed
- [ ] Live countries table is readable

## Files to Create
- `docs/mobile-test-report.md` (test results)

## Success Criteria
- [ ] Test report with device coverage
- [ ] All critical issues documented
- [ ] No show-stopper mobile bugs
- [ ] Known issues documented for future fixes

## Estimated Effort
1-2 days

## Related
- Part of v0.7.3 Mobile UX improvements
- Validates Issue #004 (mobile footer styling)

