# issue-071 — evyve via the Eco-Movement PCPR (same provider as IONITY UK)

> **GitHub:** #130 — mirrors this file (imported 2026-12-24).

- **Date:** 2026-12-23
- **Status:** DONE — live-verified. The re-issued token works: **8 evyve chargers ≥300 kW** (300 kW CCS2) join IONITY on the same Eco-Movement row; GB is 283
- **Type:** data (UK, Eco-Movement PCPR fleet)
- **Part of:** 0.7.3 (PR #59)

## Report

evyve in the UK uses the same provider as IONITY: the Eco-Movement Public
Charge Point Register (open-chargepoints.com, OCPI 2.2), via a CPO-scoped
`Token` header. The existing `gb-eco-movement.js` provider already accepts a
**list** of such tokens — adding evyve is a data change, not code.

## Wiring (done in this commit)

- **`.env`** (git-ignored): second entry in `GB_ECO_MOVEMENT_TOKENS`,
  `{"label":"evyve","token":"__FILL_IN_EVYVE_PCPR_TOKEN__"}` — a visible
  placeholder in the exact place the real token goes.
- **`public/logos/evyve.png`** — their apple-touch-icon (180×180) downscaled
  to the 32×32 logo standard.
- **`public/js/cpo-logos.js`** — `"evyve": { display: "evyve", file:
  "logos/evyve.png", domain: "evyve.co.uk" }` (the CPO detail card links to
  evyve.co.uk).
- **`tools/research/cpo-rest.json`** — same entry in the research
  source-of-truth so a generator rebuild keeps it.

No provider, merge, source-meta, Go, or test changes are required — the
provider pulls every entry of the token list and scopes charger ids by the
label (`gb:eco:evyve:<loc.id>`), so the fleet can never collide with IONITY.

## Verified before the token arrives

- Placeholder token against the real endpoint → **HTTP 401 "Invalid
  authorization token"**. The provider logs `token for evyve failed: … —
  skipping this fleet`, and IONITY (88 chargers ≥300 kW) keeps serving.
  Nothing breaks while the placeholder sits in `.env`.
- IONITY token control call → 200, 94 locations (still IONITY-scoped).

## Token round 1 → rejected (2026-12-23, superseded)

A token was provided by the user and placed in `.env` under the `evyve`
entry (67 chars). It is rejected by the API:

- `Authorization: Token …` → HTTP 401, `status_code 2002 "Invalid
  authorization token"`
- `Authorization: Bearer …` and the bare token → also 401
- Control: the IONITY token, same request shape → 200, 94 locations — so
  the endpoint and the provider's auth format are correct; the value
  itself is not accepted.

The provider needs **no adjustment** — the token is either truncated/
mistyped, a different kind of credential (Eco-Movement account token vs
the per-CPO PCPR token, or a token for another Eco-Movement API), or
revoked. **Action:** have the token re-issued/confirmed as the PCPR
locations token for the evyve fleet (same shape as the IONITY one);
then swap the value in `GB_ECO_MOVEMENT_TOKENS` (`.env`) and restart —
no code change.

## Adding the token (maintainer, ~1 minute)

1. Paste the evyve PCPR token into `.env`, replacing
   `__FILL_IN_EVYVE_PCPR_TOKEN__`:
   `GB_ECO_MOVEMENT_TOKENS='[{"label":"IONITY","token":"…"},{"label":"evyve","token":"<real token>"}]'`
2. Restart the server (`node app/server.js`). The next pull fetches both
   fleets; the log line shows `gb-eco-movement: {"fetched":…,"kept":…}`.
3. Check the CPO list: an **evyve** entry with its green logo must appear.
   If instead IONITY simply gains chargers and no evyve row shows, the token
   is scoped to IONITY (tokens are per-CPO, issue-066) — ask Eco-Movement
   for the evyve-scoped token.

## Expectations

- Operator string in the feed is expected to first-word to `evyve`
  (site: "evyve UK"). If the register spells it differently (e.g. "EVYVE"
  is fine; a different brand string is not), only the manifest `display`
  for that key changes — the logo row follows the data key.
- evyve's ≥300 kW share is unknown until the first pull; like IONITY the
  feed is DC-heavy, so expect dozens of chargers in the map.
- The data-sources row stays "United Kingdom (Eco-Movement)" — more fleets
  arriving via the same provider just grow that row.

## Resolution (2026-12-23)

A re-issued token was placed in `.env` (under the existing `evyve` entry)
and the `gb-eco-movement` source re-pulled:

- **323 locations** fetched via the token list (94 IONITY + 229 evyve)
- IONITY unchanged: 88 chargers ≥300 kW
- **evyve: 229 locations → 8 pass the DC ≥300 kW rule** (all 300 kW CCS2,
  e.g. Snipe, Sutton-in-Ashfield). The rest of the evyve fleet is AC
  (22 kW Type 2 etc.) and correctly stays out of the map.
- CPO key `evyve` (first word of the feed's operator string) — the branded
  row + favicon wired earlier render exactly as prepared; the data-sources
  row stays "United Kingdom (Eco-Movement)" (the fleet grows that row).
- GB total: 275 → **283** (88 IONITY + 8 evyve + 127 MFG + 40 Fastned + 20 Be.EV);
  dataset 10,978.
