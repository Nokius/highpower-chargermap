# Issue 103 — Public-secrets hardening: full-history leak audit + gitleaks tripwire

> **GitHub:** #165 — mirrors this file (imported 2026-12-24).

**Status:** DONE — Phases 0-3 complete ( the repo's history is scrubbed and
verified clean on the remote; only the actual `public` visibility flip
(Phase 4) and the optional E-Control key request remains — tracked as deploy steps in DEPLOY.md/RENAME.md).
**Raised:** 2026-12-24, in preparation for making the repository public.

## Why

The repo has a private pre-launch history that will become public. A full
fingerprint sweep of **every commit on every branch** found two credentials
that reached history (all other credentials — GB Eco-Movement ×3, Fastned
pair, Osprey password, NOBIL, DK/BE NAP tokens, `.env`, `data/cache.json` —
were verified clean across all 346 commits):

| Leak | Where | Exposure |
|---|---|---|
| 🇦🇹 `AT_LADESTELLEN_API_KEY` (UUID-shaped, 36 chars) | hardcoded as the `API_KEY` fallback in `app/providers/at-ladestellen.js`, introduced v0.3.0 (`7390c1a`), removed in `51b27c6` (issue-065) — but the removal is **dev-only**, so `origin/main`'s tip still contains it | reachable from `origin/main`; the key is a **registered** ladestellen.at key, not just the site's public web-app key |
| Eco-Movement **SE** token (42 chars) | hardcoded as `?token=…` in the `FALLBACK_XML_URL` constant of `app/providers/se-trafficdata.js` — **still in the current tree and on `main`** | every clone reads it; a committed rotating token is a committed secret |

Secondary: the full Osprey **username** (a project mailbox address) is quoted
in the issue-088 body (it's a contact address, low risk, but it is the API
login name). `Chart.yaml` carried a `you@example.com` maintainer placeholder.

## What this commit does (Phase 1 + 3)

1. **`se-trafficdata.js`** — the token fallback is gone. `resolveXmlUrl()`
   now throws when the trafficdata.se catalogue lookup fails, and the
   standard stale-cache path serves the last good data. Verified live: the
   catalogue resolves the resource and the provider serves 217 DC chargers
   with no stored credential at all.
2. **`.gitleaks.toml`** — repo leak policy. Default ruleset plus two custom
   rules covering exactly the two leak shapes above (UUID-shaped key in a
   code assignment; token embedded in a URL query string). A scoped global
   allowlist exempts the two test fixtures that legitimately contain quoted
   public station/OCPI IDs (`test/fixtures/nobil-nor.json`,
   `test/gb-mapping.test.mjs`) — scoped to those files, not all of `test/`.
   (gitleaks 8.30 ignores rule-level allowlists; the global one works.)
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

- rewritten history force-pushed to all three remote branches
  (`main` `dc2dda9→ab7df08`, `dev` `fbc42eb→7f591ed`,
  `feat/v0.6.1-quality-audit` `a8c6394→068497e`); no tags existed, so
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

- Fingerprint sweep of all 12 live credential values across `git rev-list --all`
  (8-char prefixes): only the AT key, the SE token and the Osprey username
  hit; every other value is absent from all history.
- gitleaks 8.30.1 over `--all` with `.gitleaks.toml`: 4 findings, all
  historical (1 AT key + 3 SE `?token=` lines) — the expected **pre-scrub**
  baseline. **Post-scrub (2026-12-24):** the same scan reads **0 leaks** over
  the rewritten remote history and over the local working repo (430 commits
  including the superseded local branches before their deletion; 308 commits
  on a pristine remote clone).
- `npm test`: 42/42 pass. SE provider live: 217 chargers, catalogue-only.
