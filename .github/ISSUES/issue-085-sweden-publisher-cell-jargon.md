# Issue 085 — Sweden publisher cell names the catalogue in end-user copy

> **GitHub:** #147 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

The sources table's publisher cell for Sweden read
**"Trafikverket, via TrafficData.SE (Eco-Movement)"** — the catalogue
name is plumbing. The cell now reads just the publisher:
**Trafikverket**.

## Fix

- `app/source-meta.js` — the `se-trafficdata` entry's `publisher` is now
  `Trafikverket`; the table was regenerated from it (single-line diff).
- Where the data flows from (Trafikverket → Eco-Movement → the
  TrafficData.SE catalogue) stays in the developer docs and the row's
  link column, which points at the catalogue itself.
