# Issue 140 — UK: Gridserve own OCPI open-data API (ec-subscription-key)

> **GitHub:** #214
> **Status:** open — implemented on dev and live-verified 2026-12-25 with the maintainer key; ships with the next release (then close #214)
> **Area:** providers (GB), deployment, docs
> **Date:** 2026-12-25

## Request

User request (2026-12-25): implement Gridserve in the UK, per their
"Gridserve PCPR Open Data — API Developer Documentation" (v1.0, Nov 2024);
the API key can be added to `.env`.

## API (from the doc)

- Base: `https://api.gridserve.com/ocpi/v1/`
- Auth: header `ec-subscription-key: <key>` on every request
- `GET /locations` → `{ "locations": [ OCPI 2.2 Location ] }`
- `GET /locations/{id}` → `{ "location": … }`
- `GET /tariffs` → `{ "tariffs": [ … ] }` (not needed for the map)
- Verified tokenless: no header → 401 "Access denied due to missing
  subscription key" (endpoint + header confirmed, key still unconfigured).

## Implementation (on dev)

- `app/providers/gb-gridserve.js` — single-key provider; reuses the shared
  OCPI 2.2 mapper (`app/ocpi-map.js`) so the four UK OCPI feeds can't drift;
  reads the `{locations:[…]}` envelope (accepts `{data:[…]}` and a bare array
  too, so an envelope change doesn't silently zero the feed); id prefix
  `gb:gridserve:`; file:// override for local testing; 401/403 → actionable
  error; no key → "set GB_GRIDSERVE_API_KEY" message, other UK sources run.
- `merge.js` — registered as a GB secondary (`providersForCountry` picks it
  up in both the single-container merge and the k8s per-country sync worker;
  no chart/compose logic change needed — GB already has a sync job).
- `source-meta.js` — `/sources` row (daily tier, like Fastned/Osprey).
- `docker-compose.yml` — `GB_GRIDSERVE_API_KEY` passthrough (empty default).
- `charge-map-chart/values.yaml` — env comment names the new variable.
- Docs: DATA_SOURCES.md (tree), API_KEYS.md (row), SECRETS.example.md
  (credential register), `/sources` lead 24→25 (coverage-strings guard).
- Tests: mapping + key-reader contract tests in `test/gb-mapping.test.mjs`
  (token-free, pinned against the documented shape). 120/120 green.
- `.env` (git-ignored) — a commented `GB_GRIDSERVE_API_KEY=` placeholder for
  the maintainer to paste the key into.

## Live verification (2026-12-25, maintainer key)

`load()` against `api.gridserve.com/ocpi/v1/locations`: **225 locations**
mapped, **102** survive the DC ≥300 kW rule (300–400 kW),
publishedAt 2026-12-25T03:00Z. Operator strings: `GRIDSERVE-GRD` (93 —
the party id, stamped as the name), `Gridserve Electric Freightway` (5),
plus partner-operated chargers listed in the network: GXO (1), Yusen (2),
Nissan (1). The first two first-word to `gridserve`/`gridserve-grd` — one
alias (`gridserve-grd` → `gridserve`) merges all 98 into the Gridserve CPO;
the partner operators are deliberately NOT aliased (they are the charger's
real operator, and labelling them "Gridserve" would be guessing against the
98% intent rule).

## Remaining

- Ship: the key goes into the k8s Secret for prod (local `.env` is set);
  the next release carries the provider.
- ~~A Gridserve logo~~ done — the site favicon (gridserve.com) is in the manifest
  at the 32x32 standard (`public/logos/gridserve.png`).
- The doc's example record is self-inconsistent (London post code with
  longitude −126 ≈ Alaska) — the test uses a real London coordinate; the
  live fetch above is the real plausibility check and all 225 sit in GB.
