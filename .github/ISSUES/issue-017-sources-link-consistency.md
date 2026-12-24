# Issue 017 — Live-countries table: links mix "source" and "landing page" styles

> **GitHub:** #76 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Type:** data-quality / consistency (sources page + `/api/status`)
**Severity:** low
**Component:** `app/source-meta.js` (the `url` field), `public/sources.html`

## The inconsistency

The Link column on the Data-sources page should point at **where the data
actually is** — the dataset's detail page or the register itself — so a reader
lands on the source, not on a portal home page they then have to navigate.
Currently the column is inconsistent: some rows link to the specific source,
others to a generic portal root ("landing page approach").

## Audit (table link vs. the feed the provider actually fetches)

| CC | table link (today) | style | the source we consume |
|----|--------------------|-------|-----------------------|
| CH | `ich-tanke-strom.ch` | platform = source (OK) | BFE OCPI API |
| FI | `digitraffic.fi/…/afir/` | AFIR service page (OK — no dataset page) | `afir.digitraffic.fi` |
| NL | `opendata.ndw.nu/` | data index = source (OK) | `…/charging_point_locations_ocpi.json.gz` |
| BE | `transportdata.be/` | **portal root** | `…/dataset/road-public-charging-network` |
| IE | `data.gov.ie/` | **portal root** | `…/dataset/dxp-ocpi-api-service-ev-charging-infrastructure-data` |
| FR | `transport.data.gouv.fr/` | **portal root** | `…/datasets/base-nationale-des-points-de-recharge-…-irve` |
| PL | `eipa.udt.gov.pl/` | register = source (OK) | same |
| LT | `ev.vialietuva.lt/` | register = source (OK) | same |
| DE | `bundesnetzagentur.de/…/Ladesaeulenkarte/start.html` | register page (OK) | data CSV |
| SE | `trafficdata.se/` | **catalog root** | `…/dataset/public-charging-infrastructure-datex-ii-afir-from-eco-movement` |
| CY | `fixcyprus.cy/…/electric_vehicle_chargers/` | feed = source (OK, issue-014) | same |
| PT | `data.mobie.pt/` | **portal root** | `…/mapas/rede-total-disponivel` (no dataset page) |
| GR | `data.gov.gr/dataset/…` | dataset page (OK) | same |
| MT | `rews.org.mt/…/ev-charging-pillars-map/` | register page (OK) | Google My Maps KML |
| AT | `ladestellen.at/#/electric` | register = source (OK) | `…/api/point-data-export/xlsx` |
| TR | `epdk.gov.tr/…/1-3428/…` | human page (issue-013) | API gateway |

Five rows (BE, IE, FR, SE, PT) point at a portal/catalog home that does not
directly show the data; the rest already point at the source.

## Fix

Point the five at the specific page where the data is published (verified 200
and documenting the exact resource we fetch):

- BE → `https://transportdata.be/dataset/road-public-charging-network`
- IE → `https://data.gov.ie/dataset/dxp-ocpi-api-service-ev-charging-infrastructure-data`
- FR → `https://transport.data.gouv.fr/datasets/base-nationale-des-points-de-recharge-pour-vehicules-electriques-en-france-irve`
- SE → `https://trafficdata.se/dataset/public-charging-infrastructure-datex-ii-afir-from-eco-movement`
- PT → `https://data.mobie.pt/mapas/rede-total-disponivel` (no per-dataset
  page exists on data.mobie.pt; the network map is the closest source view)

CH and FI intentionally stay as-is: they link to the platform/service page
because those sources publish no per-dataset page (the data is served from a
separate host, `api.emobility-prod.prometheon.bfe.admin.ch` / `afir.digitraffic.fi`).

## Convention (recorded so it stays consistent)

The Link column points to **the specific page where this dataset is published
or viewable** — a dataset detail page or the register itself — never a generic
portal home page that requires further navigation. Where no per-dataset page
exists, the link goes to the closest source view (the register, the data index,
or — only if there is no human page at all — the dataset feed itself, the CY
exception from issue-014).

## Acceptance

- All 16 rows point at the dataset/register (not a portal home).
- Every link resolves (200) and lands on a page describing the data we consume.
- `source-meta.js` is the single source of truth; the table is regenerated from
  it (no hand-editing `sources.html`).


## Resolution (DONE)

Changed the five `url` fields in `app/source-meta.js` from portal roots to
the specific page where the data is published (regenerated the table via
`tools/gen-sources-table.mjs`):

- BE → `transportdata.be/dataset/road-public-charging-network`
- IE → `data.gov.ie/dataset/dxp-ocpi-api-service-ev-charging-infrastructure-data`
- FR → `transport.data.gouv.fr/datasets/base-nationale-des-points-de-recharge-pour-vehicules-electriques-en-france-irve`
- SE → `trafficdata.se/dataset/public-charging-infrastructure-datex-ii-afir-from-eco-movement`
- PT → `data.mobie.pt/mapas/rede-total-disponivel` (no per-dataset page exists;
  the network map is the closest source view)

All 16 links verified to resolve (HTTP 200). The table label still shows the
recognisable hostname (the generator's convention); the **href** is what was
inconsistent and is now uniformly the dataset/register. CH and FI keep their
platform/service page (they publish no per-dataset page). The recorded
convention (dataset detail page or the register itself, never a portal home)
is now reflected by every row.
