# issue-073 — Osprey Charging (UK) — its own OCPI 2.2.1 API, username/password

> **GitHub:** #132 — mirrors this file (imported 2026-12-24).

- **Date:** 2026-12-23
- **Status:** DONE — live. The issued username/password works as HTTP Basic on the base URL, which serves the whole bulk export; **412 locations → 55 chargers ≥300 kW**
- **Type:** data (UK, fifth source)
- **Part of:** 0.7.3 (PR #59)

## Report

Osprey Charging (ospreycharging.co.uk) serves its own open-data OCPI 2.2.1
API:

```
https://apigw.ospreycharging.co.uk/portal/backend/opendata/ocpi221
```

JSON, OCPI 2.2.1 (`locations`, `statuses`, `tariffs`, `credentials`…).
Access is a **username + password** (both secret, never the repo).

## API recon (2026-12-23, tokenless)

- No auth / dummy auth → **HTTP 401**, `{"message":"Unauthorized"}`,
  `WWW-Authenticate: Bearer`
- The gateway **validates signed JWTs**: a well-formed 3-segment token gets
  `error_description="signing method HS256 is invalid"`; anything else gets
  `"token contains an invalid number of segments"`.
- A plain **Basic** header (`user:pass` base64) is treated as the *token*
  and fails the same way — so the data endpoints do **not** consume the
  credential pair directly; they want the **Bearer token** the pair is
  exchanged for (via Osprey's login/portal).
- Candidate login paths (`/login`, `/token`, `/oauth/token`, …) all answer
  the same generic 401 — the gateway does not reveal its shape, so the
  login URL is **config**, not guesswork.

## Wiring (done in this commit)

- **`app/providers/gb-osprey.js`** — new fifth GB provider:
  - `GB_OSPREY_TOKEN` — the Bearer token (preferred; paste it directly)
  - `GB_OSPREY_USERNAME` / `GB_OSPREY_PASSWORD` — the issued pair; used
    with `GB_OSPREY_TOKEN_URL` (their token endpoint) to exchange for the
    token, or tried as HTTP Basic once (clear 401 message otherwise)
  - paginated `GET /locations`, OCPI 2.2.1, shared mapper (`ocpi-map.js`),
    ids `gb:osprey:<loc.id>`, daily tier
  - **dormant until configured** — no credentials → clean "not configured"
    error, the other UK sources run, last good data is re-served
- **`.env`** — placeholders, exactly where the secrets go:
  `GB_OSPREY_USERNAME=__FILL_IN_OSPREY_USERNAME__`,
  `GB_OSPREY_PASSWORD=__FILL_IN_OSPREY_PASSWORD__`,
  `GB_OSPREY_TOKEN=` (empty), `GB_OSPREY_TOKEN_URL=` (empty)
- **merge.js / source-meta.js** — registered as the fifth GB provider;
  sources-page row **"United Kingdom (Osprey)"**
  (publisher: "Osprey Charging, via their open-data API")
- **CPO branding** — display "Osprey Charging", logo = the site's
  favicon (32×32), `ospreycharging.co.uk` link; manifest + research JSON
  carry the `osprey` key (first word of "Osprey Charging")
- **Go status fixture + contract tests** — the new row; npm test 16/16,
  go test pass
- **Docs** — DATA_SOURCES (🔑 pending row + decision log), API_KEYS
  (the auth story + how to supply it), README (five UK feeds)

## Adding the credentials (maintainer, ~1 minute)

1. In `.env` replace the two `__FILL_IN_OSPREY_*__` placeholders with the
   issued username and password.
2. Restart the server. First pull:
   - if their login hands you a token: put it in `GB_OSPREY_TOKEN`
     (and/or `GB_OSPREY_TOKEN_URL` = their token endpoint so the provider
     exchanges the pair automatically); restart again.
   - the log shows `gb-osprey: {"fetched":…,"kept":…}`; the "Osprey
     Charging" row appears in the CPO list with the orange logo.
   - if the pair alone is actually accepted on /locations (Basic), it
     works without any token variable at all — the provider tries that
     first and only asks for the token after a 401.
3. Verify the numbers on /sources and the map; close this issue with the
   live counts.

## Expectations

- Operator string first-words to `osprey` (the site's own brand). If the
  feed carries a different brand string, only the manifest `display`
  changes.
- The data-sources row already exists ("United Kingdom (Osprey)") and turns
  from "pending credentials" to live counts on the first successful pull.

## Resolution (2026-12-23)

The issued username/password is exactly what the CPO's curl uses, and it
works — but the gateway is **two-tiered**, which the tokenless recon could
not have shown:

- `GET …/ocpi221` (the base URL) with `Authorization: Basic base64(user:pass)`
  → **200**, whole dataset as a bulk dump `{ tariffs: […], locations: [412] }`
- `GET …/ocpi221/locations` (and `/versions`, `/credentials`) with the same
  Basic pair → 401 `WWW-Authenticate: Bearer` — the sub-paths validate
  signed JWTs and reject Basic.

So the provider's Basic path reads the bulk export from the **base URL**
(one request, no pagination), and the Bearer/`/locations` path is kept as
the alternative for a token. With the real credentials:

- **412 locations, all GBR, all operator "Osprey Charging" → 55 pass DC ≥300 kW**
  (300 kW CCS2). The rest (357 sites) is ≤250 kW (7–250 kW mix) and stays
  out of the map per the data rule.
- CPO key `osprey` (first word of "Osprey Charging"); the branded row with
  the orange logo renders in the CPO list.
- GB total: 283 → **338** (96 Eco-Movement [IONITY 88 + evyve 8] + 127 MFG
  + 40 Fastned + 20 Be.EV + 55 Osprey); dataset 11,033.
- Credentials live only in the environment (`GB_OSPREY_USERNAME` /
  `GB_OSPREY_PASSWORD` in `.env` / k8s Secret) — never the repo.
