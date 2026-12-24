# Issue 038 — Country badges: show the flag, not the ISO code

> **GitHub:** #97 — mirrors this file (imported 2026-12-24).

**Status:** DONE — flag badges shipped to the map app (see "Shipped")
**Severity:** polish (discoverability)
**Found:** follow-up to issue-033 (zoom-ladder badges)

## Problem

The zoom ≤5 stage shows country bubbles as `DE 1.4K`, `PL 154`, … — ISO
codes that most drivers don't read at a glance. A flag is recognized in a
fraction of a second; the country name is what users look for.

## Spec

- The country badge (and its focused variant) shows the **flag** instead of
  the 2-letter ISO code. The count stays.
- Flag = emoji flag (regional indicator symbols derived from the ISO-3166
  two-letter code): `DE` → 🇩🇪, `CY` → 🇨🇾. This needs zero network
  requests, zero image files, and works in every modern OS browser
  (Windows 11, macOS, Linux, iOS, Android all ship emoji flag fonts —
  Noto Color Emoji on Linux, Apple Color Emoji on Apple, Segoe UI Emoji on
  Windows).
- Fallback: if the code doesn't produce a valid flag pair (malformed feed
  data → the `??` placeholder), render the code text as before.
- The badge must stay inside its existing pill styling (dark pill, white
  text, count tabular). The flag is ~1.1× the text size.
- No CSP impact: emoji are text, no new src, no fonts loaded.
- Accessibility: the badge keeps its count; a `title` attribute carries
  "Germany (1,412 stations)"-style text via the display name when available
  (map popups already show full details on click).

## Plan

1. Mockup first (`/tmp/mockup/variants/combo.js`): swap the `CC` text for
   the flag in `pillHtml`/`badgeHtml`; verify in the mockup page (desktop +
   phone) that flags render and the pill width holds.
2. On approval, port to `public/js/app.js` (`viewEngine.bubbleIcon`) with
   the same `regionalIndicators(cc)` helper; update the `.hm-bub` CSS
   sizing if the flag pushes the pill wider.
3. Update issue-033's locked spec (badge contents).

## Constraints

- 14 countries in the dataset: AT BE CH DE FI FR GR IE LT NL PL PT SE +
  TR — all have valid emoji flags.
- Do not touch the cluster stage or discs — badges only.

## Mockup results (2026-12-21)

Served as `/v/f.html` (variant `f`) over the **real current app** — the
zoom ladder is already in production `app.js` (issue-033 port), so the
mockup is the exact shipping delta: a `flags.js` patch that swaps
`viewEngine.bubbleIcon`'s `<b>CC</b>` lead for the emoji flag and re-renders.

Verified (Playwright, desktop 1280 + iPhone 13 390):
- 14/14 badges show the flag, 0 show the code; pill width holds at 90 px
  (was 84); `title="Germany (1445 stations)"` on every badge.
- Badge click → country discs (1445 for DE) + back chip → returns to the
  overview badges. Clusters (6) and discs (7+) untouched.
- No new requests, no console/page errors.
- **Bug caught during the mockup:** the first formula `0x1f1e5 + cp - 65`
  was off by one (FI → 🇪🇭 Eritrea). Correct is `0x1f1e6 + cp - 65` →
  `A→U+1F1E6 … Z→U+1F1EB`; verified for all 14 codes + `??` fallback.
- Note: a headless-Chromium-on-this-box quirk rendered flags as tofu until
  a user-level fontconfig alias (Noto Color Emoji preferred for
  system-ui/sans-serif) was added — screenshots are clean now.

## Shipped

Inlined into the production `viewEngine` (`public/js/app.js`) instead of
the mockup's interval patch: `viewEngine.flag(cc)` (the corrected
`0x1f1e6 + cp - 65` formula, same validation + `??` fallback),
`COUNTRY_NAMES` (the 14 dataset countries, `TR` = "Türkiye"), and a
`bubbleIcon` that leads with the flag (`<i class="hm-fl">`, 16 px via the
new `.hm-bub .hm-fl` rule in `style.css`; pill 90 px wide, 84 px for the
code fallback) and sets `title="<Name> (N stations)"`. CSS cache-buster
bumped. Verified in the real app (8080): 14/14 flags at load, cluster
counts still exact at zoom 6 (1888 = in-bounds 1888), badge click → 1445
DE discs + back chip → overview, mobile 390 px — zero console/page/CSP
errors.
