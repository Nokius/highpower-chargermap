# Issue 014 — CY Link points at the FixCyprus road-incident app, not the charger data

> **GitHub:** #73 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (v0.7.3, `dev`) — the CY row now links the dataset
endpoint (verified: opens the DATEX II feed in a browser) and names the
real data creator (Ministry of Energy / EMS) in the Provider column.
**Type:** bug / provenance
**Severity:** medium (wrong content under the "where does the data come from" link)
**Component:** `app/source-meta.js` (regenerated into `public/sources.html`)

## Report

The user noticed the Cyprus row links to `https://fixcyprus.cy/`, which
opens a **mobile app landing page** ("Download FixCyprus app, report
issues related to the road network") — not the expected data source.

Confirmed: FixCyprus is KIOS's road-incident reporting app. The EV
charger data is one of its open-data datasets, published by the
**Department of Electrical and Mechanical Services (EMS)** (per the
feed's `publicationCreator`). The feed is the only machine-readable
publication — there is **no human dataset page** for it:

- `fixcyprus.cy/` → app landing page (the reported glitch)
- `fixcyprus.cy/mcw/en/open/stats/` → road-incident statistics only
- `data.gov.cy` (national portal) → no EV-charger dataset
- `fixcyprus.cy/gnosis/open/…` (portal dataset page patterns) → 404

## Decision

Documented exception to the issue-013 "best human page" rule: when no
human-facing page exists for the data, link the **actual dataset**
(`https://fixcyprus.cy/gnosis/open/api/nap/datasets/electric_vehicle_chargers/`).
It is stable (no date/UUID in the path) and shows the real data (DATEX II
XML) in a browser, so it still serves "see/verify the data" — better than
a page about the wrong thing. The rule's intent (no rotting, no
unusable links) is preserved.

The publisher string is corrected to name the data creator (EMS, Ministry
of Energy) rather than the platform alone.

## Fix

- `source-meta.js`: CY `url` → the dataset endpoint; `publisher` →
  "Ministry of Energy (EMS), via FixCyprus open data"
- regenerate the table, verify the link renders and is live
- note the exception in the issue-013 doc
