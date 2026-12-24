# Issue 090 — Liberapay donate button in the header (inlined markup)

> **GitHub:** #152 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

A donate button for the **Nokius** Liberapay account in the map header.
Mocked up first (variant B, approved): the button sits at the header's
**right edge**, after the station-count pill.

## Implementation — inlined markup, NOT the widget script

The user asked for the security best practice between the official
`<script src="https://liberapay.com/Nokius/widgets/button.js">` tag and
inlined markup. The widget script executes third-party JavaScript on our
origin (full page privileges, a permanent `script-src` CSP expansion for
`liberapay.com`, no SRI hash to pin it, and it uses deprecated
`document.write`). The inlined version is the **same button** — a link to
`https://liberapay.com/Nokius/donate` with the Liberapay "lp" mark (their
SVG, inlined) and their brand yellow `#f6c915` — with:

- **no third-party code executing** (a click navigates away, like any
  outbound link the site already has),
- **zero CSP change** (no `script-src`/`connect-src` entry added),
- **identical rendering with JS off** — the `<noscript>` fallback the
  official snippet requires is unnecessary, since there is no script.

Only maintenance note: if Liberapay ever rebrands, the inline copy is
updated by hand (rare, cosmetic).

## Files

- `public/index.html` — `<a class="donate lp-btn" rel="noopener">` with the
  inlined 16×16 Liberapay mark + "Donate", placed **after the `#meta`
  pill** (header's right edge, variant B).
- `public/css/style.css` — `.donate .lp-btn` rules (Liberapay yellow,
  dark `#1a171b` text, 4px radius, bold 13px, hover `#fbce1a`), scoped
  under `#app header`.

## Official-metrics port (2026-12-24)

The inline copy was built with our own design values (13px app font, flex
gap) and so did not *look* like the official button. It now ports the
official `button.js` widget's exact values — Helvetica Neue 14px/700,
line-height 22px, padding `5px 7px 3px`, the mark absolutely anchored at
left/top 7px and the label 19px in (16px icon + 3px gap) — verified
pixel-identical next to the real widget (both 80×30px). Still inlined:
zero third-party JS, no CSP change. The mobile override scales the same
ratios down (12px/18px, 14px icon).

## Verified

Rendered in a real browser at 1280 px and 390 px: button at the right
edge, no header overflow/wrap at mobile widths, no page errors, CSP
unchanged.
