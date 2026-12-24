---
title: "Testing: Mobile responsiveness testing on real devices"
labels: ["testing", "mobile", "medium-priority", "v0.7.3"]
assignee: "Nokius"
---

> **GitHub:** #65 — mirrors this file (imported 2026-12-24).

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
- [x] Map renders correctly on all viewports — *verified by local sweep, 320/375/414/480 px (Chromium); not yet on device*
- [ ] CPO filter is usable on mobile — *layout fits at 320 px; touch ergonomics untested*
- [ ] kW slider works with touch — *works with mouse/keyboard in emulation; real touch drag untested*
- [x] Footer displays properly (no overflow) — *verified one-line, no overflow at all four widths*
- [ ] Popups are readable and dismissible
- [ ] Data Freshness table scrolls horizontally if needed
- [ ] Live countries table is readable

## Files to Create
- `docs/mobile-test-report.md` (test results) — **created in v0.7.3**; covers the
  reproducible local viewport sweep (320–480 px) and documents, with honest
  scope, what headless-Chromium emulation cannot confirm (WebKit, touch, pinch,
  device performance) and the still-open real-device matrix below.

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


## Status (v0.7.3)

Emulation coverage expanded: the map app layout is now **map-first at
≤700 px** (map on top, filter panel below, collapsible via a header
`Filters` toggle, `aria-expanded` + chevron, Leaflet `invalidateSize()` on
toggle and resize). Header keeps the wordmark at 320 px (logo hidden,
title 13 px, count tail trimmed). Verified across 1440/1024/800/700/600/480/
375/320 px: no overflow anywhere, toggle works, tiles re-load on live resize
375 ↔ 1440. See `docs/mobile-test-report.md` for the full sweep. The
real-device matrix above remains open (requires hardware).
