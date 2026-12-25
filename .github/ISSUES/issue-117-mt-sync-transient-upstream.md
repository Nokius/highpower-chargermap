> **GitHub:** #185 — mirrors this file.

# Issue 117 — MT sync "failure" is not a network or UA problem: provider loads, then the kept=0 path exits 1 with an empty error

* Status: resolved (2026-07-03) — root cause found and corrected; the premature UA change was reverted. The two real defects it exposed are tracked as issue-118 and issue-119.

## Symptom

First full cluster deploy (2026-07-03). `kubectl -n chargermap get jobs` showed all 17
other sync jobs Succeeded but:

```
chargermap-charge-map-sync-mt   0/1   18m
```

The MT pod was gone when we inspected (job hit backoff limit and was GC'd),
so the actual error was never read — the diagnosis ran on the symptom alone.

## The dead theory (recorded so nobody re-runs this)

`curl -s -o /dev/null -w '%{http_code}' -A 'charge-map/0.1'
'<the REWS My Maps KML url>'` returned **400** while a Chrome User-Agent
returned 200, so "Google forcekml blocks bot user agents" was committed as a
fix (browser UA in mt-rews.js) before verification.

**It was wrong.** The 400 was curl-specific (TLS fingerprint / header shape
differs from undici). A one-shot pod (`node:22-alpine`, no pull secrets
needed — pods take `imagePullSecrets` at pod level) running the *provider's
actual client* from inside the cluster printed:

```
BOT      http=200 size=281024 type=text/xml; charset=utf-8 first50=<?xml version="1.0" encoding="UTF-8"?> <kml xmlns=
BROWSER  http=200 size=281024 type=text/xml; charset=utf-8 first50=<?xml version="1.0" encoding="UTF-8"?> <kml xmlns=
```

Both agents get the KML. The fetch is healthy. The UA change was **reverted**
so the shipped code matches the actual root cause.

## The real root cause

Re-running the job with log streaming shows:

```
mt-rews: 243 pillars, 32 with CCS/CHAdeMO, strongest DC 60 kW   ← load() SUCCEEDED
Sync MT failed (all providers):        ← empty error string
```

`mt-rews.load()` returns 32 chargers, every one `country:"MT"` — but this is a
high-power map: `passesDataRule` requires `max_kw >= MIN_KW (300)`, and the
strongest DC pillar in Malta is **60 kW**, so all 32 are filtered out and
`p.final.length` is 0.

`sync-country.js` then does `if (!good.length) ... exit(1)`, where
`good = perProvider.filter(p => !p.error && p.final.length)` — a provider that
**loaded fine but qualifies nothing** is indistinguishable from one that
threw, and the log prints `perProvider.map(p => p.error).join(" | ")`
which is `[null].join(...)` = **empty string**.

Consequences:

1. `metadata:refresh:MT` is never written, so the Go API does not list Malta
   at all (absent from the map instead of present-with-zero).
2. The empty `failed (all providers):` line made a data-threshold situation
   look like a mysterious upstream/network failure.

## Decision (owner, 2026-07-03)

Malta is a small country; 0 qualifying chargers is the expected steady state
for now, not an incident. **We live with 0 MT markers** — the day the register
gains a 300 kW+ DC charger it will appear automatically (the map already
keeps everything `country:"MT"` that passes the rule).

## Follow-ups

* **issue-118** — the sources page should say below the Live countries table
  that Malta is not reporting any charger over 300 kW at the moment.
* **issue-119** — the worker must not print an empty error when a provider
  loaded successfully; the failure branch and the metadata `error` field need
  a real message for the "loaded, kept 0" case.

## Close conditions

* Issue 118 and 119 implemented and released.
* No MT UA change ships (reverted 2026-07-03).
* Next release: MT job still exits 1 (deliberate — see issue-119), but the
  log line says exactly why.
