# Issue 114 — Stray kubectl.sha256 file in repo root

> **GitHub:** #181 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (deleted + gitignore rule)
**Priority:** low (hygiene / secrets-scan noise)

`kubectl.sha256` (a checksum file from a local kubectl download) sits
untracked in the repo root. It is not secret, but it will (a) trip
`git add .` habits and (b) show up in any "what is this file" review.
Delete it and add `kubectl.sha256` (or a broader `*.sha256` rule, if
legitimate) to `.gitignore`.
