# Issue 037 — CSP hardening (issue-029) dropped the per-CPO hue letter badges

> **GitHub:** #96 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (verified against the strict CSP — zero violations)
**Severity:** low (visual regression; the fallback still worked, just plain white)
**Found:** user request 2026-12-21 — "check how highpower-chargemap.pluto.private
styles badges without icons and adopt it"
**Caused by:** issue-029 (security headers + strict CSP, `43c109a`). The
v0.7.2/pluto letter badge was an **inline style**
(`style="background:hsl(Σcharcode,45%,30%)"`); the CSP
(`style-src 'self'` — no `style-src-attr 'unsafe-inline'`) silently blocks
inline styles, so `initialBadge()`/`cpoIcon()` were rewritten to render
plain white discs/badges with dark letters. The pluto look (per-operator
muted-hue discs, white bold letter) was lost as a side effect.

## Fix — same look, classes instead of inline styles

The hue is a pure function of the operator name
(`hsl(Σcharcode, 45%, 30%)`), so it needs no arbitrary inline value:

- `app.js`: `hueClass(name)` quantizes the hue into **36 × 10° buckets**
  (`Math.round(hue/10) % 36`) and returns `hb-0`…`hb-35`; 10° is
  imperceptible on a 26 px disc, so the visual result equals pluto's.
- `style.css`: 36 static rules
  `.cpo-logo-fallback.hb-N, .map-cpo-letter.hb-N { background: hsl(N*10,45%,30%); color:#fff }`
  — static CSS is CSP-safe. Unknown/empty names fall back to the base
  white rule.
- Applied in **all four fallback spots**: map discs (`cpoIcon`), broken-logo
  404 recovery (`cpoIconError` adds the bucket class), filter-list + popup
  + detail-panel logos (`initialBadge`). The three per-context size rules
  that also set `background: #fff` were re-scoped with `:is(img)` so the
  hue classes win on the `<span>` fallbacks.

## Verification (Playwright against the real server, CSP active)

- 339 map letter discs + 345 panel fallbacks: all carry `hb-*` classes;
  computed backgrounds are non-white, letters white.
- Detail card (22A → `hb-12`) and popup logo (same class as the disc)
  render hue + white letter.
- **Zero console errors, zero CSP violations** — the CSP is unchanged.

## Notes

- The mockup (`/tmp/mockup`, C5 variants) previously faked this look with
  inline styles + an extra error listener because it serves no CSP; it now
  exercises the production `cpoIcon`/`initialBadge` path unchanged, so the
  mockup and the app look identical.
- The Go API / nginx shapes are untouched (badge styling is client-side).
