# Issue 066 — Integrate the UK (GB) from the Eco-Movement PCPR API

**Area:** Data source — United Kingdom
**Status:** WIRED & TESTED — only a token from Eco-Movement is outstanding (see
"The one blocker"). The provider and all plumbing are complete and green;
GB contributes 0 markers until the token is supplied, then it lights up.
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
(`/ a k8s Secret) as e.g. `GB_ECO_MOVEMENT_TOKEN` — **never** in the repo.

## Plan

Done (wired & tested, 2026-12-23):
- [x] `app/providers/gb-eco-movement.js` — PCPR base URL, `Authorization:
      Token` from `GB_ECO_MOVEMENT_TOKEN`, `limit`/`offset` pagination, OCPI →
      charger mapping (mirrors `ndw-ocpi.js`), `country: "GB"`, daily tier.
      No token → the provider throws a clear "token required" message, which
      surfaces on the /sources page; GB is simply 0 until the token is added.
- [x] `app/merge.js` — `PROVIDERS`/`OWNERSHIP` + a generous `GB` plausibility
      box (isles + N. Ireland) so a corrupt point can't blow the fitBounds.
- [x] `app/source-meta.js` entry (publisher, PCPR URL, OCPI format, daily tier).
- [x] Client — `COUNTRY_NAMES.GB` = "United Kingdom"; tagline + meta counts
      updated (15 EU + UK + Türkiye).
- [x] Helm `sync.countries: GB` + a compose `sync-gb` service; the token is
      passed via env (`.env` / a k8s Secret), never a file in the repo.
- [x] Docs — README, DATA_SOURCES.md (country table + decision log),
      API_KEYS.md (token table + how to supply it), research file.
- [x] `test/gb-mapping.test.mjs` — pins the location → charger mapping
      (schema, voltage×amperage fallback, GBR guard, DC≥300 rule) so a future
      PCPR shape change is caught in CI without a token.
- [x] Verified end-to-end: `npm test` 9/9; full server boots with GB
      registered (17 providers, 10,692 chargers), GB = 0 until a token is set,
      the other 15 countries unaffected, /api/status lists the GB source row.

Remaining (**only you can do this**, then a final live check):
- [ ] **You:** get a real token from Eco-Movement (`support@eco-movement.com`
      / your representative — the docs' token is a placeholder) and drop it in
      the local `.env` as `GB_ECO_MOVEMENT_TOKEN=…` (git-ignored).
- [ ] I: verify live — boot with the token and confirm GB chargers render on
      the map, the CPO/operator names read right, the DC≥300 kW filter and
      unique-ids backstop hold, and /sources shows GB with a real fetched count.
- [ ] I: bump the version, add the CHANGELOG entry, fold the live numbers into
      this issue + DATA_SOURCES.md.

## Decisions

- auth: **token** (`Authorization: Token …`), from Eco-Movement handshake —
  supplied via `GB_ECO_MOVEMENT_TOKEN` env, not the repo.
- tier: **daily** (docs recommend one full pull/day; no realtime receiver).
- id scheme: `gb:eco:<location.id>` (location id is unique per the FAQ).
- base URL: **PCPR** `open-chargepoints.com` (the UK register the user linked).
