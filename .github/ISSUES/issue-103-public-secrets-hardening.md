# Issue 103 — Public-secrets hardening: full-history leak audit + gitleaks tripwire

**Status:** Phase 1 + 3 done (this commit) — history scrub (Phase 2) and
rotations (Phase 0) pending; see plan below.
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

## Remaining (Phase 0 + 2 — human-in-the-loop)

- **Phase 0 (rotate first):** issue a new ladestellen.at key (the old one
  must be dead *before* the history surgery — GitHub retains pre-rewrite
  commits); invalidate the SE token with Eco-Movement (optional: Osprey
  password).
- **Phase 2 (scrub) — rehearsed and verified, tool committed:** `tools/public-scrub.sh`
  rewrites all refs/tags/commits via `git filter-repo --replace-text`. A full
  end-to-end rehearsal on a throwaway clone passed every check: gitleaks over
  the rewritten history reads **0 leaks**, all three raw values are **0 blobs
  across all refs**, and **42/42 tests pass** on the scrubbed history. Running
  it for real is mechanical: rotation (Phase 0) first, then the script's
  numbered steps. Two refinements were baked in after the first rehearsal:
  the placeholder is the bracketed `[REDACTED:VAR]` form (a bare token-shaped
  placeholder re-tripped the `url-embedded-token` rule), and the scrub value
  for the Osprey login is the exact username (a greedy `\S+` capture grabbed
  the trailing markdown backtick and mangled issue-088).
- **Phase 4 (launch):** final gitleaks run over the rewritten history must
  read 0; then flip the repo public.

## Verification

- Fingerprint sweep of all 12 live credential values across `git rev-list --all`
  (8-char prefixes): only the AT key, the SE token and the Osprey username
  hit; every other value is absent from all history.
- gitleaks 8.30.1 over `--all` with `.gitleaks.toml`: 4 findings, all
  historical (1 AT key + 3 SE `?token=` lines) — the expected pre-scrub
  baseline.
- `npm test`: 42/42 pass. SE provider live: 217 chargers, catalogue-only.
