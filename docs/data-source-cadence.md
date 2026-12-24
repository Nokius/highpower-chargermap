# Data-source publication cadence — investigation (2026-12-21)

Method: for each of the 17 sources I probed the live feed for its own
freshness signal — in-data publication timestamp (`publicationTime`,
`modifiedAt`, `generatedAt`, `last_updated`), catalogue modification
stamp, or HTTP `Last-Modified`. Not the app's polling rate (6 h / 24 h),
but **how often the publisher actually refreshes the data**.

> **Scope note:** this snapshot was taken before DK (Danish NAP), the five
> GB feeds, and NO (NOBIL) were wired, so they have no row here. All 24
> current providers and their polling tiers live in
> [`../app/source-meta.js`](../app/source-meta.js) (and the country table in
> [`../DATA_SOURCES.md`](../DATA_SOURCES.md)) — this doc only documents the
> *publishers'* cadence for the 17 sources probed. The "Tier (our poll)"
> column below agrees with source-meta.js.

## Cadence table

| CC | Publisher | Tier (our poll) | Actual publisher cadence | Evidence |
|----|-----------|-----------------|--------------------------|----------|
| BE | Eco-Movement (Belgian NAP) | live (6 h) | **Continuous** (live EVSE status per page, DATEX II) | AFIR NAP — same family as the Danish NAP; per-EVSE live status | 
| SE | Trafikverket / Eco-Movement | daily | **Continuous** (DATEX II stream) | `publicationTime` = seconds before fetch |
| FI | Digitraffic AFIR | live | **Near real-time** | `modifiedAt` = minutes before fetch |
| CH | BFE / swisstopo | live | **Two feeds:** statuses live; locations **~2 mo old** | status `last_updated` today; locations `last_updated` 2026-10-30 |
| PT | Mobi.e | live | **~daily** (per-station, variable) | `generatedAt` hours before fetch; rows span last 24 h |
| ES | MITECO (RIPREE) | daily | **Irregular batch ("IRREG")** — register export, row stamps span months | `FECHA DE ULTIMA MODIFICACION` spans 2024-03 → 2025-10; one bulk CSV, no live status |
| IE | TII | live | **Daily-ish** (OCPI snapshot) | no per-record stamp; full daily snapshot |
| NL | NDW | daily | **Daily** | file `Last-Modified` = same day |
| AT | E-Control / ladestellen.at | daily | **Daily** (register export) | XLSX republished ~daily |
| FR | Ministry (IRVE) | live (decoupled) | **Two feeds, decoupled cadence (issue-016):** status refresh 6 h, register ~daily | dynamic `horodatage` = today; static no stamp |
| CY | EMS / FixCyprus | daily | **Daily** (DATEX II) | feed `publicationTime` = today |
| LT | Vialietuva (EMS) | daily | **Daily** (DATEX II) | `publicationTime` = today |
| PL | UDT EIPA | daily | **Daily** (register snapshot) | no in-file stamp; full daily snapshot |
| DE | Bundesnetzagentur | daily | **~Monthly** | CSV filename date = 2026-12-08 (13 d old) |
| GR | Ministry (Μ.Υ.Φ.Α.Η.) | live | **Static register frozen at 2026-03-10, but a ~10-min live status overlay is now consumed and joined onto it (issue-015)** | overlay `last_updated` = minutes old; static blob = 2026-03-10 |
| MT | REWS | daily | **Unknown / manual** | Google My Maps KML, no timestamp at all |
| TR | EPDK | daily | **Daily** (API) | feed republished daily |

## Key findings

1. **GR was the outlier — fixed (issue-015).** Its static data resource was
   named "Στατικά στοιχεία φορτιστών (**Ημερήσια Ενημέρωση**)" = *"static
   charger data (Daily Update)"*, but the underlying Azure blob was frozen
   at **2026-03-10**. We now consume the catalogue's second resource — a
   live status overlay republished every ~10 minutes (a ZIP of per-EVSE
   status/`last_updated`, no coordinates/power) — and **join it onto the
   static structure by EVSE `uid`** (the CH/FR pattern). Static is kept as
   the fallback, so a corrupt overlay never produces wrong data, and
   `publishedAt` is now the data's real age, not the catalogue edit time.
   GR moved `daily → live` in `source-meta.js`.

2. **None of the 16 are truly hourly.** The fastest are the OCPI/DATEX
   status feeds (BE, SE, CH, FR) which turn over on a **minutes** scale;
   the location/structure data refreshes **daily** at best. There is no
   source that publishes on a fixed hourly schedule, and none quarterly —
   the slowest *intended* cadence is DE at ~monthly. GR's frozen static
   register is now covered by its live status overlay (finding 1), so no
   source is left silently stale.

3. **CH and FR are dual-cadence**: a near-live *status* feed plus a slower
   *structure/register* feed. We model this for both: CH refreshes on the live
   tier; FR now refreshes the status feed every 6 h and re-streams the 131 MB
   register only when it is >24 h old (issue-016).

## What this means for the product

- The map's "live" badge and 6 h polling are honest for the status feeds.
- The "daily" tier is accurate for NL/AT/FR/CY/LT/PL/TR/DE-intended; DE is
  really monthly. GR is now a live-tier source (status overlay, issue-015).
- The `/sources.html` freshness table shows per-source `publishedAt`; since
  GR now reports the overlay's real age it reads "fresh" honestly, and
  MT/TR/IE/BE/NL show "–" (no publisher stamp) even though some are fresh.
