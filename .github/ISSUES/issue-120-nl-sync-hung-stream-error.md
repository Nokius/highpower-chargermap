> **GitHub:** #188 — mirrors this file.

# Issue 120 — NL sync hung 63+ min at 0 CPU: a web-body error never reaches the piped gunzip reader

* Status: resolved (2026-12-24) — fixed in `ndw-ocpi.js` (`consumeGzippedJson`), `fr-irve.js` (same class), `redis-client.js`, cronjob deadline; regression tests in `test/ndw-stream-error.test.mjs`
* Owner: Nokius
* Area: `app/providers/ndw-ocpi.js`, `app/providers/fr-irve.js`, `app/redis-client.js`, `charge-map-chart/templates/sync-cronjob.yaml`

## Symptom

First deploy (2026-12-24). `chargermap-charge-map-sync-nl` sat `Running`, 0
restarts, **empty log** — 60+ minutes. No obvious cause: not OOM (4 Gi limit,
0 restarts), not crash-looping, not a visible timeout.

## Diagnosis (the `/proc` walk)

Executed inside the hung pod (node is in the image):

| observation | value | meaning |
|---|---|---|
| `rchar` | 18 506 805 B | **entire** body received (content-length 17 481 571 + headers) |
| `read_bytes` / `write_bytes` | 0 / 0 | no disk |
| TCP sockets | only Redis `…:6379` ESTABLISHED | the **NDW socket was already closed** — the fetch had finished |
| CPU | 171 jiffies for the whole job | **0 CPU** — not parsing |
| `/proc/1/wchan` | `ep_poll` | blocked in the event loop, waiting on a stream that never fires |
| Redis `client list` | `addr=<NL pod> cmd=get idle=3814 qbuf=0 rbp=0` | last redis op was the startup `retained:` GET (1 ms RTT); the reply is long delivered — the socket is just the last armed fd, not the blocker |

So: full 17.48 MB gzip body received → connection torn down → the web body
signalled the close as an **error** (a TCP reset instead of a clean FIN on
egress) → the process waits for stream data that will never come.

The two code defects that turn that into a 63-minute zombie:

1. **`Readable.fromWeb(res.body).pipe(createGunzip())` does not propagate
   the source's `error` into the piped destination.** The old handler stored
   the error in `sourceErr` and called `res.body.cancel(e)` — which is exactly
   why the NDW socket is gone from the fd table — but never terminated the
   gunzip stream, so `for await (…)` hangs. (Reproduced **in the hung pod**
   with a synthetic web stream: `BUG REPRODUCED: source error did NOT reach
   the gunzip reader`.)
2. **`AbortSignal.timeout(120 s)` only bounds the header phase** of the
   fetch — a body that arrives and then dies is outside its reach. Nothing
   else anywhere has a deadline on that read.

The `if (sourceErr.error) throw` line sat *after* the `for await` loop —
unreachable in this failure mode.

## Fix (all layers)

- **`ndw-ocpi.js`** — body consumption extracted to an exported
  `consumeGzippedJson(res)` (testable with a synthetic response). A source
  `error` is now answered deterministically: **all `content-length` bytes in
  hand → `stream.end()`**, the gunzip flushes and the full dataset is kept
  (verified in-pod: 100% of the payload recovered — the 17 MB is not
  discarded); **incomplete → `stream.destroy(e)`** and the run fails loudly.
  Stage logging added: `HTTP … streaming body (content-length …)`, a 30 s
  byte-count heartbeat (the last heartbeat is the stall point), and
  `body complete (… MB, N locations, … s)`.
- **`fr-irve.js`** — same latent class (131 MB body, `Readable.fromWeb`
  behind `guard()`): the guard now `destroy()`s the guarded stream on a
  source error, and the chunk reader heartbeats every 30 s.
- **`redis-client.js`** — `commandTimeout: 30_000`. node-redis v4 has no
  default timeout; one dropped reply on a healthy-looking connection would
  park any worker forever the same way. (Redis itself was healthy here —
  a fresh `GET` in the hung pod: 1 ms — but the failure mode is real and
  unbounded.)
- **`sync-cronjob.yaml` / `values.yaml`** — `activeDeadlineSeconds: 900`
  (worst-case source FR 131 MB needs several minutes; 15 min leaves headroom).
  A stuck worker is now killed and the job reports `Failed` instead of
  blocking the next cron slot under `concurrencyPolicy: Forbid`.
- **`test/ndw-stream-error.test.mjs`** — 3 hermetic tests driving the real
  `consumeGzippedJson` with a synthetic response: complete-body+error-at-close
  (the incident: must recover), truncated+error (must reject), clean end
  (happy path). Each carries a 10 s timeout, so the pre-fix behaviour reads
  as a red test. **Mutation-checked**: reverting the handler makes all three
  fail.

## Close conditions

* `test/ndw-stream-error.test.mjs` green (3/3), full suite green, chart
  render gate green. ✅ (57/57 + 3/3)
* In-cluster: after the image ships, an NL run logs the stages and either
  completes (`body complete … 90k locations`) or fails within the deadline —
  never a silent `Running` again.
* PR merged; next tagged release.

## Note

The hung v0.7.3 NL pod on the live cluster keeps running until the image is
replaced (or is killed manually — nothing useful is left to learn from it).
The 03:00 UTC cron will run against the new image after the upgrade.
