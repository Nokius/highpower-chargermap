# Issue 112 — Credential env-var names: runbook and providers disagree (Osprey)

> **GitHub:** #179 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (DEPLOY.md + SECRETS.example.md)
**Priority:** medium (a documented-but-wrong key silently disables a source)

`DEPLOY.md` "Create the sync secrets" documents
`GB_OSPREY_USERNAME` / `GB_OSPREY_PASSWORD`. The provider
(`app/providers/gb-osprey.js`) reads four variables with a fallback chain:
`GB_OSPREY_USERNAME` / `GB_OSPREY_PASSWORD` **or** `GB_OSPREY_TOKEN` (+
`GB_OSPREY_TOKEN_URL`) — i.e. username/password are one supported mode and
token is another, and the two are **mutually exclusive alternatives**, not
a pair to fill in together. The runbook implies a single mode.

Also audit while in there:
- `BE_NAP_TOKEN` / `DK_DANISH_NAP_TOKEN` exist as fallbacks in the BE/DK
  providers but appear in no docs — decide which name is canonical and
  delete or document the alias.
- The runbook says "six token-gated countries" but lists **eight** keys;
  fix the count or the list.
- Add the rule to SECRETS.example.md: for each gated source, *exactly* which
  variable(s) satisfy it, so a missing/wrong key is a 10-second diagnosis
  instead of an archaeology dig (this deploy lost an hour to it).
