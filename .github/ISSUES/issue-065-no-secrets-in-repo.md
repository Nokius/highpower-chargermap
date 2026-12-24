# Issue 065 — No credentials in the repo (remove the hard-coded Austria apikey)

> **GitHub:** #124 — mirrors this file (imported 2026-12-24).

**Area:** Security / secrets hygiene
**Status:** FIXED (credential removed from source & moved to the environment;
history caveat noted below)
**Reported by:** user directive (2026-12-23): "never put API header passwords
or any other secret into the repo and publish it on upstream."

## The problem

`app/providers/at-ladestellen.js` carried a **live `apikey` header value**
hard-coded as a fallback for `AT_LADESTELLEN_API_KEY` (a UUID; the value
itself is withheld here on purpose — it must not enter the repo a second
time, not even in prose). That is a credential published to the upstream
repo — exactly what the rule forbids. It was introduced in `7390c1a`
(v0.3.0) and is reachable from `origin/main`.

## What "secret" covers (now codified in AGENTS.md)

Anything that authenticates you: API keys/tokens passed in headers
(`apikey`, `Authorization`, `Bearer`), passwords, client secrets, credential
connection strings, private keys/certificates. Never committed — not as a
default/fallback/"public" value, not in code, docs, examples, env,
compose/Helm files or test fixtures.

## Fix

1. **`app/providers/at-ladestellen.js`** — the key is now read **only** from
   `AT_LADESTELLEN_API_KEY`, resolved lazily inside `load()` (so the
   deployment/env can set it after the module is evaluated). When unset the
   provider throws an actionable error and the merge layer serves the last
   good AT cache (the normal fallback) — no hard-coded fallback credential.
2. **`app/env.js`** (new) — if a `.env` exists at the repo root it is loaded
   into `process.env` **without** overriding vars the deployment already set.
   Imported first by `server.js` and `sync-country.js`. Absent file = no-op.
3. **`.gitignore`** — `.env` / `.env.*` added.
4. **Deployments supply the key, never the repo:**
   - local / single-container / compose: a git-ignored `.env`
     (compose passes `AT_LADESTELLEN_API_KEY` to the `sync-at` worker);
   - Helm: `sync.env` / `sync.envFrom` backed by a k8s Secret
     (values.yaml ships both empty, with a commented example);
   - CI: only via the `secrets` context (already the case for the workflows).
5. **Docs corrected** — `README.md`, `API_KEYS.md`, `DATA_SOURCES.md` no
   longer describe AT as "keyless" or claim a key ships in the repo.
6. **`AGENTS.md`** — a standing **secrets** rule records the policy and the
   "if it leaked: rotate + scrub history + force-push, then continue"
   response.

## Verification

- `.env` is git-ignored; the key value appears in **no** tracked file and in
  no `+` line of the diff (only the `-` removal line).
- With the key in `.env`: `env.js` loads it, the AT provider fetches
  successfully (12,778 chargers). Without it: clean actionable error, cache
  served.
- `npm test` 5/5 pass; server serves all 16 providers.

## History caveat (deliberate, not auto-handled)

The value is still present in **past** git history (`7390c1a`, reachable from
`origin/main`). This PR removes it from the *current* code and going forward;
it does **not** rewrite history. A full remediation would mean (a) rotating /
revoking the value with the issuer if it counts as a real credential, and (b)
`git filter-repo` history rewrite + force-push. Per the "ask before acting"
rule this is left as an explicit decision — note the ladestellen.at key is
the site's own web-app key and registering your own at `admin.ladestellen.at`
+ pointing the env var at it is the practical path if you want to stop relying
on it.
