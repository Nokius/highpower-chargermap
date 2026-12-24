# Issue 040 — /sources.html cannot be scrolled

> **GitHub:** #99 — mirrors this file (imported 2026-12-24).

**Status:** DONE — fixed in `public/css/style.css` + `public/css/sources.css` (see "Fix")
**Severity:** high (page content below the fold is unreachable)
**Found:** user report — "source page is not scrollable"

## Symptom

On `sources.html`, the page never scrolls: wheel, scrollbar drag and arrow
keys all leave `window.scrollY` at 0. Everything below the first viewport
(the bulk of the sources table, freshness table, footer) is unreachable on
both desktop (1280×860) and mobile (390×844). The other static pages
(impressum / datenschutz / disclaimer) scroll fine.

## Root cause

`sources.html` marks the page with `<body class="sources-page">` — the class
is on `body` itself. The CSS override that is supposed to unlock scrolling is
written as:

```css
body.sources-page,
body.sources-page html {
  height: auto;
  overflow: auto;
}
```

`body … html` is an **invalid selector** — `html` can never be a descendant
of `body` — so the `html` element never receives the override and stays at
the global `html, body { height: 100vh; overflow: hidden }`. The body grows
to its content (~3430 px), but the 860 px viewport window clips it: nothing
scrolls. The self-referential `body:has(.sources-page)` used elsewhere also
never matches, because `:has()` requires a *descendant* with that class.

The three other static pages are unaffected: they use
`body.static-page-layout` with a `.static-page` **child** element, which
`html:has(.static-page)` matches.

## Fix

Target the `html` element from `body`'s ancestor with a valid selector:

```css
html:has(body.sources-page) { height: auto; overflow: auto; }
body.sources-page { height: auto; }
```

(drop the invalid `body.sources-page html` parts). Then remove the two
dead/contradictory `.sources` blocks in `sources.css` (the "Fix scrolling"
override redeclaring `overflow-y: visible !important` on a container that
the unified rule already makes `overflow-y: auto`).

## Verification

- `window.scrollY` advances with the wheel at 1280×860 and 390×844; the
  footer is reachable.
- impressum / datenschutz / disclaimer still scroll (no regression).
- Map app and its header/footer unchanged (the fix is scoped to the
  `sources-page` body class).

## Verification (applied)

- `sources.html` at 1280×860 and 390×844: `window.scrollY` advances with the
  wheel (1200 px), the page scrolls to its bottom (3143 px) and the footer
  (Impressum/Datenschutz + version line) is reachable — before the fix it was
  pinned at 0.
- Regression check: impressum / datenschutz still scroll; the map app is
  unchanged (html stays `overflow:hidden`, `scrollY` 0, badge stage intact).
- The two dead `.sources` blocks in `sources.css` (including the
  brace-mismatched `display: block;` fragment) were removed; the single
  `.sources { overflow-y: visible }` rule remains.
