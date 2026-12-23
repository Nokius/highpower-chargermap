# Issue 098 — Belgium: switch to the official Eco-Movement NAP (transportdata.be)

**Status:** DATA SWITCH DONE (2026-12-23) · **BE CPO logos** tracked as follow-up
**Source:** user request — "compare the data with the endpoint documented at
developers.eco-movement.com/v5/docs/belgium-datex-ii; I can add the token."

## Problem

Belgium ran on the **keyless road.io OCPI snapshot**
(`roaming.road.io/files/…/locations.json`), which is the *public* slice of
transportdata.be. It carries mostly AC workplace chargers — only **33 DC ≥300 kW**
sites (31 E-Flux, max 500 kW) — and the DC rapid-charge CPOs (Allego, Fastned,
Sparki, …) live in the authed DATEX feed instead. So Belgium was badly under-
counted.

The Eco-Movement **Belgian NAP** (`nap-be.eco-movement.com`, DATEX II v3, AFIR
Energy Infrastructure profile) is the complete AFIR Article 20 register for
transportdata.be — static sites + each EVSE's live status + ad-hoc price,
1,000-site pages, CC BY 4.0. It is the same API family as the Danish NAP
(`dk-danish-nap.js`) and a strict superset of the road.io snapshot.

## Fix (done)

- New provider `app/providers/be-eco-nap.js` — models the Danish NAP: Bearer
  token (`BE_ECO_MOVEMENT_TOKEN`, fallback `BE_NAP_TOKEN`), paginates via the
  `Link: rel="next"` header with an `?offset=` fallback, maps the AEGI leaf
  fields (`availableChargingPower[]` W, `currentType` dc,
  `connector[].connectorType.value`, `status.value`), one charger per site.
  The **no-token path throws** (→ the sync layer re-serves last-good data and
  surfaces the error) rather than returning a successful empty list, so Belgium
  can never blank to zero while the token is a placeholder.
- `merge.js`: `OWNERSHIP.BE` + `PROVIDERS` now point at `be-eco-nap`; the old
  `be-roadio.js` is deleted. The merge also **prunes `sourceInfo` entries for
  providers no longer in the registry** (be-roadio → be-eco-nap), so a source
  rename leaves no ghost row on the data-sources page.
- Docs updated in the same pass: `source-meta.js` (publisher/source/url/format/
  desc), the generated `/sources` table, `DATA_SOURCES.md` (architecture tree +
  country row), `README.md` (provider list + live-countries prose),
  `API_KEYS.md` (new BE row), `docs/data-source-cadence.md`, and the `server.js`
  / `merge.js` header comments.
- **Token added to `.env`** (git-ignored) and verified: 18 pages / 17,248 sites
  → 1,607 pre-filter chargers → **709 DC ≥300 kW** after the data-rule,
  708 with live status, max 1.5 MW. BE went **33 → 709**; dataset 12,329 →
  13,005. Only `be-eco-nap` re-fetched; every other source reused.

## Follow-up (open) — BE CPO logos

The NAP surfaces Belgian operators that the manifest has no logo for. The ones
a user will actually notice (by ≥300 kW marker count):

| CPO key | raw operator name | markers |
|---|---|---|
| sparki | Sparki | 102 |
| mobilityplus | MobilityPlus (HyperFast) | 68 |
| gabriels | Gabriels EV | 25 |
| dats | DATS 24 | 23 |
| novoeco | NovoEco (BayWa) | 7 |
| g&v | G&V (Esso Marke, trucks) | 6 |
| + blink, easy, castle, pmo, plugincompany, deconinck, powerdot | (≤6 each) | 43 |

Each needs a 32×32 PNG in `public/logos/` + a manifest entry (hand-mirrored in
`tools/research/cpo-rest.json` per issue-022, not re-generated). Tracked here;
to be done when logo research is batched.

## Deployment

`BE` is already in the Helm `liveCountries`/`countries` lists and the Go API
builds its list from Redis — the provider rename is transparent. At deploy time
`BE_ECO_MOVEMENT_TOKEN` must be added to the k8s Secret / `docker -e` alongside
the DK/NO/AT/GB credentials.
