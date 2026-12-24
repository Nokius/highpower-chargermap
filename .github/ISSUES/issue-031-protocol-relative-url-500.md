# Issue 031 — Protocol-relative malformed URL returns 500 instead of 404 (S4)

> **GitHub:** #90 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Severity:** low (robustness — no information leaks, generic `{"error":"internal error"}`)
**Found:** issue-027 (QA sweep), item S4

`GET //..%2f..%2fetc/passwd` → **500**, while other traversal probes
(`/../package.json`, `..%2fpackage.json`, `/data/cache.json`) correctly
404/403. Cause: `new URL("//…", base)` treats the input as
protocol-relative, and something in that branch of `serveStatic()` throws
instead of the path-traversal guard returning 403.

**Fix:** normalize/validate the request path up front in `serveStatic()` —
reject (404) any path that, after `normalize(join(PUBLIC_DIR, rel))`, does
not stay under `PUBLIC_DIR`, before any other processing; let the existing
guard handle the rest. Confirm all four probe shapes return 4xx.

## Shipped
`requestPath(req)` in `app/server.js` replaces the throwing `new URL(req.url,
base)` parse: a path-form target (`/…`, optionally with `?`/`#`) is returned;
anything else (protocol-relative `//…`, absolute-URI form, bare percent-encoded
probes) → `null` → the router answers **404** instead of 500. No percent
decoding, so `..%2f` never resolves to a real `..`. Verified live:
`//..%2f..%2fetc/passwd` → 404, `//` → 404, `/../package.json` → 403 (existing
traversal guard), `/..%2fpackage.json` → 404, `/data/cache.json` → 404 — no 500s;
legit static + `/api/*` still 200.
