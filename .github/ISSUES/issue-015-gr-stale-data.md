# Issue 015 — GR data is frozen at 2026-03-10 despite being labelled "daily"

> **GitHub:** #74 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (v0.7.3, `dev`) — see resolution below
**Type:** bug (data quality)
**Severity:** high (a live country silently serves ~9-month-old data)
**Component:** `app/providers/gr-ypfahi.js`, `public/sources.html` (freshness table)

## Report

The Greek source (Ministry of Infrastructure & Transport, register Μ.Υ.Φ.Α.Η.)
is classified `daily` and its catalogue resource is literally named
"Στατικά στοιχεία φορτιστών (**Ημερήσια Ενημέρωση**)" — *"static charger data
(Daily Update)"*. But the actual data blob is frozen:

- `Last-Modified: Tue, 10 Mar 2026`
- in-data `last_updated: 2026-03-10T01:08:40` / `01:52:48`

So the app re-downloads the same stale file every 24 h and presents it as
fresh. The `/sources.html` freshness table shows the stale `publishedAt`
(2026-11-26, the *catalogue* `metadata_modified` — itself misleading) with
no alarm, and the map shows 2026-03 charger positions/states for Greece.

## Root cause

`gr-ypfahi.js` resolves the data URL via CKAN `package_show` and takes
`resources[0].url` — the **static** blob. It reports
`publishedAt = metadata_modified` (the catalogue record's edit time), which
is *not* the data's real age. The catalogue has a second resource,
"Δυναμικά στοιχεία φορτιστών (ενημέρωση κάθε 10 λεπτά)" — *dynamic, updated
every 10 minutes* — that we do not consume.

## Fix plan

1. Investigate the dynamic (10-min) resource: format, size, fields, auth,
   and whether it carries position + live state. If it's a clean superset,
   switch the provider to it (keep the static blob as fallback).
2. If the dynamic feed is unusable, fix the staleness *honesty*: report
   `publishedAt` from the data's own `last_updated` (max across records),
   not the catalogue `metadata_modified`, so the sources page shows the true
   ~9-month age.
3. Surface staleness in the UI: the freshness table should flag a source
   whose `publishedAt` is far older than its tier window (already has a
   `stale`/`warn` path — verify it fires for GR once the real age is
   reported), and ideally the map footer meta reflects it.
4. Regenerate/verify with Playwright; document the outcome in
   `docs/data-source-cadence.md`.

## Acceptance

- Greece's markers reflect the freshest data the publisher actually makes
  available, **and/or**
- the sources page clearly shows Greece's data is stale (no longer
  presented as daily-fresh), and
- no regression on the other 15 sources.

## Resolution (DONE, v0.7.3 `dev`)

Consumed the dynamic overlay. `gr-ypfahi.js` now fetches **both** resources
in parallel: the static register (coordinates, operator, connector power)
**and** the ~10-min dynamic ZIP (live per-EVSE status), joined on the
OCPI **EVSE `uid`** (≈85% of static EVSEs have a live counterpart — the
rest fall back to the static status). This is the same structure/status
split already used for CH and FR.

- **Honest `publishedAt`**: now the freshest official publication actually
  used — the overlay's max `last_updated` when the overlay loaded, else the
  static file's own `last_updated`. The catalogue `metadata_modified` is no
  longer used (it was the catalogue *edit* time, not the data's age — the
  root of the misleading "daily" impression).
- **Robust overlay reader**: the publisher rewrites the ZIP every ~10 min
  and the transport may deliver it gzip-wrapped or (rarely) truncated, so
  the reader unwraps gzip by magic-byte sniff, reads the single JSON member
  via the proven EOCD→central-dir reader (mirrors `at-ladestellen.js`),
  strips a UTF-8 BOM / stray backtick, and on **any** failure falls back to
  the static statuses — and then reports the *static* file's true age rather
  than claiming fresh data it did not get. A corrupt overlay never yields
  wrong data.
- **Tier**: GR moved `daily → live` in `source-meta.js` (it now carries a
  minutes-fresh status feed), so it refreshes on the 6 h live cadence and
  the sources page labels it a live feed.

Verified end-to-end: `/api/status` reports `gr-ypfahi publishedAt` within
minutes of the overlay's publish time, `tier: live`, `status: fresh`; the
`/sources.html` freshness table shows Greece green/"fresh" at 6 h cadence;
no page errors; the other 15 sources unchanged.
