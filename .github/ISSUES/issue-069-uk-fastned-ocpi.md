# Issue 069 — UK (GB): Fastned's own OCPI 2.2 API

**Status:** OPEN — provider wired and ready; **awaiting the auth header pair from the user**
**Priority:** medium (new UK coverage; degrades to zero markers without credentials)

## What Fastned provides

Fastned runs its own OCPI 2.2 outbound API for the UK. Auth is a
**custom header**: Fastned issues a **header name** and its **value**, and
the request must carry exactly `<key>: <value>` (AWS API Gateway custom
authorizer — *not* a Bearer token):

- `GET https://uk-public.api.fastned.nl/uk-public/ocpi/cpo/2.2.1/locations` (paginated)
- `GET https://uk-public.api.fastned.nl/uk-public/ocpi/cpo/2.2.1/tariffs`

Verified tokenless 2026-12-23: both answer `403 MissingAuthenticationTokenException`
(AWS API Gateway) — the endpoints exist and expect an auth header.

The header **key** and **value** are held by the user and supplied on
request. They must **never** be written to the repo or any tracked file
(AGENTS.md): they go into `.env` as `GB_FASTNED_HEADER_KEY` /
`GB_FASTNED_HEADER_VALUE` (or the deployment's env/Secret).

## One operator, two feeds — Fastned NL + Fastned UK are one

Fastned is already in the app via the Dutch NDW register (operator "Fastned").
Fastned UK is the **same company**. The first-word CPO normaliser keys the
operator string "Fastned UK" to `fastned`, so both fleets merge into **one**
"Fastned" entry in the CPO filter, the C5 zoom ladder, the Top-20 list and
the detail card — no alias needed unless the live feed turns out to carry a
different operator string (then one line in `CPO_ALIASES`, verified once the
credentials work). Charger ids are country-scoped (`gb:fastned:<loc.id>` vs
NL's `nl:ndw:…`), so the two halves can't collide.

## Wiring (done in this branch)

- [x] `app/providers/gb-fastned.js` — sends the custom auth header
  (`GB_FASTNED_HEADER_KEY`/`GB_FASTNED_HEADER_VALUE`), limit/offset
  pagination, 401/403 → actionable error, `file://` override for tests
- [x] `merge.js` — registered as a third provider for GB (owner stays
  `gb-eco-movement`; `providersForCountry("GB")` returns all three)
- [x] `source-meta.js` — row "United Kingdom (Fastned)", daily tier
- [x] `public/sources.html` (generated) + Go fixture — the third UK row
- [x] `docker-compose.yml` `sync-gb` passes both `GB_FASTNED_HEADER_*`
  vars; Helm `values.yaml` notes they belong in the Secret
- [x] `test/gb-mapping.test.mjs` — two new tests (mapping + header-pair read)
- [x] `API_KEYS.md` / `DATA_SOURCES.md` / README updated

## Verified without credentials (the safe path)

- `npm test` 12/12, `go test` pass (fixture carries the no-credentials shape:
  fetched 0 + error message)
- `/api/status` shows all three UK rows; the Fastned row reports the
  "no credentials configured" error; GB stays 215 (88 IONITY + 127 MFG)
- A missing-credentials Fastned run never blanks the other UK sources
  (merge re-serves the last good data; verified by exercising `mergeAll`
  with a fresh `gb-fastned` against a warm cache)

## When the header pair arrives (remaining steps)

1. Put both in `.env`: `GB_FASTNED_HEADER_KEY=…`, `GB_FASTNED_HEADER_VALUE=…`
   (never commit)
2. Run one pull; check the operator string in the feed — if it isn't
   "Fastned UK", add the alias in `CPO_ALIASES` (merge.js) and re-verify
3. Confirm: charger count ≥300 kW, CPO filter shows **one** "Fastned"
   (NL + UK counts combined), C5 disc counts match at zoom 7
4. Update this issue with the numbers, close, bump PR #59

## Display

- Data-sources page: third UK row "United Kingdom (Fastned)" (already
  rendered; shows the not-yet-fetched state until the pair is set)
- CPO filter: no new entry — the existing "Fastned" grows (NL + UK)
