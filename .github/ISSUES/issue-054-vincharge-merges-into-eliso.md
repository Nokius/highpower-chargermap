# Issue 054 — VINCharge 1/2/3 GmbH stations are eliso sub-brands; merge the CPOs

> **GitHub:** #113 — mirrors this file (imported 2026-12-24).

**Status:** FIXED
**Severity:** medium (one company shown as two operators; wrong icon/domain)

## Problem

The BNetzA register lists eliso's fleet under several operator names
(`Betreiber`): `eliso GmbH`, `VINCharge 1 GmbH`, `VINCharge 2 GmbH`,
`VINCharge 3 GmbH`, `eliso Voltix Truck Charging GmbH`, `eliso public
GmbH`. The eliso-named ones already collapsed to the `eliso` CPO
(21 stations, correct icon/domain). But the first-word chop turned
"VINCharge N GmbH" into a separate `vincharge` CPO (35 stations) whose
manifest entry carried a **foreign icon** (`vincharge.in` — an Indian
company, HTTP 406, dead) and the wrong domain. One company, two
operators, one of them misbranded.

Verified against the raw register: the provider copies the `Betreiber`
column verbatim; the split is purely our normalisation (correct
behaviour, not a provider bug). The register is the source of truth for
the legal-entity names; the brand mapping is a display decision.

## Fix

- **`app/merge.js`** — `CPO_ALIASES` gains `vincharge: "eliso"` (same
  mechanism as the E.ON/EDRI alias, issue-021). The 35 VINCharge
  stations now count under `eliso` (56 total); the CPO list drops from
  484 to 483 operators.
- **`public/js/cpo-logos.js`** — the orphaned `vincharge` manifest entry
  is removed (mirroring how `edri` is absent from the shipped manifest);
  every station now resolves to `eliso` → "Eliso", `logos/eliso.png`,
  `eliso.io`.
- **`public/logos/vincharge.png`** — deleted (the unused vincharge.in
  icon).
- **`tools/research/cpo-top60.json`** — the raw `vincharge` key is kept
  with a note that it is aliased to `eliso` (the E.ON/EDRI precedent:
  raw keys stay in the research JSON, not in the shipped manifest).

## Verified

- API: 0 `vincharge` chargers, 56 `eliso` (21 + 35), 483 distinct CPOs.
- UI: no "vincharge" row; the Eliso row shows the eliso logo +
  eliso.io; focusing it shows 49 stations at the 400 kW default band
  (7 of the 56 are sub-400 kW) and 56 at 300 kW.
- Full Playwright regression 041–054 passes (the suites read their
  operator total dynamically).
