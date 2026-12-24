# Issue 083 — Cyprus row names the FixCyprus proxy in end-user copy

> **GitHub:** #145 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

The sources table's publisher cell for Cyprus read
**"Ministry of Energy (Department of Electrical and Mechanical Services),
via the FixCyprus open-data API"** — "via the FixCyprus open-data API" is
fetch mechanics (issues 079/081/082), not publisher information.

## Fix

- `app/source-meta.js` — the `cy-traffic4cyprus` entry's `publisher` is now
  `Ministry of Energy (Department of Electrical and Mechanical Services)`;
  the table was regenerated from it (single-line diff).
- The "data rides the FixCyprus open-data API" detail stays where it
  belongs: the `source`/`desc` fields (developer docs) — the row's link
  column already points at the catalogue.
