# Issue 009 — Ship the ev-station icon instead of loading MDI from a CDN

> **GitHub:** #68 — mirrors this file (imported 2026-12-24).

**Found:** 2026-12-21, dependency audit of the header meta icon.

## Problem

`public/index.html` loads the entire Material Design Icons font just for one
glyph:

```html
<link rel="stylesheet"
      href="https://cdn.jsdelivr.net/npm/@mdi/font@7.4.47/css/materialdesignicons.min.css">
```

- **External dependency**: the header shows no icon (or a fallback box) until
  jsDelivr is reachable; behind ad-blockers/strict privacy settings the icon
  is missing entirely.
- **Payload**: ~400 KB of font + CSS for a single 17 px glyph.
- Used exactly twice: `public/index.html` (static header) and the
  `updateMeta` template in `public/js/app.js`.

## Fix

Inline the official `ev-station` SVG (path data taken verbatim from
`@mdi/js@7.4.47`, so it's pixel-identical to the font glyph):

- remove the CDN `<link>`
- replace both `<i class="mdi mdi-ev-station">` usages with an inline
  `<svg viewBox="0 0 24 24">` using `fill="currentColor"`
- drop the now-dead `.mdi` font-size rules; size the SVG 17px (15px at
  ≤700px) to match the old font size

Result: zero icon requests, identical look, no third-party dependency.

## Status

Fixed — verified with Playwright: icon renders at 1440/1024/375/320, no
request to any CDN, header geometry unchanged.
