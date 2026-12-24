---
title: "Accessibility: Add comprehensive ARIA labels"
labels: ["accessibility", "enhancement", "medium-priority", "v0.7.3"]
assignee: "Nokius"
status: "mostly done — slider, dialog focus/escape, search, panel-toggle and #meta aria-live in tree; remaining: aria-live on the /sources table + a screen-reader pass (post-deploy QA)"
---

> **GitHub:** #64 — mirrors this file (imported 2026-12-24).

> **Status (v0.7.3, Dec 2026):** The kW slider now has `aria-label` + a live
> `aria-valuetext` (real power, since its raw value is a 0–9 index), and the CPO
> detail dialog moves focus in on open / back to the trigger on close — both in
> `48ee5b8`. Still open from the scope above: `aria-live` on the dynamic
> Data-Freshness table, a full `role` audit, Lighthouse >90, and real
> NVDA/VoiceOver passes.

## Problem
Limited ARIA labels reduce screen reader accessibility.

## Goal
Improve WCAG 2.2 compliance with comprehensive ARIA labeling.

## Scope
- [ ] Add `aria-label` to interactive elements (buttons, links)
- [ ] Add `role` attributes where semantic HTML isn't enough
- [ ] Add `aria-live` regions for dynamic content (Data Freshness table)
- [ ] Add `aria-describedby` for complex widgets (kW slider)
- [ ] Test with screen readers (NVDA, VoiceOver)

## Files to Modify
- `public/sources.html`
- `public/impressum.html`
- `public/datenschutz.html`
- `public/disclaimer.html`
- `public/js/app.js` (dynamic content)

## Success Criteria
- [ ] Lighthouse Accessibility score >90 (currently ~85)
- [ ] Screen reader test passes (NVDA/VoiceOver)
- [ ] All interactive elements are properly labeled
- [ ] Dynamic content announces changes

## Testing
- Lighthouse audit
- Manual screen reader testing
- Automated a11y tests (axe-core)

## Estimated Effort
2-3 days

## Related
- Part of v0.7.3 Accessibility improvements
- WCAG 2.2 Level A/AA compliance

