# Issue 029 — Security headers + strict CSP (S2)

> **GitHub:** #88 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Severity:** low (hardening — no user-input surface exists; see issue-027)
**Found:** issue-027 (security & mobile QA sweep), item S2
**Fix:** `app/server.js`, `nginx.conf`, `api/main.go`, `public/` (HTML/JS/CSS)

## What

Every response now carries the standard hardening set:

| Header | Value (page responses) |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'; script-src 'self' https://unpkg.com; style-src 'self' https://unpkg.com; img-src 'self' data: https://tile.openstreetmap.org; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'` |
| `X-Frame-Options` | `DENY` |
| `Referrer-Policy` | `strict-origin-when-cross-origin` — **not** `no-referrer`: OSM tiles require a Referer to attribute tile traffic to the site; without one, traffic is anonymous and gets blocked ([Blocked tiles](https://wiki.openstreetmap.org/wiki/Blocked_tiles)). This policy sends the full URL same-origin and origin-only cross-origin (no path/query leak). |
| `Permissions-Policy` | `geolocation=(), camera=(), microphone=()` |
| `X-Content-Type-Options` | `nosniff` (already set) |

**HSTS is deliberately not set** by the app/nginx: it is ignored on
plain-HTTP responses (the internal container listener) and belongs on the
TLS-terminating edge (the external ingress/LB) — noted in both config files.
The Go API uses a stricter `default-src 'none'` CSP (it serves JSON, loads
nothing).

Closures gained: clickjacking (frame-ancestors + XFO), CDN-compromise tail
risk (scripts/styles locked to 'self' + unpkg — no third-party script origin
can load any page), forced feature exposure (camera/mic/geolocation denied
to embedded contexts), and referrer exfil of deep paths (only the origin
crosses origins). The one deliberate exception is the Referer itself: it must
reach the tile server for OSM's traffic attribution (see table above).

## Why this was a bigger job than "add headers"

A real `script-src`/`style-src` without `'unsafe-inline'` forbids **inline
`<script>`, `style=` attributes and CSSOM style assignment** — all of which
the codebase used. Making the CSP actually hold required:

1. **All 6 inline `<script>` blocks → external files** (schema.org JSON-LD
   stays: typed blocks are exempt from script-src):
   - `public/js/version-footer.js` — the shared footer version display
     (was copy-pasted into index/sources/impressum/datenschutz/disclaimer).
   - `public/js/leaflet-fallback.js` — the "Leaflet failed to load" hint.
   - `public/js/sources-freshness.js` — the /sources data table.
   - `public/js/sources-scroll.js` — **deleted**: its CSSOM height overrides
     are now plain CSS (`html.sources-page`/`#app.sources-page` rules in
     `style.css`/`sources.css`, the same pattern the other static pages
     already used); the `<style>` tag in sources.html that duplicated it is
     gone too.
2. **Server-side version injection removed** (`window.APP_VERSION` /
   `window.GIT_COMMIT` were injected into every HTML page as raw string
   concatenation — the S3 fix in one move; nothing read those globals, and
   `/api/status` already carries version/commit/buildDate, which the footer
   now reads). The duplicate top-level `import { execSync }` and the dead
   `GIT_HASH` constant that came with the injection block are also gone.
3. **The two inline `onerror` handlers in app.js** (logo fallbacks) →
   one delegated **capture-phase** `error` listener (error events don't
   bubble): map discs rebuild into `.map-cpo-letter` (class CSS, title
   attribute carries the brand), filter/popup/detail logos rebuild via
   `initialBadge()`. Verified with forced 404s on both paths.
4. **All inline `style=""` markup in app.js removed**: `initialBadge()` no
   longer emits per-CPO hue/size styles and `cpoIcon()` likewise. The old
   per-CPO hue tint lived in those inline styles, so under the CSP the
   discs and letter badges are plain white with dark lettering — the
   clean look the user asked to keep (operators are distinguished by
   their logo, or the letter for the logo-less ones). Per-context sizes
   come from CSS (14 px filter list / 22 px popup / 44 px detail head /
   26 px marker disc).
   > **Superseded (issue-037):** the white-badge outcome was a side
   > effect of the CSP, not a deliberate choice. Issue-037 restored the
   > per-operator hue look **without** touching the CSP, by quantizing the
   > name-derived hue into 36 × 10° classes (`hb-0`…`hb-35`) that carry
   > the colour in static CSS. No `style=""` is reintroduced anywhere.
5. **nginx.conf** sets the same set (`add_header … always`) so the
   Helm/compose deployment (static files + proxied `/api`) is covered end to
   end, and **api/main.go** applies them to its own responses, so every
   deployment shape is hardened.

## Verified

- `node --check` on every touched JS; Go reviewed (no toolchain on this
  box — CI compiles it; the change is a `map[string]string` + `Header().Set`).
- Playwright, **zero CSP violations and zero page errors on all 5 pages**
  (map, sources, impressum, datenschutz, disclaimer) — previously /sources
  violated 2× (the deleted `<style>` block + the deleted scroll hack).
- Map page still fully functional under the CSP: 2,917 markers, version
  footer `0.7.2 (bbc14c1)` from /api/status, filter list, and both
  logo-404 fallback paths rebuild correctly (forced 404 tests).
- `/sources` still scrolls as a whole page (docScroll 3430 px) via the CSS
  override; the table renders; zero elements carry a `style=` attribute.
- Headers present on `/`, `/api/status`, `/sources.html` from the node
  server; nginx/Go variants reviewed.
