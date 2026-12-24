# Issue 084 — Osprey row names the API in end-user copy

> **GitHub:** #146 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

The sources table's publisher cell for Osprey read
**"Osprey Charging, via their open-data API"** — the API is fetch
mechanics, not publisher information (issues 079/081/082/083). The cell
should name just the operator.

## Fix

- `app/source-meta.js` — the `gb-osprey` entry's `publisher` is now
  `Osprey Charging`; the table was regenerated from it (single-line diff).
- The "open-data API, token-gated" detail stays where it belongs: the
  `source`/`desc` fields (developer docs) — the row's link column already
  points at the API.

With this row, no publisher cell in the table carries "via the …"
plumbing wording any more.
