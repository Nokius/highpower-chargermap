# Issue 140 — UK: Gridserve own OCPI open-data API (ec-subscription-key)

> **GitHub:** #214
> **Status:** done (provider + wiring on dev; live fetch pending the key)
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

## Remaining

- The maintainer pastes the key into `.env` (local) / the k8s Secret (prod);
  a local `node app/sync-country.js` (COUNTRY=GB) then verifies counts and
  the CPO string against the live feed.
- A Gridserve logo (until then the app shows the initial badge).
- The doc's own example is self-inconsistent (London post code with
  longitude −126 ≈ Alaska) — the test uses a real London coordinate; a live
  fetch is the real check that coordinates are plausible.
