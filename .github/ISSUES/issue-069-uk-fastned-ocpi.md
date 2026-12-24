# Issue 069 — UK (GB): Fastned's own OCPI 2.2 API

> **GitHub:** #128 — mirrors this file (imported 2026-12-24).

**Status:** FIXED — live with 40 UK chargers ≥300 kW (2026-12-23)
**Priority:** medium (new UK coverage)

## What Fastned provides

Fastned runs its own OCPI 2.2 outbound API for the UK. Auth is a
**custom header** — Fastned issued the header name `x-api-key` and a
40-char value; the request must carry exactly that header (AWS API
Gateway custom authorizer, *not* a Bearer token):

- `GET https://uk-public.api.fastned.nl/uk-public/ocpi/cpo/2.2.1/locations` (paginated)
- `GET https://uk-public.api.fastned.nl/uk-public/ocpi/cpo/2.2.1/tariffs`

The header pair is held by the maintainer, lives in the git-ignored `.env`
(`GB_FASTNED_HEADER_KEY` / `GB_FASTNED_HEADER_VALUE`) and the deployment's
Secret — never the repo (AGENTS.md).

## One operator, two feeds — Fastned NL + Fastned UK are one ✓

Confirmed against the live feed: the operator string is exactly
**"Fastned"** (not "Fastned UK"), so the first-word normaliser keys it to
the same `fastned` CPO as the Dutch NDW fleet — no alias was needed.
The CPO filter shows one "Fastned" entry (Top 20) covering NL, DE, FR,
CH and now GB.

## Verified live (2026-12-23, credentials in .env)

- `load()` against the live API: **49 locations, all GBR, 40 pass the
  DC ≥300 kW rule** (400 kW, CCS2 + CHAdeMO), `x-api-key` auth accepted,
  ~0.5 s
- Sample: "Greenock (Holiday Inn)", 55.94 N / −4.74 W (Scotland — the
  feed is all-UK, not England-only)
- After the server restart: `/api/chargers` total 10,949; GB = 255
  (88 IONITY + 127 MFG + **40 Fastned**)
- `/api/status` row `gb-fastned`: 49 fetched / 40 kept, no error
- The "Fastned" CPO in the app spans NL 160 + DE 63 + FR 67 + CH 20 +
  GB 40 chargers — one operator, five feeds' worth of countries

## Wiring (as shipped)

- `app/providers/gb-fastned.js` — sends the custom auth header
  (`GB_FASTNED_HEADER_KEY`/`GB_FASTNED_HEADER_VALUE`), limit/offset
  pagination, 401/403 → actionable error, `file://` override for tests
- `merge.js` — third provider for GB (owner stays `gb-eco-movement`)
- `source-meta.js` + generated `public/sources.html` — the third UK row
  "United Kingdom (Fastned)"
- compose `sync-gb` passes both vars; Helm `values.yaml` notes they
  belong in the Secret; API_KEYS.md / DATA_SOURCES.md / README updated
- Go status fixture carries a `gb-fastned` row (contract-tested)
- `test/gb-mapping.test.mjs` — mapping + header-pair read tests

## Failure behaviour (verified)

- No credentials → the provider throws the actionable
  "no credentials configured" message; the other UK sources run
  normally and the country's last good data is re-served
- A rejected header pair (401/403) → surfaces on the data-sources page
- `npm test` 12/12 and `go test` pass in both states
