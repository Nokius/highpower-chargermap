# Issue 069 — UK (GB): Fastned's own OCPI 2.2 API

**Status:** OPEN — provider wired and ready; **awaiting token from the user**
**Priority:** medium (new UK coverage; degrades to zero markers without the token)

## What Fastned provides

Fastned runs its own OCPI 2.2 outbound API for the UK, token-gated:

- `GET https://uk-public.api.fastned.nl/uk-public/ocpi/cpo/2.2.1/locations`
- `GET https://uk-public.api.fastned.nl/uk-public/ocpi/cpo/2.2.1/tariffs`

Verified tokenless 2026-12-23: both answer `403 MissingAuthenticationTokenException`
(AWS API Gateway) — the endpoints exist and expect an `Authorization` header.
The user has a token and supplies it on request — **it must never be written to
the repo or any tracked file** (AGENTS.md). It goes into `.env` as
`FASTNED_UK_TOKEN` (or the deployment's env/Secret).

## One operator, two feeds — Fastned NL + Fastned UK are one

Fastned is already in the app via the Dutch NDW register (operator "Fastned").
Fastned UK is the **same company**. The first-word CPO normaliser keys the
operator string "Fastned UK" to `fastned`, so both fleets merge into **one**
"Fastned" entry in the CPO filter, the C5 zoom ladder, the Top-20 list and
the detail card — no alias needed unless the live feed turns out to carry a
different operator string (then one line in `CPO_ALIASES`, verified with the
token). Charger ids are country-scoped (`gb:fastned:<loc.id>` vs NL's
`nl:ndw:…`), so the two halves can't collide.

## Wiring (done in this branch)

- [x] `app/providers/gb-fastned.js` — Bearer-token provider, limit/offset
  pagination, 401/403 → actionable error, `file://` override for tests
- [x] `merge.js` — registered as a third provider for GB (owner stays
  `gb-eco-movement`; `providersForCountry("GB")` now returns all three)
- [x] `source-meta.js` — row "United Kingdom (Fastned)", daily tier
- [x] `public/sources.html` (generated) + Go fixture — the third UK row
- [x] `docker-compose.yml` `sync-gb` passes `FASTNED_UK_TOKEN`; Helm
  `values.yaml` notes it belongs in the Secret
- [x] `test/gb-mapping.test.mjs` — two new tests (mapping + token read)
- [x] `API_KEYS.md` / `DATA_SOURCES.md` / README updated

## Verified without the token (the safe path)

- `npm test` 12/12, `go test` pass (fixture carries the token-unset shape:
  fetched 0 + error message)
- `/api/status` shows all three UK rows; the Fastned row reports the
  "no token configured" error; GB stays 215 (88 IONITY + 127 MFG)
- A failed/no-token Fastned run never blanks the other UK sources
  (merge re-serves the last good data; verified by exercising `mergeAll`
  with a fresh `gb-fastned` against a warm cache)

## When the token arrives (remaining steps)

1. Put it in `.env`: `FASTNED_UK_TOKEN=…` (never commit)
2. Run one pull: `node app/providers/gb-fastned.js`-style via the sync
   worker; check the operator string in the feed — if it isn't "Fastned
   UK", add the alias in `CPO_ALIASES` (merge.js) and re-verify
3. Confirm: charger count ≥300 kW, CPO filter shows **one** "Fastned"
   (NL + UK counts combined), C5 disc counts match at zoom 7
4. Update this issue with the numbers, close, bump PR #59

## Display

- Data-sources page: third UK row "United Kingdom (Fastned)" (already
  rendered; shows the not-yet-fetched state until the token is set)
- CPO filter: no new entry — the existing "Fastned" grows (NL + UK)
