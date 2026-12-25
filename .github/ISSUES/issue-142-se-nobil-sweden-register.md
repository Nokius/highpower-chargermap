# Issue 142 — Sweden: switch from the Eco-Movement test feed to the NOBIL national register

> **GitHub:** #216 (linked)
> **Status:** open — implemented on dev; ships with the next release (then close #216)
> **Area:** SE data source
> **Date:** 2026-12-25

## Trigger

The Energimyndigheten "Utvecklare" page for the Swedish charging register
("Laddinfrastruktur — registrera din laddstation") states the register data
is served by **NOBIL** — the same provider as Norway (issue-074). So the
question from issue-141 ("the NAP has no public API") is moot: the Swedish
register *is* the NOBIL feed, reachable with the key we already have.

## Verification (2026-12-25, existing NO_NOBIL_API_KEY)

`POST https://www.nobil.no/api/server/datadump.php` with
`countrycode=SWE` returns **10,741 stations, all Land_code SWE**:

- records updated **through 2026-12-25 (today)** — actively maintained,
  not a snapshot
- `Availability` on **all** stations (10,631 "Public") — availability
  metadata, which the old trafficdata feed lacked entirely
- `Vehicle type` on **all** stations → the HDV mark (issue-095) works
  from the register itself: the vocabulary is a closed set (cars and
  vans / all vehicles / boats / van / hydrogen / biogas / **truck**),
  and exactly 4 stations carry the "Rechargeable Medium or heavy truck"
  class — all 4 correctly marked. (Hydrogen "trucks" are hydrogen
  fueling, not electric DC fast charging — correctly not marked,
  fail-closed.)
- Re-parsing through the shared NOBIL mapper: **1,106 DC ≥300 kW
  markers** (max 1,300 kW) — independently re-counted from the raw
  dump, exact match
- License: CC BY 4.0 — same as the Norwegian register

Only `SWE` works as the countrycode (`SWEDEN`/`SW` → empty).

## Changes

- `app/providers/no-nobil.js` — refactored into a shared per-country core:
  `makeNobil(cfg)` with `country`/`countrycode`/`landCode`/`provider`/
  `idPrefix`/`label`. The exported `load`/`toCharger` keep the exact NO
  config, so Norway is byte-for-byte unchanged (contract tests pass
  untouched). The dump filter additionally drops records whose `Land_code`
  disagrees with the country (defensive; the feed is already scoped).
- `app/providers/se-nobil.js` (new) — thin wrapper, `makeNobil` with
  `countrycode=SWE`, `se:nobil:` id prefix, `provider "se-nobil"`.
- `app/merge.js` — `OWNERSHIP.SE` → `se-nobil` (import + registry +
  header comment). One owner per country, so the old feed is out, not
  demoted.
- `app/providers/se-trafficdata.js` — **deleted** (git history keeps it).
- `app/source-meta.js` — `se-nobil` entry (publisher NOBIL (Svea Vägen),
  CC BY 4.0, daily tier, key `NO_NOBIL_API_KEY`).
- `public/sources.html` — the "test data" hint replaced with the register
  description (availability + vehicle classification + non-public sites).
- `public/js/app.js` — `se-nobil` added to `HDV_REASON` and the CPO-card
  reason label map (the client keys HDV reason lines by provider name;
  without this, SE truck sites would get a blank reason line).
- `docker-compose.yml` — `sync-se` passes `NO_NOBIL_API_KEY` (the k8s chart
  needs no change: all sync jobs already inherit the shared
  `chargemap-sync-secrets` via `envFrom`).
- Docs: DATA_SOURCES.md (tree + the live SE row, incl. why it used to be
  flagged test data), README.md tree, SECRETS.example.md, API_KEYS.md
  (one key covers NO+SE).
- `test/fixtures/status-go.json` — the SE row carries the new
  publisher/source strings (the contract test checks structure, not names).
- `issue-141` closed as resolved by this one.

## Why the clean flip (not a parallel second source)

The ownership model is one owner per country. The NOBIL feed strictly
dominates the old one: real vs test-labelled data, 155 vs 16 markers,
live availability + vehicle type vs none. Keeping the old feed would only
add stale, duplicate markers to the same country.

## Follow-up

- **Issue 143 (#217)** — the register stamps the operator `BEV_R CHARGE`
  for 22 1,300 kW MCS truck hubs; the brand is **Z-kW** (LIR Teknik,
  lirteknik.se). A `bev_r` → `z-kw` CPO alias keeps them under a
  recognizable name.

## Deployment note

Production picks this up with the next release; the cluster's shared sync
secret already carries `NO_NOBIL_API_KEY`, so **no secret change is
needed** — the flip is purely code.
