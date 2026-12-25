# Issue 115 — GHCR: delete/clean the pre-rename (highpower-chargemap) packages

> **GitHub:** #182 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-24) — packages deleted (verified: no tokens issued for any of the three)
  visibility flip, which required package-page access anyway)
**Priority:** medium (public hygiene — the repo is now public; stale
  private packages under the old name are dead weight and a confusion
  source, as this deploy proved twice)

After the repo rename, CI pushes under the new name (`highpower-chargermap`),
but the old-named packages (`highpower-chargemap`, `-api`, and any
`-frontend`) still exist on GHCR with 40+ stale tags from pre-rename
builds. They are currently **private** (anonymous token exchange 401s), so
they are not publicly visible — but they hold images, occupy the namespace,
and will confuse the next person who types the old name.

## Do

1. Delete the old-named container packages via the GitHub UI
   (Packages → each `highpower-chargemap*` → … → Delete) — the GHCR API
   rejects DELETE (405); only the GitHub REST/UI works for GitHub-owned
   packages. The token currently lacks `read:packages`; either add that
   scope to a fresh token or just click through the UI (3 packages).
2. Optional hardening: a dependabot/CI guard that fails if a build ever
   pushes a tag whose name does not contain the current repo name.
