# Issue 081 — Be.EV row names the Fuuse proxy in end-user copy

> **GitHub:** #143 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

The sources table's publisher cell for Be.EV read
**"Be.EV, via the Fuuse open-data proxy"**. The proxy is a fetch-mechanics
detail (issue-079's jargon rule) — the row just needs the publisher:
**"Be.EV"**.

## Fix

- `app/source-meta.js` — the single source of truth for the table:
  publisher is now `Be.EV`.
- `public/sources.html` — table cell regenerated from the source of truth
  (`node tools/gen-sources-table.mjs`), so the change survives table
  regenerations.
- The Fuuse mechanics stay where they belong: the developer docs
  (`DATA_SOURCES.md`) and the source-meta `desc` (not rendered on the
  public page).
