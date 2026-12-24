# Issue 109 — deploy/ (local values overlay) is not git-ignored

> **GitHub:** #176 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (.gitignore)
**Priority:** high (secrets-rule proximity: the overlay references
`ghcr-pull` and would carry any future per-cluster credentials or
secrets-backed values)

The project rule (AGENTS.md) says the local deploy overlay is local-only —
"deploy/ directory is git-ignored". It is not: `.gitignore` has no entry,
so `deploy/values.yaml` shows as untracked and a stray `git add .` would
commit it (along with any token values a future deployer puts in it, e.g.
a `valueFrom` block or a hardcoded registry credential).

## Fix

- add `deploy/` to `.gitignore` (with the local-only comment)
- move the *example* overlay out of the repo into DEPLOY.md if one is
  wanted for reference (the runbook already inlines one)
