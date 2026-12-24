# Issue 087 — Tagline/README count Switzerland as an EU member ("15 EU")

> **GitHub:** #149 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

The map header tagline read **"15 EU + UK + Norway + Türkiye"** — but the
live set is **14 EU member states + Switzerland** (+ UK, NO, TR). The "15"
quietly counts Switzerland (a non-EU member) as EU; the total (18) was
correct either way. The same wrong number appeared in:

- `public/index.html` — the visible tagline
- `public/js/app.js` — a comment on `COUNTRY_NAMES`
- `README.md` — "(15 EU + the UK + Norway; …)" — whose country list also
  **omits TR** (it then adds "plus Türkiye" in a trailing clause)

## Fix

All three now read **14 EU + Switzerland, UK, Norway + Türkiye** (the
README's list is a clean 18-country list, no split clauses). The total
(18) is unchanged.

## Tracking (per user: "make sure we track this in case other countries get added")

The counts above were hand-written prose, so nothing stopped them drifting
when a country goes live. Added **`test/coverage-strings.test.mjs`**
(6 tests, wired into `npm test`): it re-derives the live country set from
`app/source-meta.js` (single source of truth), splits it EU / non-EU
against a fixed EU-27 list, and asserts the tagline, the app.js
`COUNTRY_NAMES` comment, the README line and the /sources lead all match.
Adding a country to `source-meta.js` now **fails the test suite** until the
prose is updated (for a new non-EU country its name also goes into the
test's `NON_EU_PROSE` map). Verified by mutation: temporarily adding "DK"
broke exactly the 4 prose tests; restoring the file brings the suite back
to green.

## Note

`public/sources.html` lead paragraph (issue-086) already said "14 EU
member states plus Switzerland, the UK, Norway and Türkiye" — consistent.
