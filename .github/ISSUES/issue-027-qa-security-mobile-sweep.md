# Issue 027 — Security & mobile QA sweep (2026-12)

> **GitHub:** #86 — mirrors this file (imported 2026-12-24).

**Status:** DONE (2026-12-24) — all nine sub-items S1–S5 / M1–M4 resolved in their per-task issues; this umbrella is closed. The real-device half of the mobile matrix lives in issue-006 (post-deploy).
**Scope:** `app/server.js`, `api/main.go`, `nginx.conf`, `public/` (all pages + JS), tested against the running server

Per-task issues (work proceeds one at a time, each with its own tracker):

| Item | Per-task issue | Status |
| --- | --- | --- |
| S1 `?refresh=1` public force-refetch | **issue-028** | **DONE** (2026-12) |
| S2 no security headers | **issue-029** | **DONE** (2026-12) |
| S3 raw-concat version injection | **issue-030** | **DONE** (via issue-029) |
| S4 protocol-relative URL → 500 | **issue-031** | **DONE** |
| S5 two `/api/status` shapes | **issue-032** | **DONE** |
| M1 default view = marker blob | **issue-033** | **DONE** |
| M2 17 px CPO-name tap targets | **issue-034** | **DONE** |
| M3 11 px/25 px search input | **issue-035** | **DONE** |
| M4 document deployment shapes | **issue-036** | **DONE** |

Method: manual code audit (server, Go API, client JS, HTML) + header/probe checks
(`curl -I`, path-traversal probes, SRI hash verification against unpkg) +
Playwright device simulation (iPhone 13 / iPhone SE / Pixel 5 / desktop, iOS &
Android user agents, touch enabled) with page-error/console/failed-request capture.

## Overall verdict

**No user-input injection path exists.** The site has zero write surfaces —
every dynamic value (`name`, `cpo`, `source`, `error`, status badge, CPO
detail panel) goes through `escapeHtml()`, and the one `innerHTML` fed from a
network value is the server's own `status.error`, which is then sliced and
assigned via `textContent`. Path traversal is blocked and verified
(`/../package.json` → 404/403, `/data/cache.json` → 404, no file escapes
`public/`). Leaflet SRI hashes verified byte-for-byte against unpkg 1.9.4.
No secrets in client code, no tracking/telemetry (performance-monitor.js makes
no network calls), no CORS set (same-origin only), and all four devices load
clean: **zero page errors, zero console errors, zero failed requests**.
All interactive features work on iOS and Android: CPO filter, search filter
(481/482 rows hidden for "ionity" — correct), name → detail dialog, slider,
panel toggle, footer, and `/sources` renders its 16-row table without
horizontal scroll.

The remaining items are hardening, one real abuse vector, and mobile polish.

---

## S1 (medium) — Anyone can force a full upstream re-fetch via `?refresh=1`

`app/server.js` (the single-container / node-server mode):

```js
const force = url.searchParams.get("refresh") === "1";
if ((!isFresh() || force) && !refreshing) scheduleRefresh(force);
```

`/api/chargers?refresh=1` is public and `maxAgeMs: 0` re-fetches **all 16
upstream sources** (AFIR, OCPI endpoints, the ~224 MB NL snapshot, …). A
visitor can trigger this in a loop; only the `refreshing` flag serializes
them, so sustained hammering = sustained load on the national registers
(upstream rate-limit / terms-of-service risk, and a 2 GB-RAM container doing
full merges).

In the Helm/compose deployment the Go API serves `/api` and silently ignores
`refresh`, so the exposure is the node-server deployment mode — but that is
also the Dockerfile's `CMD`.

**Fix options:** drop `?refresh=1` from the public surface (it exists for
ops), gate it on an env token (`?refresh=1&token=$REFRESH_TOKEN`), or make
forced refreshes rate-limited per-IP.

## S2 (low) — No security response headers

Neither `app/server.js` nor `nginx.conf` sets `Content-Security-Policy`,
`X-Frame-Options` (or `frame-ancestors`), `Referrer-Policy`, or
`Strict-Transport-Security`. Only `X-Content-Type-Options: nosniff` is set.
With no user-input surface the blast radius is small, but the standard
minimum (default-deny CSP with the two required origins — unpkg +
tile.openstreetmap.org, frame-ancestors 'none', strict-transport-security
once TLS is in front, referrer-policy no-referrer) is cheap and closes
clickjacking / CDN-compromise tail risk. Add in `nginx.conf` and in
`serveStatic()`/`json()` so both deployment shapes carry them.

## S3 (low, theoretical) — Version injection into HTML uses raw string concat

`server.js` `serveStatic()`:

```js
`<script>window.APP_VERSION = '${versionInfo.version}'; window.GIT_COMMIT = '${versionInfo.commit}';</script>`
```

Safe today only because version/tag values are maintainer-controlled SemVer
and hex hashes. A future tag containing `'` or `</script>` would be HTML/JS
injection into every page. One-line fix: build the line with
`JSON.stringify()` of each value (or escape `</` → `<\/`).

## S4 (low, robustness) — Protocol-relative URL trick returns 500

`GET //..%2f..%2fetc/passwd` → **500** (other traversal probes → 404/403,
no file escapes — verified safe). `new URL("//…", base)` treats the input as
protocol-relative, and something in that branch throws instead of 404ing.
No information leaks (generic `{"error":"internal error"}`), but normalize
the path before the static lookup (reject/404 anything whose resolved path
leaves `PUBLIC_DIR`) so malformed URLs 404 instead of 500.

## S5 (low) — Two different `/api/status` shapes behind the same URL

The node server returns `{mode, refreshing, fetchedAt, count, sources{name:{…}}, tiers, …}`;
the Go API returns `{cacheBuiltAt, countries[…], sources{CC:{…}}, tiers}`.
`/sources` already degrades silently when `sources` is absent, and the footer
badge guards both shapes — so it's not a live bug — but the divergence is a
maintenance trap: any new field the frontend expects must exist in **both**
implementations. Consider a shared JSON contract test (the two shape docs in
this issue as a checklist) or having the Go API mirror the node shape.

## M1 (medium, UX) — Default view is an unreadable blob of 2,917 overlapping markers

At the initial EU fit (`fitBounds … maxZoom: 6`) every marker disc renders
at once; at 390 px wide the map is a stack of overlapping CPO discs (see QA
screenshot `/tmp/qa13-map.png`). On desktop it's dense; on a phone it's
indecipherable, and the first impression of the map is "broken".

**Options (pick one, not all):**
- marker clustering (Leaflet.markercluster) with CPO logos on zoom-in;
- or don't `fitBounds` to all stations — open at a sensible country/zoom and
  let the CPO filter do the scoping;
- or an initial "pick a country" step on mobile.

## M2 (low, mobile) — CPO name buttons: 17 px tap targets

`.cpo-name-btn` measures **17 px** tall (row: 28 px) on both phones —
far below the 44 px touch guideline, and the button is the control that
opens the detail dialog. The row label itself is not the target, so users
must hit the text precisely. Fix: make the whole row the button (or pad the
hit area via `::before`/padding without moving the visual), keeping the
checkbox as a separate ~44 px target.

## M3 (low, mobile) — Search input: 11 px font, 25 px tall

iOS Safari auto-zooms any focused input with font-size < 16 px; at 11 px the
search field will trigger a page zoom on focus, and the 25 px height is
below touch guidelines. Fix for the ≤700 px media query: font-size 16 px,
height ≥ 44 px on `.cpo-search-input`. (Same for the 11 px footer links if
they're to stay tappable — they are currently 15 px tall.)

## M4 (info) — `?refresh=1` absent from the Go API; document which mode serves what

Related to S1/S5: nginx proxies `/api/` to the Go container in the deployed
stack, while the Dockerfile runs the node server (which owns refresh). The
two modes behave differently for the same URL. A short note in
`DATA_SOURCES.md`/README ("deployment shapes") would prevent the next
confusion.

---

## Verified clean (no action)

- **SRI**: leaflet.css `sha256-p4NxAoJB…` and leaflet.js
  `sha256-20nQCchB…` match unpkg `leaflet@1.9.4` exactly.
- **Traversal**: `/../package.json` 404, `..%2f` 404, `/data/cache.json` 404
  (cache file outside `public/`); only S4's 500 shape is odd.
- **Headers present**: `X-Content-Type-Options: nosniff`, `no-cache` on HTML
  (deliberate — SRI-recovery rationale in server.js), ETag on assets.
- **XSS review**: every feed-derived string in `popupHtml()`, `cpoDisplay`,
  `logoHtml`, `openCpoDetail`, `flagOf`, `setStatusBadge` is escaped; the
  `onerror="…"` logo fallback is quote-safe (`escapeHtml` covers `'` and `"`,
  attribute is single-quoted) — fragile to edit, refactor to a `data-*` +
  delegated handler when next touching it.
- **Devices**: iPhone 13 / SE / Pixel 5 — 0 page errors, 0 console errors,
  0 failed requests; filter, search, dialog, slider, toggle, footer,
  `/sources` all functional; no horizontal scroll at 375/390/412 px.
- **Go API**: stateless JSON passthrough from Redis, no path/user input,
  `Content-Type` set; fine.
