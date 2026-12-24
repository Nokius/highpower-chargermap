# Issue 101 — Security & production-readiness audit findings

> **GitHub:** #163 — mirrors this file (imported 2026-12-24).

Status: **CLOSED** — M1/M2/M5/M7 fixed (2026-12-24), M6 verified a false
finding of the original audit (2026-12-24), M3/M4 are documented deploy-time
choices (DEPLOY.md), not code changes.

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

### M1 — Go API: no HTTP server timeouts (medium) ✅ FIXED 2026-12-24

`api/main.go` now constructs an explicit `http.Server` with
`ReadTimeout: 15s`, `WriteTimeout: 30s` (the `/api/chargers` response is a
multi-MB payload), `IdleTimeout: 60s`, replacing the bare
`http.ListenAndServe(…, nil)`. Slowloris-style connection pinning on the
CPU-limited API pods is closed.

Original note: `http.ListenAndServe(":"+port, nil)` left a slow/idle client
able to pin a connection.

```go
srv := &http.Server{
    Addr:         ":" + port,
    ReadTimeout:  15 * time.Second,
    WriteTimeout: 30 * time.Second,
    IdleTimeout:  60 * time.Second,
}
log.Fatal(srv.ListenAndServe())
```

### M2 — Go API: `buildCache()` is unbounded (medium) ✅ FIXED 2026-12-24

`buildCache()` is now guarded by `maxCacheEntries` (100 000): the key
enumeration (now via SCAN, see M5) stops at the cap, and if the cap is
reached the builder logs and **keeps the previous cache** instead of
building a possibly-corrupt unbounded one — same defensive shape as the
Node provider layer. Live dataset is ~13k chargers, so the cap is ~7× headroom.

Original note: `buildCache()` read **all** `chargers:*` hashes into memory
and marshaled the whole array on every refresh-signal with no cap.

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

### M5 — Go API: `rdb.Keys("metadata:sources:*")` on every status request (low) ✅ FIXED 2026-12-24

`/api/status` now enumerates the source hashes with
`rdb.Scan(ctx, cursor, "metadata:sources:*", 100)` (iterating to cursor 0)
instead of `KEYS` — Redis is no longer blocked on the full keyspace per
poll. `buildCache()`'s `chargers:*` enumeration was switched to SCAN as
well (it feeds the M2 cap). The response shape is byte-identical: the
`metadata:sources:` prefix is trimmed to the suffix key exactly as before,
so the issue-032 status contract (Go test + Node fixture) is unchanged and
still passes.

Original note: `KEYS` is O(N) over the whole keyspace and blocks Redis
while it runs; the status endpoint polled it.

### M6 — Go API: refresh subscription never recovers (low) ✅ VERIFIED FALSE 2026-12-24 — no code change

**This finding was based on a misreading of go-redis v9 and is not a bug.**
Read through the actual v9.5.0 source (`go/pkg/mod/.../go-redis/v9@v9.5.0`)
and verified against how `api/main.go` uses it:

1. The type's own contract says it: *"PubSub automatically reconnects to Redis
   Server and resubscribes to the channels in case of network errors"*
   (`pubsub.go` doc comment, line 19).
2. Recovery trigger for a pure subscriber: `initHealthCheck()` runs a
   goroutine that pings **every 3 s** (`checkInterval`); a failed `Ping()`
   goes through `releaseConn` → `isBadConn` → `reconnect()`.
3. `reconnect()` discards the dead connection (`closeTheCn` sets `cn = nil`)
   and calls `conn()`, which re-establishes the connection **and re-issues
   `SUBSCRIBE` for every channel in the `c.channels` map** (`resubscribe`).
   Independently, the read pump's next failed `Receive()` trips the same
   `releaseConn` → `reconnect()` path.
4. The application's message channel is only closed in the `pool.ErrClosed`
   branch of the read pump — i.e. an explicit `PubSub.Close()`. A network
   blip or Redis restart is not `ErrClosed`, so the channel the API ranges
   over stays open and simply starts receiving again after the resubscribed
   connection delivers the `+subscribe` confirmations and new messages.

`api/main.go`'s `subscribeRefresh()` uses exactly the pattern this machinery
serves: `Subscribe` → `Channel()` → `for range ch`. **Consequence:** the
re-subscribe watchdog the original finding suggested would be either dead
code or a regression (a second `PubSub` on the same channel would
**double-deliver** every refresh and leak; re-subscribing the same one is a
no-op the library already performs). No `OnLineChanged` hook exists in v9
anyway. Resolution: a guard comment now documents this at the subscribe site
so a future reader doesn't "fix" it; the one honest residual is that the
channel would *not* recover if Redis stayed down past the reconnect budget
— but in that case the Go API is disconnected from Redis entirely and serves
its last built cache, which is the designed degraded mode.

### Already tracked elsewhere

- Leaked AT API key in `origin/main` history (rotation + `filter-repo`
  scrub): **issue-065** — do not duplicate.
- `!important` refactor: issue-001 (blocked, design project).

## M7 — /api has no rate limiting: a public bandwidth DoS (medium) ✅ FIXED 2026-12-24

(Found during the public-readiness review of the API surface, 2026-12-24 —
appended to this issue rather than opened separately: same fix family.)

What `/api` publishes is public open data, so exposing it read-only is
fine on the confidentiality axis (nothing to steal; error bodies never
carry tokens). The real risk is *resource* abuse: every `/api/chargers`
response is a ~6.6 MB payload, `/api/status` reads Redis on every hit, and
there was **no** `limit_req`/`limit_conn` anywhere — a trivial scripted
loop could burn the egress budget and the API pods. Fixed in both
deployment shapes, per-client-IP (`$binary_remote_addr` / socket address):

- **nginx (k8s chart + compose form, identical wiring):** two
  `limit_req_zone`s at the top of the conf.d file (http context — legal
  there, illegal inside a server block): `api-req` 10 r/s (20 m zone) and
  `api-status` 4 r/s (10 m zone). `location /api/status` uses the tighter
  zone; `location /api/` the general one. Both `burst=10/20 nodelay` with
  `limit_req_status 429`: a real page load (one chargers + one status) can
  never be touched; a hammerer gets 429s immediately, not a queue.
- **Node single-container server** (`app/server.js`): in-process per-IP
  token-bucket limiters mirroring the nginx rates (10/4 r/s, bursts 20/10)
  on every `/api/*` path, with a capped store (4 000 tracked IPs, 60 s idle
  sweep, never fails closed) so the container is safe even if nginx is not
  in front. This is defense in depth: nginx applies the same limits
  upstream in the k8s form.

Combined with M1 (server timeouts) and M5 (no KEYS on status), the public
API is now: bounded per-connection time, bounded per-IP request rate, and
non-blocking on Redis.

## Acceptance for this issue

- M1, M2, M6 resolved in `api/main.go` with the existing Go contract test
  still passing (add a table test for the buildCache size guard if it
  becomes a function with inputs). → **M1 ✅, M2 ✅, M6 ✅ (verified false,
  guard comment added) — all three closed 2026-12-24**
- M3, M4 documented in DEPLOY.md with the recommended values overlay
  (ingress + TLS; ClusterIP default). → done in DEPLOY.md (2026-12-23);
  the M4 values-default flip is a deploy-time choice, documented
- M5 either switched to SCAN or explicitly noted as accepted-with-reason. →
  **switched to SCAN (2026-12-24)**, response shape unchanged
- CHANGELOG entry under the next release. → added (M6 resolved as false
  finding, noted in the M1/M2/M5 entry)
