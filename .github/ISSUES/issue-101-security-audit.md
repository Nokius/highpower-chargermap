# Issue 101 — Security & production-readiness audit findings

Status: OPEN (post-v0.7.3 hardening)

Audit date: 2026-12-23. Scope: `app/`, `api/`, `nginx.conf`, `Dockerfile`,
`api/Dockerfile`, `docker-compose.yml`, `charge-map-chart/`, workflows.

## What is already solid (no action)

- Static file server has a real path-traversal guard (normalize + prefix
  check with trailing-separator guard) and a 403 on escape.
- `requestPath()` rejects non-path request targets → 404, not a 500.
- Strict CSP on both shapes (`'self'` + unpkg for script/style; OSM tiles
  only for img; `frame-ancestors 'none'`), plus X-Frame-Options, Referrer-Policy
  `strict-origin-when-cross-origin`, Permissions-Policy, X-Content-Type-Options.
- Version info reaches the footer via JSON serialization (issue-030 fixed);
  `execSync` is only used with constant args (git) and falls back in Docker.
- Leaflet SRI hashes verified against live unpkg (both js and css match).
- No secrets in the repo: `.env` git-ignored, providers read env and fail
  gracefully, compose/Helm interpolate from the operator's environment.
- Go API is distroless/static; Node runs on the default image user.
- Node server: global `uncaughtException`/`unhandledRejection` handlers,
  graceful shutdown (SIGTERM/SIGINT) with 30 s force-exit backstop, in-memory
  rate-limit guard on background refresh (no per-request re-fetch DoS,
  issue-028).
- No analytics/tracking in the app; the only third parties are unpkg (Leaflet)
  and OSM tiles — both disclosed on the sources page.
- Error strings surfaced in `/api/status` are `HTTP <code>` shaped (httputil.js)
  — no tokens or URLs with credentials leak into the public status endpoint.

## Findings

### M1 — Go API: no HTTP server timeouts (medium)

`api/main.go` uses `http.ListenAndServe(":"+port, nil)`. Without explicit
`ReadTimeout`/`WriteTimeout`/`IdleTimeout`, a slow/idle client can pin a
connection on the 200 m-CPU-limited API pods (slowloris-style resource
pressure). Add:

```go
srv := &http.Server{
    Addr:         ":" + port,
    ReadTimeout:  15 * time.Second,
    WriteTimeout: 30 * time.Second,
    IdleTimeout:  60 * time.Second,
}
log.Fatal(srv.ListenAndServe())
```

### M2 — Go API: `buildCache()` is unbounded (medium)

`buildCache()` reads **all** `chargers:*` hashes into memory and marshals the
whole array on every refresh-signal. It works at the current dataset size
(~13k chargers), but the cap is invisible and the API pods are limited to
256 MiB. Add a guard: if the key count (or marshalled size) exceeds a
sanity threshold (e.g. 100k entries), log and keep the previous cache
instead of building a new one. The Node side already has equivalent
defensive limits in the provider layer; the Go side has none.

### M3 — Redis transport: no TLS, no auth option (low)

`REDIS_URL` is plain `redis://<svc>:6379` everywhere; the in-cluster Redis is
unauthenticated (fine inside a trusted cluster) but unencrypted. If the
cluster policy ever requires in-transit encryption, the chart has no
`tls`/`requirepass` knobs. Add optional `redis.tls` / `redis.authSecretName`
values that append `?tls=...` / inject the password, so the deployment does
not need a values fork later.

### M4 — Frontend exposure defaults to a raw LoadBalancer on port 80 (low, operational)

`frontend.service.type: LoadBalancer` (default) exposes the site on plain
HTTP with no TLS termination and no HSTS — both belong at the edge. The
chart already ships an optional Ingress; the deploy instructions (see
DEPLOY.md) must treat "ingress enabled + TLS + LoadBalancer: ClusterIP" as
the production path, and the values default should move to `ClusterIP` so a
bare `helm install` cannot accidentally publish an unencrypted instance.

### M5 — Go API: `rdb.Keys("metadata:sources:*")` on every status request (low)

`KEYS` is O(N) over the whole keyspace and blocks Redis while it runs; the
status endpoint polls it. At current key counts (~40) this is negligible, but
`SCAN` (or caching the key list per refresh cycle, which the sync workers
already know) is the correct shape. Low priority — document and revisit if
the keyspace grows.

### M6 — Go API: refresh subscription never recovers (low)

`subscribeRefresh()` subscribes once at boot. If the Redis connection drops,
go-redis v9 auto-reconnects the *client*, but the pub/sub subscription is
not re-established automatically — the API would serve stale data until
restarted until someone re-subscribes. Wire `sub.conn().Subscribe` via the
client's `OnLineChanged`/`AddHook` reconnect hook (or a simple watchdog that
re-subscribes when `ch` closes).

### Already tracked elsewhere

- Leaked AT API key in `origin/main` history (rotation + `filter-repo`
  scrub): **issue-065** — do not duplicate.
- `!important` refactor: issue-001 (blocked, design project).

## Acceptance for this issue

- M1, M2, M6 fixed in `api/main.go` with the existing Go contract test still
  passing (add a table test for the buildCache size guard if it becomes a
  function with inputs).
- M3, M4 documented in DEPLOY.md with the recommended values overlay
  (ingress + TLS; ClusterIP default).
- M5 either switched to SCAN or explicitly noted as accepted-with-reason.
- CHANGELOG entry under the next release.
