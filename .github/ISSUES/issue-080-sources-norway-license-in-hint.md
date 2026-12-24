# Issue 080 — Norway hint on /sources names the license in end-user copy

> **GitHub:** #139 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

The Norway hint on the sources page read:

> Norway: the national NOBIL register (**Enova SF, CC BY 4.0**). The
> register also includes non-public locations (fleet, depot and truck
> chargers) — all of them appear here.

"CC BY 4.0" is a licensing/technical detail that belongs in developer
documentation (`DATA_SOURCES.md`, the issue file), not in the end-user
hint. The hint is about what the data *is* (a national register, run by
the state enterprise) and that non-public locations are shown too.

## Fix

- `public/sources.html` — hint now reads "Norway: the national NOBIL
  register (Enova SF). …" — license dropped.
- The license is still named where it belongs: `DATA_SOURCES.md` and the
  generator's source-of-truth note. (The table's publisher cell
  `app/source-meta.js` → `gen-sources-table.mjs` still carries
  "(CC BY 4.0)"; user opted to keep the scope to the hint — revisit if the
  user also wants it out of the table.)
