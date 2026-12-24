# Issue 107 — UK CPO outreach & integration tracker

**Status:** open — living tracker
**Priority:** medium (coverage growth)
**Universe:** the 20 CPOs from Zapmap's *Best EV charging networks 2026/7*
survey (Oct 2026, 5,346 BEV drivers — see `tools/research/` once archived).
This tracks, per CPO, whether we contacted them, what they replied, whether we
integrated them, and which we are deliberately not integrating (and why).

Reference source list: `/tmp/zapmap-cpos-2026-7.md`
  (Large table: >800 rapid/ultra-rapid chargers. Medium table: 250–800.)

## Legend

- **Contacted?** — did we ask that CPO (directly, or via a data aggregator like
  the Eco-Movement PCPR) for their data? `yes` / `no` / `TBC` (to confirm).
- **Reply** — what they answered / what we received (token, key, refusal, …).
- **Integrated (UK)?** — do we publish that CPO's **UK** chargers from a UK
  source? `yes (N)` / `no`. Note: several brands appear in our data *from other
  countries* (see Notes) but that is **not** UK coverage.

## Tracker

| CPO (Zapmap name) | Our key | Contacted? | Reply | Integrated (UK)? | Notes |
|---|---|---|---|---|---|
| EV Power (mfg) | `mfg` | yes | TBC | **yes (127)** | own MFG API key (`gb-mfg`) |
| IONITY | `ionity` | yes | TBC | **yes (88)** | Eco-Movement PCPR token |
| Shell Recharge | `shell` | yes | TBC | **yes (53)** | own Shell token (`gb-be-ev`) |
| Fastned | `fastned` | yes | TBC | **yes (40)** | own Fastned API key (`gb-fastned`) |
| Osprey | `osprey` | yes | TBC | **yes (55)** | Eco-Movement PCPR token |
| Be EV | `be.ev` | yes | TBC | **yes (20)** | Eco-Movement PCPR token |
| Evyve | `evyve` | yes | TBC | **yes (8)** | Eco-Movement PCPR token |
| Applegreen | `applegreen` | TBC | TBC | no (UK) | 5 present **from IE** (TII), not UK |
| Arnold Clark Charge | — | TBC | TBC | no | new to the 2026/7 table |
| bp pulse | `bp` | TBC | TBC | no (UK) | 599 `bp` present **from FR/DE/etc.**, not UK |
| e-on Drive | `e.on` | TBC | TBC | no (UK) | 106 present **from DE/AT/PL**, not UK |
| EV on the move | — | TBC | TBC | no | — |
| evolt Network | — | TBC | TBC | no | new to the 2026/7 table |
| ezo | — | TBC | TBC | no | — |
| Gridserve Electric Highway | — | TBC | TBC | no | — |
| InstaVolt | — | TBC | TBC | no | — |
| LIDL | `lidl` | TBC | TBC | no (UK) | 24 present **from FI/FR**, not UK |
| Pogo Charge | — | TBC | TBC | no | — |
| Smart Charge | — | TBC | TBC | no | — |
| Tesla Supercharger | `tesla` | TBC | TBC | no (UK) | 40 present **from other countries**, not UK |

**Integrated (UK) total:** 7 CPOs / 391 GB chargers.
**Not yet integrated (UK):** 13 CPOs.

## Will NOT integrate (with reasons)

_— to be filled in —_

| CPO | Reason |
|---|---|
| | |

## How to add a CPO (when a token/key is granted)

1. Branding first (so data arrives with correct identity): display name +
   domain + 32×32 logo in `public/js/cpo-logos.js` (dual-key for special chars),
   entry in `tools/gen-cpo-manifest.mjs` / research JSON.
2. Wiring: a `label`/`token` in `GB_ECO_MOVEMENT_TOKENS` (Eco-Movement) or a
   dedicated provider in `app/providers/`, mapping in `app/merge.js` +
   `app/source-meta.js` + the Go API country list.
3. Re-sync; verify the CPO appears with correct name, logo, and hue.

## Change log

- 2026-12-24 — created; integration status pre-filled from the live dataset,
  contacted/reply marked `TBC` pending owner confirmation.
