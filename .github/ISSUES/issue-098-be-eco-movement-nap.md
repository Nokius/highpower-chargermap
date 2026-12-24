# Issue 098 — Belgium: switch to the official Eco-Movement NAP (transportdata.be)

> **GitHub:** #160 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) — data switch + all resolvable BE CPO logos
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

## Follow-up (DONE) — BE CPO logos

The NAP surfaces Belgian operators that the manifest had no logo for. All are
now resolved — each favicon taken from the operator's own site, rasterised
32×32, added to the manifest (and mirrored in `tools/research/cpo-rest.json`):

| CPO key | Display name | Site | Mark |
|---|---|---|---|
| sparki | Sparki | sparki.be | red 4-point star |
| mobilityplus | MobilityPlus | mobilityplus.be | blue dot cluster |
| g&v | G&V | g-v.be | green G&V wordmark (dual key `g&v`/`g-v`) |
| easy | EasyCharger | easycharger.be | green/yellow roundel |
| gabriels | Gabriëls | gabriels.be | green fuel-pump |
| dats | DATS 24 | dats24.be | green/blue DATS 24 tile |
| novoeco | NovoEco | novoeco.be | BayWa r.e. squares (novoeco.be resolves there) |
| blink | Blink Charging | blinkcharging.com | "blink" wordmark |
| plugincompany | Plugin | plugin.be | green plug (plugincompany.be is parked) |
| deconinck | Deconinck | deconinck.be | dark wordmark |
| powerdot | Powerdot | powerdot.eu | "pd" mark (asset pre-existed; key added) |

Letter badges remain for **Castle Energy** and **PMO** — both are one-off /
no-resolvable sites (castleenergy.be is down; PMO is a single unnamed station),
so a letter badge is the honest fallback.

**Powerdot is one company across four registers.** The Belgian NAP spells the
operator "Powerdot" (no space) → key `powerdot`; the PT Mobi.e, FR IRVE and PL
EIPA registers spell it **"Power Dot"** (a space) → first word `power`. The
first-word normalizer split the same company into two filter rows. Fixed with
an alias `power → powerdot` in `CPO_ALIASES` (same mechanism as
bilkraft→eviny, q8h→q8), so one Powerdot row now covers all 20 stations
(12 PT, 6 FR, 1 PL, 1 BE) with the single `powerdot` logo. Distinct operators
with a `power` prefix (powercharge, powergo, powerpal, powerup) are untouched —
they have different first words. The manifest keeps the `power` entry so a stale
pre-alias cache still resolves to the logo.

Note: the existing `easycharge` manifest entry (orange mark, no domain) is a
different company — the BE `easy` key got its own `logos/easy-energy-elec.png`.

## Deployment

`BE` is already in the Helm `liveCountries`/`countries` lists and the Go API
builds its list from Redis — the provider rename is transparent. At deploy time
`BE_ECO_MOVEMENT_TOKEN` must be added to the k8s Secret / `docker -e` alongside
the DK/NO/AT/GB credentials.
