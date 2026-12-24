# ChargeMap — repository rules

## Git workflow (overrides global instructions)

- **Never push to `origin/main` directly.** Work on `dev` or a feature
  sub-branch, push *that*, and open a PR `dev → main`; a human merges.
- `main` is release-only: its history consists of merge commits (fast-forward
  or squashed) from merged PRs.
- Commit identity: `Nokius` / `foss@nokius.net` (already in local git config).
- After a merge lands on `main`, rebase/sync `dev` to `origin/main` and
  force-push `dev` so it stays a clean base.

## Release process

1. Version bump in `package.json`, `charge-map-chart/Chart.yaml` and the
   image `tag:` fields in `values.yaml`; CHANGELOG entry with the version.
2. Merge the PR to `main`; tag the release commit as `vX.Y.Z` — CI
   (`.github/workflows/build-image.yml`) builds and pushes the GHCR images
   (node app + `-api` Go image) tagged by the git tag.

## Secrets (hard rule)

- **Never put secrets in the repo.** A secret is anything that authenticates
  you: API keys/tokens passed in headers (e.g. `apikey`, `Authorization`,
  `Bearer`), passwords, client secrets, connection strings with credentials,
  private keys/certificates. Never commit one — not as a default, fallback
  or "public" value, not in code, docs, examples, env files, compose/Helm
  files or test fixtures. If the feed genuinely needs a credential, the
  provider reads it from an environment variable and fails gracefully when
  it is unset (stale-cache path); the deployment provides the value (compose
  passthrough / Helm value backed by a k8s Secret), never the repo.
- CI may reference secrets only via the `secrets` context (`${{ secrets.* }}`),
  which is what the workflows already do.
- If a secret is ever committed by accident: fix the leak first (rotate/
  revoke with the issuer where possible, purge from history with
  `git filter-repo`, force-push), and only then continue — and note it in
  the issue tracker.

## Conventions

- **Never integrate a data provider without being explicitly asked** — a
  country source is a product decision (data volume, refresh cadence,
  key requirements, licensing). Research/probe freely, but implementation
  and wiring only on request.

## Issue tracking (dual: local files + GitHub UI)

Every tracked item lives in **both** `.github/ISSUES/issue-NNN-*.md` (the
detailed record: repro, decisions, resolution) **and** as a GitHub issue
(the UI surface: status, labels, discoverable, linkable). 107 historical
issues were imported 2026-12-24 (files → UI, closed unless genuinely
open); each file carries a `> **GitHub:** #N` line and each UI issue's body
points back to its file. The file is the **source of truth**; the UI is the
window.

### Sensitive issues (hard rule)

An issue is **sensitive** when it documents credentials or security-recon
specifics: which secret leaked and where (files, commits, branches), the
exposure assessment, or unauthenticated probes against a third-party API
(endpoint behavior, 401 shapes, JWT/Basic handling).

- Sensitive issues keep their full detail **locally only**, in
  `~/.hpcm-issues/` (outside the repo). The repo file and the GitHub UI
  issue carry the **scrubbed** version: what was done and why, but no
  credential inventory, no commit hashes pointing at old secrets, no
  third-party auth mechanics — marked with a `> **LOCAL ONLY**` pointer
  to the vault copy.
- Never create a GitHub UI issue (or commit a repo file) for a sensitive
  item without the scrub already applied. When a finding is being written
  down for the first time, ask: "is this safe in a public repo?" — if not,
  vault it.
- `tools/sync-issues.mjs` treats scrubbed and full text as equivalent for
  drift checks (status is the field, not the body).

- **We create work:** GitHub issue first (so it has a number), then the
  local file with the `> **GitHub:** #N` reference in its header. When the
  item resolves: note it in the file *and* close the UI issue — both, or
  neither.
- **External work appears in the UI** (a reporter files an issue): run
  `node tools/sync-issues.mjs` — it finds UI issues with no local file and
  reports them. `--create` writes a stub `issue-NNN-<slug>.md` (next free
  local number, GitHub number in the header, reporter's text copied in,
  status *triage needed*); `--create --link` additionally comments the file
  path onto the GitHub issue so the reference exists both ways. Review the
  stubs, then commit + push (the script never commits).
- **Keep the two sides honest:** run `node tools/sync-issues.mjs` at the
  start of a session and before every release. It is read-only by default
  and reports (a) external issues without a file and (b) drift — file says
  done but the UI issue is still open, or the reverse. Reconcile drift
  deliberately (closing issues is never automated).
- **When something is unclear, ask before acting.** A user statement is a
  fact, not an instruction — don't implement what wasn't requested. When in
  doubt about scope or intent, one question beats a reverted change.
- Every new data source needs: a provider in `app/providers/`, a mapping in
  `app/merge.js` (`COUNTRY_TO_PROVIDER`) and `app/source-meta.js` (publisher,
  URL, tier), the Go API country list, Helm/compose sync jobs, and docs
  (README, DATA_SOURCES.md, CHANGELOG, in-app sources page).
- CPO branding (display names, logos, top-20 order) is generated by
  `node tools/gen-cpo-manifest.mjs` (from committed research in tools/research/) — do not hand-edit `cpo-logos.js` or
  `cpo-top20.js`.
