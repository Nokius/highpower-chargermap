# Issue 107 — UK CPO outreach & integration tracker

> **GitHub:** #169 — mirrors this file (imported 2026-12-24).

**Status:** open — living tracker (all 20 CPOs are integration targets; none excluded)
**Priority:** medium (coverage growth)
**Universe:** the 20 CPOs from Zapmap's *Best EV charging networks 2026/7*
survey (Oct 2026, 5,346 BEV drivers — see `tools/research/` once archived),
plus Milence (London-based, added 2026-12-24 on request — not in the Zapmap 20).
This tracks, per CPO, whether we contacted them, what they replied, whether we
integrated them, and which we are deliberately not integrating (and why).

Reference source list: `tools/research/zapmap-cpos-2026-7.md`
  (Large table: >800 rapid/ultra-rapid chargers. Medium table: 250–800.)

## Legend

- **Contacted?** — did we ask that CPO (directly, or via a data aggregator like
  the Eco-Movement PCPR) for their data? `yes` / `no`.
- **Reply** — what they answered / what we received: `access granted` /
  `pending` / `—` (not contacted).
- **Integrated (UK)?** — do we publish that CPO's **UK** chargers from a UK
  source? `yes (N)` / `no`. Note: several brands appear in our data *from other
  countries* (see Notes) but that is **not** UK coverage.

## Tracker

| CPO (Zapmap name) | Our key | Contacted? | Reply | Integrated (UK)? | Notes |
|---|---|---|---|---|---|
| EV Power (mfg) | `mfg` | yes | access granted | **yes (127)** | own MFG API key (`gb-mfg`) |
| IONITY | `ionity` | yes | access granted | **yes (88)** | Eco-Movement PCPR token |
| Shell Recharge | `shell` | yes | access granted | **yes (53)** | own Shell token (`gb-be-ev`) |
| Fastned | `fastned` | yes | access granted | **yes (40)** | own Fastned API key (`gb-fastned`) |
| Osprey | `osprey` | yes | access granted | **yes (56)** | Eco-Movement PCPR token |
| Be EV | `be.ev` | yes | access granted | **yes (20)** | Eco-Movement PCPR token |
| Evyve | `evyve` | yes | access granted | **yes (8)** | Eco-Movement PCPR token |
| Applegreen | `applegreen` | yes | pending | no (UK) | contacted; awaiting reply. 5 chargers present **from IE** (TII), not UK |
| Arnold Clark Charge | — | yes | pending | no | contacted; awaiting reply (new to the 2026/7 table) |
| bp pulse | `bp` | yes | pending | no (UK) | contacted; awaiting reply. 599 `bp` chargers present **from FR/DE/etc.**, not UK |
| e-on Drive | `e.on` | no | — | no (UK) | not contacted. 106 `e.on` chargers present **from DE/AT/PL**, not UK |
| EV on the move | — | no | — | no | open, nothing done yet |
| evolt Network | — | no | — | no | open, nothing done yet (new to the 2026/7 table) |
| ezo | — | no | — | no | open, nothing done yet |
| Gridserve Electric Highway | `gridserve` | yes | access granted | **yes (97)** | integrated 2026-12-26 (v0.7.7): gridserve.com **OCPI open-data** API, `ec-subscription-key` auth (`gb-gridserve`) |
| InstaVolt | — | yes | pending | no | contacted; awaiting reply |
| LIDL | `lidl` | no | — | no (UK) | not contacted. 24 `lidl` chargers present **from FI/FR**, not UK |
| Pogo Charge | — | no | — | no | open, nothing done yet |
| Smart Charge | — | no | — | no | open, nothing done yet |
| Tesla Supercharger | `tesla` | no | — | no (UK) | no contact details available. 40 `tesla` chargers present **from other countries**, not UK |
| Milence | `milence` | yes | pending | no (UK) | contacted; awaiting reply (London-based; not in the Zapmap 20). 33 chargers present **from BE/NL/DK/FR/DE**, not UK |

**Integrated (UK) total:** 8 CPOs / 489 GB chargers (live count 2026-12-26; the PCPR
feed also carries a handful of small operators — yusen, gxo, nissan — that are not
Zapmap-20 rows).
**Contacted, awaiting reply:** 5 CPOs (Applegreen, Arnold Clark Charge,
bp pulse, InstaVolt, Milence).
**Not contacted / open:** 8 CPOs.

*Updated 2026-12-26:* Gridserve integrated (issue 140 / #214 — the outreach
reply came in the form of an OCPI open-data subscription); its Mayflower,
St Ives, Sheffield and Reading HGV sites are live on the map. Osprey 55 → 56.

## Will NOT integrate (with reasons)

**None — all 21 are integration targets.** If a CPO ever refuses or turns out
impossible (no data access path), that goes here with the reason.

## TODO (so the remaining 14 happen)

- **Chase the 6 pending replies:** Applegreen, Arnold Clark Charge, bp pulse,
  Gridserve, InstaVolt, Milence.
- **Contact the 8 not-yet-contacted:** e-on Drive, LIDL, Tesla (no contact
  details — find a route), EV on the move, evolt Network, ezo, Pogo Charge,
  Smart Charge.

## How to add a CPO (when a token/key is granted)

1. Branding first (so data arrives with correct identity): display name +
   domain + 32×32 logo in `public/js/cpo-logos.js` (dual-key for special chars),
   entry in `tools/gen-cpo-manifest.mjs` / research JSON.
2. Wiring: a `label`/`token` in `GB_ECO_MOVEMENT_TOKENS` (Eco-Movement) or a
   dedicated provider in `app/providers/`, mapping in `app/merge.js` +
   `app/source-meta.js` + the Go API country list.
3. Re-sync; verify the CPO appears with correct name, logo, and hue.

## Change log

- 2026-12-24 — created; integration status pre-filled from the live dataset.
- 2026-12-24 — owner-confirmed outreach status: contacted = Applegreen,
  Arnold Clark Charge, bp pulse, Gridserve, InstaVolt, Milence (all awaiting reply);
  not contacted = e-on Drive, LIDL, Tesla, EV on the move, evolt, ezo, Pogo,
  Smart Charge. Reply column for the 7 integrated CPOs set to "access granted"
  (integration is the reply).
