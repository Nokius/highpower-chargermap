# Issue 056 — Missing CPO logos: izivia (FR), nanuq (DE), lother (DE)

> **GitHub:** #115 — mirrors this file (imported 2026-12-24).

**Area:** CPO branding
**Status:** FIXED
**Reported by:** user (2026-07-13)

## Problem

Three CPOs in the list had no logo file (the manifest `file: ""`), so the
list and discs fell back to the generic initial badge:

| CPO   | Country | Chargers | Source            |
|-------|---------|----------|-------------------|
| izivia| FR      | 3        | TRF (fr-irve)     |
| nanuq | DE      | 1        | BNetzA (de-bundesnetz) |
| lother| DE      | 14       | BNetzA (de-bundesnetz) |

The user provided the official sites: `izivia.com`, `nanuq.tech`, `lother.de`.

## Fix

32×32 PNGs sourced from each company's own site and added to
`public/logos/` (the repo standard), wired into `cpo-logos.js` (file +
domain) and the research JSONs (domain + `file` pin, so a generator rebuild
keeps them):

- **izivia** — `izivia.png` from the site favicon (orange flower mark).
- **nanuq** — `nanuq.png` from `nanuq.tech` (`/favicon.png`, 78×76). The
  "n" is white in the original (made for dark backgrounds) and would have
  been invisible on the white list rows, so the white glyph was recolored
  to dark charcoal while keeping the green dot (a modest fuzz doesn't
  touch the green, which is far from white in RGB space).
- **lother** — `lother.png` from the site's own 32×32 favicon
  (yellow flame mark).

Each logo was eyeballed at 3× on a white background before install; all
read clearly next to the letter badges. The initial-badge fallback remains
in place for any future CPO without a logo, so nothing depends on these
three.

## Verified

- The three files are 32×32 PNGs in `public/logos/`.
- `cpo-logos.js` and `tools/research/cpo-rest.json` are in sync with the
  on-disk assets.
- Rendered check: the list rows for izivia / nanuq / lother show the logo
  instead of the initial badge; map discs use the same logo.
