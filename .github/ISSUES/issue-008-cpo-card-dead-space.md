# Issue 008 — CPO card: list doesn't fill the card on desktop

> **GitHub:** #67 — mirrors this file (imported 2026-12-24).

**Found:** 2026-12-20, user report + Playwright measurement (1440×900).

## Symptom

On desktop the CPO card is a flex-grow box that fills the panel's free space
(617px at 1440×900), but the list inside it is capped by a fixed
`max-height: 36vh` (≈324px). Since the card's real height depends on the
*panel's* free space (viewport height minus power card, footer, gaps), a
viewport-height percentage can't match it. Result: **~232px of dead space**
between the search field and the card's bottom edge, and only ~9 of the 482
rows visible.

```
cpo-card (617px)
├── h2        (22px)
├── list      (324px = 36vh)   <- capped by viewport %, not by the card
├── search    (31px)
└── DEAD SPACE 232px           <- what the user saw
```

## Fix

Make the list a flex child that stretches to fill its card: the card becomes
`display:flex; flex-direction:column`, the list gets `flex:1 1 auto`
(keep `min-height:0` so it can shrink and scroll). The list's own
`overflow-y:auto` already makes it scroll internally, so it now exactly
fills the card at every desktop viewport height. The `max-height:36vh`
cap stays as a safety for very short windows. Mobile (≤700px) is untouched
(the card there sizes to its content and the panel scrolls).

## Status

Fixed — verified with Playwright at 1440/1024/800 × 900/700/650: dead space
≈0, list scrolls inside the card, search visible, power card and footer
unaffected.
