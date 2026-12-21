# Issue 013 — Link column mixes raw/endpoint URLs with human pages

**Status:** OPEN
**Type:** inconsistency / provenance
**Severity:** low
**Component:** `app/source-meta.js` (regenerated into `public/sources.html`)

## Report

The Link column on the data-sources page has no consistent rule: some
entries point at the specific dataset page or a deep app link, others at
the plain site root, and at least one (TR) points at a raw API gateway
endpoint (`apigateway.epdk.gov.tr/sarjIstasyonlari/`) that a human cannot
usefully open.

## Decision (user, 2026-12-21)

Normalize the convention to **"best human landing page"** — the page a
reader can actually open to see/verify the data. Rules:

- Keep deep links **only** when they are stable, human-readable pages
  (dataset pages, official map pages, app sections) — e.g. the DE
  Ladesäulenregister map page, the GR dataset slug, the MT map page.
- Replace raw/rotting endpoints (API gateway paths, dated file URLs,
  UUID download links) with the publisher's human page.
- Never use dated/parameterized file URLs (the raw DE CSV has a date in
  the filename — it would break; that is why the registry already uses
  the human map page for DE).

## Fix

Audit every `url` in `app/source-meta.js`, verify each is live and
human-readable, apply the rule above, regenerate the table
(`node tools/gen-sources-table.mjs`), re-run the Playwright table check.

**Done (v0.7.3, `dev`):** all 16 URLs verified live (HTTP 200) and
human-readable via Playwright (titles/content sampled). Exactly one entry
violated the rule — TR pointed at the raw API gateway
(`apigateway.epdk.gov.tr/sarjIstasyonlari/`, HTTP 400 in a browser). It
now points at the EPDK **Şarj@TR** page
(`epdk.gov.tr/Detay/Icerik/1-3428/…`), the regulator's page for the
national charging-point search and the "Şarj İstasyonları Listesi".
The other 15 already complied: portal roots (CH, BE, IE, FR, PL, LT, NL,
SE, CY, PT) or stable dataset/map pages (FI AFIR, DE Ladesäulenregister,
GR dataset, MT map, AT app section).
