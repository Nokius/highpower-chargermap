# Issue 031 — Protocol-relative malformed URL returns 500 instead of 404 (S4)

**Status:** OPEN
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
