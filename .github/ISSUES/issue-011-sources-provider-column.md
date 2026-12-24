# Issue 011 — Sources page: Provider column shows URL/source names, not the publisher

> **GitHub:** #70 — mirrors this file (imported 2026-12-24).

**Found:** 2026-12-21, user report.

## Problem

The "Live countries" table on `/sources` is a **static** HTML block that has
drifted away from the source registry (`app/source-meta.js`), which is the
single source of truth and is already served by `/api/status` (publisher,
source, url, tier, freshness).

Concretely:

- The **Provider** column contains **URLs** mixed in with names:
  "E-Control / ladestellen.at", "Roadio / transportdata.be",
  "Μ.Υ.Φ.Α.Η. / data.gov.gr", "Vialietuva / data.gov.lt",
  "Traffic4Cyprus / fixcyprus.cy", "ich-tanke-strom.ch (BFE)".
- The **Link** column already links to that same URL — the URL appears twice
  per row, and the Provider column reads like a URL column.
- Several entries show the *source dataset* as the provider
  ("Mobi.e MOBI.Data", "Base nationale des IRVE", "REWS Charge My Ride").

## Fix

- Add a `format` field to every entry in `app/source-meta.js`
  (XLSX / OCPI / CSV / DATEX II / KML / REST / JSON / GeoJSON) so the
  registry carries the Data Type information that used to live only in the
  static table.
- `public/sources.html`: the "Live countries" table is now **rendered from
  `/api/status`** (same pattern as the freshness table): Provider =
  `publisher`, Data Type = `format`, Link = `url` (displayed as its domain,
  so the URL appears exactly once, as the row link). The static block is
  kept as a no-JS fallback, with corrected names and the duplicate URLs
  removed.
- Clean the one publisher string in the registry that carried a URL
  (cy-traffic4cyprus → "Traffic4Cyprus (national open-data publication)").

## Status

Fixed (v0.7.3, `dev`) — verified with Playwright at 1280×900 and 375×700:
all 16 rows render publisher names, the Provider column contains no
URL/domain text, every Link matches the registry URL, the page renders
fully without JS (static table), and there is no horizontal overflow on
mobile.

### What was done

- **Root cause:** `public/sources.html` carried a hand-maintained copy of
  the data-source table that had drifted from `app/source-meta.js` — the
  file that header calls “the single source of truth for the data-sources
  page”.
- **`app/source-meta.js`** — every entry now has a `format` field (OCPI,
  CSV, DATEX II, GeoJSON, KML, XLSX, REST, JSON) and a human-only
  `publisher` (no bare domain in the display name). The Lithuania entry was
  corrected to what `app/providers/lt-vialietuva.js` actually fetches:
  **Vialietuva (Lithuanian Roads Bureau)** / `ev.vialietuva.lt` /
  **DATEX II** — `data.gov.lt` is only the catalog landing page (dataset
  1854); the provider consumes the road operator's platform directly, and
  the data format is the same DATEX II the docs already say it is.
- **`tools/gen-sources-table.mjs`** (new) — regenerates the “Live countries”
  table in `public/sources.html` from the registry between two marker
  comments; idempotent. Re-run after changing country/publisher/source/
  format/url in the registry. The “Not live yet” table stays hand-maintained
  (those countries are not in the registry).
- **`app/server.js`** — `/api/status` now presents `publisher`, `source`,
  `url`, `format` from the registry (falling back to the cached values), so
  API consumers and the Data-freshness table see current registry data
  without waiting for the next sync. Freshness fields (fetchedAt,
  publishedAt, counts, error) stay cache-driven as before.
- **`public/sources.html`** — table regenerated; canonical URL fixed to
  `/sources.html` (it pointed at a 404 without the extension).
