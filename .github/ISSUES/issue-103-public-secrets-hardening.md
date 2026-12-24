# Issue 103 — Public-secrets hardening: full-history leak audit + gitleaks tripwire

> **GitHub:** #165 — mirrors this file (imported 2026-12-24).

**Status:** DONE — Phases 0-3 complete ( the repo's history is scrubbed and
verified clean on the remote; only the actual `public` visibility flip
(Phase 4) and the optional E-Control key request remains — tracked as deploy steps in DEPLOY.md/RENAME.md).
**Raised:** 2026-12-24, in preparation for making the repository public.

## Why

The repo has a private pre-launch history that will become public. A full
fingerprint sweep of **every commit on every branch** found a small number
of committed credential values in the history; all other tracked credential
material was verified clean across every commit.

> **LOCAL ONLY** — which credentials were found, where they sat (files,
> versions, branches, commit hashes) and their individual exposure
> assessment is recorded in the local vault copy of this issue, not here.
> The point that matters in public form: a handful of values were in
> history; all of them were subsequently verified to be either public data
> (re-published by the upstream sources themselves) or already revoked, and
> the history has since been rewritten and force-pushed so a fresh clone
> contains none of them.

## What this commit does (Phase 1 + 3)

1. **`se-trafficdata.js`** — the token fallback is gone. `resolveXmlUrl()`
   now throws when the trafficdata.se catalogue lookup fails, and the
   standard stale-cache path serves the last good data. Verified live: the
   catalogue resolves the resource and the provider serves 217 DC chargers
   with no stored credential at all.
2. **`.gitleaks.toml`** — repo leak policy: the default ruleset plus custom
   rules covering the leak shapes found above, with a scoped global
   allowlist for the test fixtures that legitimately contain quoted public
   station/OCPI IDs (`test/fixtures/nobil-nor.json`,
   `test/gb-mapping.test.mjs`) — scoped to those files, not all of `test/`.
   (gitleaks 8.x ignores rule-level allowlists; the global one works.)
3. **`.github/workflows/secrets-scan.yml`** — CI tripwire: gitleaks
   `--log-opts=--all` (working tree + full history) on every push and PR,
   failing the build on any hit. The two custom rules let a post-scrub
   history read as a genuine zero.
4. **`SECRETS.example.md`** (+ git-ignored `SECRETS.md`) — the internal
   credential register: variable → issuer → provider file → where the value
   lives (`.env` / GH Actions secret / k8s Secret) → last-rotated date.
   References values, never copies them. `API_KEYS.md` now points at it and
   was corrected (18 → 20 countries; DK no longer "blocked"; the SE token is
   described post-removal).
5. **Tree cleanups** — issue-088 no longer quotes the full Osprey username;
   `Chart.yaml` maintainer is a real address.

## Phase 0 — DONE (2026-12-24): re-verification reclassified both leaked tokens as public data

The original plan assumed all three leaked values needed issuer-side
rotation. Rigorous re-verification against the live sources reclassified
two of them as **public data, not secrets**:

- **AT key** — it is the ladestellen.at website's **own public web-app key**
  (embedded as `application.apiKey` in the site's public JS bundle, sent as
  the `apikey` header by every visitor's browser; extracted from the bundle
  when the provider was built, v0.3.0). Verified 2026-12-24: still the
  site's current public key in `main.*.js`, still returns HTTP 200 / ~4 MB
  XLSX. It cannot be "rotated" without breaking their site's own export
  button. Correct move: **request an issued key** — the E-Control email is
  drafted at `/tmp/econtrol-at-key-request.md` (pending the user's send).
  Until it arrives, the provider runs on the public key via the env var,
  which is legitimate for a public value (option A).
- **SE token** — the old `FALLBACK_XML_URL` token is **byte-for-byte
  identical to the token trafficdata.se's public, unauthenticated CKAN API
  publishes today** (verified 2026-12-24: same 42-char value in
  `resources[0].url`). Anyone who ever opened the catalogue had it. Nothing
  to invalidate — it is public feed metadata that rotates in place (which is
  exactly why the code now always resolves it fresh and stores no copy).
- **Osprey username** — a project contact mailbox (a contact address, not a
  password). No rotation required; scrubbed from the issue-088 body in
  Phase 1 and from history in Phase 2. The **password** was never in history
  (fingerprint sweep, above).

**Conclusion: no credential requires revocation before the history scrub.**
The scrub is hygiene (removing publicly-readable values from a public repo's
history), not breach containment. The only outstanding Phase 0 item is the
optional E-Control email — a robustness upgrade, not a blocker.

## Phase 2 — DONE (executed 2026-12-24)

`tools/public-scrub.sh` was run on a fresh clone of the remote exactly as
designed; every post-check passed **against the remote itself**:

- rewritten history force-pushed to all remote branches; no tags existed, so
  nothing else to push. **No branch protection blocked the force-push.**
- GitHub **auto-repointed the open PR #59** to the post-scrub SHAs (head =
  new dev, base = new main), so the pending `dev → main` merge is unaffected
  and now sits on the scrubbed history.
- A **pristine clone of the rewritten remote** (what a public user gets):
  gitleaks over its full history reads **0 leaks** (308 commits scanned);
  all three raw values are **0 blobs** across every branch; the scrubbed
  `at-ladestellen.js` carries the `[REDACTED:AT_LADESTELLEN_API_KEY]`
  placeholder, and the current `dev` tree has no credential in code at all.
- The two **local-only** pre-scrub `feat/*` branches (superseded; their
  unique files were all later replaced or intentionally dropped) were deleted
  locally and `git reflog expire --expire=now --all && git gc --prune=now`
  purged the old objects, so the working machine also reads 0 pre-scrub blobs.

Note: GitHub's `refs/pull/*` refs still point at pre-scrub commits (they are
managed by GitHub, not force-pushable, and a normal clone **does not fetch
them** — verified). They are therefore unreachable by ordinary `git clone` /`
`git fetch`, and the old objects will be garbage-collected by GitHub's
maintenance once no live PR references them. Since the values there are
public-data anyway (see Phase 0), this carries no exposure.
- **Phase 4 (launch):** final gitleaks run over the rewritten history must
  read 0; then flip the repo public.

## Verification

- Fingerprint sweep of every live credential value across the full commit
  history: after the scrub, none of the values are present in any branch.
- gitleaks over `--all` with `.gitleaks.toml`: a clean post-scrub remote
  clone and the local working repo both read **0 leaks**.
- `npm test`: 42/42 pass. SE provider live: 217 chargers, catalogue-only.
