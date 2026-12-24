# Issue 066 — Integrate the UK (GB) from the Eco-Movement PCPR API

> **GitHub:** #125 — mirrors this file (imported 2026-12-24).

**Area:** Data source — United Kingdom
**Status:** DONE — token received & live-verified (IONITY fleet in, 88
markers ≥300 kW). Key discovery: **each token is scoped to one CPO**, so the
provider is multi-token (`GB_ECO_MOVEMENT_TOKENS` list, one per operator) and
UK coverage grows per token. Full-UK coverage = more CPO tokens (or a
full-register token), no code change needed.
**Requested by:** user (explicit, 2026-12-23)
**Docs:** https://developers.eco-movement.com/v2.2/docs/eco-movement-pcpr-api-user-guide

## Context

GB is the one major country we lack (the old NCR / chargepoints.dft.gov.uk was
decommissioned Nov 2024). The UK national access point is operated by
Eco-Movement as the **Public Charge Point Register (PCPR)** with a documented
OCPI-based REST API — exactly the link the user gave.

## What I found (API recon, 2026-12-23)

**Two Eco-Movement APIs exist; we want the PCPR (the UK-specific one):**

| | PCPR (target) | Data API |
|---|---|---|
| Base URL | `https://open-chargepoints.com/api/ocpi/cpo/2.2.1/` | `https://api.eco-movement.com/api/ocpi/cpo/2.2/` |
| Scope | "public charge point data **for the United Kingdom**" | multi-country (examples show DE/NL) |
| Endpoints | `locations`, `statuses`, `tariffs` | same + `prices`, `credentials` |

So the provider targets the **PCPR** base URL (the one the user linked).

**Endpoints / parameters** (OCPI 2.2, JSON):
- `GET /locations` — bulk list; `?limit=` (≤1000) & `?offset=` for pagination,
  plus `date_from`/`date_to` for incremental pulls. The docs recommend pulling
  the whole dataset **once a day** → **daily tier** (no realtime needed; we
  don't run a PATCH receiver).
- `GET /locations/{id}` — single location.
- `GET /statuses` — real-time EVSE status.
- Envelope: `{ timestamp, status_code, status_message, data:[ … ] }`.

**Location object fields** (from the OpenAPI schema — maps 1:1 onto our model):
- `id` (unique location id → our charger id base), `name`, `address`, `city`,
  `state`, `postal_code`, `country` (ISO3, e.g. `GBR` → we map to `GB`),
  `coordinates { latitude, longitude }` (strings), `last_updated`,
  `operator { party_id, name }`, `suboperator { name }`, `parking_type`,
  `evses[] { uid, evse_id, status, connectors[] }`.
- `connector { id, standard, format, power_type, max_voltage,
  max_amperage, max_electric_power }` — power in **watts** (÷1000 → kW),
  same convention as the NL NDW feed. `standard` uses OCPI names
  (`IEC_62196_T2`, `IEC_62196_T2_COMBO`, …) — we already have that mapping.

So the schema is essentially the NL provider's shape; the mapping is low-risk.

## The one blocker (needs a human)

**The API is token-gated.** Every request needs an
`Authorization: Token <…>` header. The token printed in the docs
(`GeWrINXZg…`) is a **placeholder** — it is *rejected* with
`"Invalid authorization token"` on both endpoints. A real token is issued
only via a **handshake with Eco-Movement**: *"If you want to perform a
handshake, contact your Eco-Movement representative."* (see the
`/credentials` reference + handshake recipe). It is **not self-service**.

So the missing piece is a token that **only you can obtain** — by contacting
Eco-Movement (support@eco-movement.com / your representative). There is no
keyless route (verified: no-auth → 403; doc token → 401 on both hosts).

Per our repo rule (issue-065), once obtained the token lives in `.env`
(or a k8s Secret) — **never** in the repo.

**Update after the token arrived (2026-12-23):** the API is not just
token-gated, it is **CPO-scoped** — the token serves *the operator it was
issued to*. Verified live: the IONITY token's `x-total-count` is 94 and every
location is IONITY (`IONITY GmbH`). So one token ≠ the whole national
register; the UK grows per token. The provider was refactored accordingly
(see Plan).

## Plan

Done (wired & tested, 2026-12-23):
- [x] `app/providers/gb-eco-movement.js` — PCPR base URL, `Authorization:
      Token` auth, `limit`/`offset` pagination, OCPI → charger mapping
      (mirrors `ndw-ocpi.js`), `country: "GB"`, daily tier. **Multi-token:**
      reads `GB_ECO_MOVEMENT_TOKENS` (a JSON list of `{label, token}`, one per
      CPO fleet) or a single `GB_ECO_MOVEMENT_TOKEN`; pulls each fleet,
      logs-and-skips a bad token without failing the rest, and throws the
      clear "no token / all tokens failed" message only when it truly has
      nothing. No token at all → the error surfaces on the /sources page.
- [x] `test/gb-mapping.test.mjs` — pins the location → charger mapping
      (schema, fleet-scoped id, voltage×amperage fallback, GBR guard,
      DC≥300 rule) **and** the token-list parsing (labels, slugs, dedup of the
      bare token, blank-tolerance) so the multi-token config is caught in CI.
- [x] `app/merge.js` — `PROVIDERS`/`OWNERSHIP` + a generous `GB` plausibility
      box (isles + N. Ireland) so a corrupt point can't blow the fitBounds.
- [x] `app/source-meta.js` entry (publisher, PCPR URL, OCPI format, daily tier).
- [x] Client — `COUNTRY_NAMES.GB` = "United Kingdom"; tagline + meta counts
      updated (15 EU + UK + Türkiye).
- [x] Helm `sync.countries: GB` + a compose `sync-gb` service; the token is
      passed via env (`.env` / a k8s Secret), never a file in the repo.
- [x] Docs — README, DATA_SOURCES.md (country table + decision log),
      API_KEYS.md (token table + how to supply it, per-CPO semantics), research
      file, and the /sources data page (GB row + an honest "the UK row is
      partial by design" note + a UK-coverage technical bullet).
- [x] Verified end-to-end: `npm test` 10/10; full server boots with GB
      registered (17 providers), the other 15 countries unaffected,
      /api/status lists the GB source row.

Done after the token arrived (live-verified, 2026-12-23):
- [x] Token supplied by the user → registered in the git-ignored `.env` as
      `GB_ECO_MOVEMENT_TOKENS=[{"label":"IONITY","token":…}]`.
- [x] Live pull: 94 locations, all IONITY → 88 pass DC≥300 + plausibility →
      **88 IONITY markers** on the map (400 kW sites in London, Bristol,
      Bournemouth, …). Fleet-scoped ids (`gb:eco:ionity:<id>`) confirm unique.
- [x] Data page adjusted: the /sources table now names IONITY and the
      per-operator token model, so the UK row doesn't overclaim full coverage.

Remaining (optional, no code change):
- [ ] **You:** more CPO tokens (Shell Recharge, Fastned, …) — add each as
      `[{"label":"…","token":…}]` in `.env` / the k8s Secret; the map picks
      them up on the next sync. Or a single full-register token if
      Eco-Movement can issue one.
- [ ] I: bump the version, add the CHANGELOG entry, fold the live numbers
      into DATA_SOURCES.md (in progress).

## Decisions

- auth: **per-CPO tokens** (`Authorization: Token …`), one labeled token per
  operator in `GB_ECO_MOVEMENT_TOKENS` (a bare `GB_ECO_MOVEMENT_TOKEN` still
  works for a single fleet). Verified: each token is scoped to its CPO, so
  there is no single-token full-UK path — coverage grows per token.
- tier: **daily** (docs recommend one full pull/day; no realtime receiver).
- id scheme: `gb:eco:<cpo-slug>:<location.id>` — fleet-scoped, so two CPOs
  sharing a location id can't overwrite each other (the merge-layer
  `ensureUniqueIds` remains as the provider-agnostic backstop).
- partial-token policy: one bad token is logged and skipped; the provider
  throws only when **no** token yields a location (so /sources shows a real
  error instead of a misleading "0 markers").
- base URL: **PCPR** `open-chargepoints.com` (the UK register the user linked).
