# Issue 082 — IONITY row names the register instead of the publisher

> **GitHub:** #144 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

The sources table's publisher cell for the IONITY UK row read
**"IONITY GmbH, via the Eco-Movement charge point register"** — the row
publishes the UK register, so the publisher cell should say
**"Eco-Movement"** (the user's wording; the register's operator), not
describe the plumbing.

## Fix

- `app/source-meta.js` — the `gb-eco-movement` entry's `publisher` is now
  `Eco-Movement`; the table was regenerated from it (single-line diff).
- The "IONITY rides this register" detail stays where it belongs: the
  `desc` field (not rendered on the public page) and `DATA_SOURCES.md`.
