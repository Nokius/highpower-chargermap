# Issue 089 — Shell Recharge UK token (Eco-Movement) — prepared, awaiting key

**Status:** IN PROGRESS (env prepared; token slot filled as a placeholder) ·
**Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

The user obtained a **Shell Recharge** token from Eco-Movement — like IONITY
and evyve, Shell Recharge's UK fleet is served through the Eco-Movement
Public Charge Point Register (one CPO-scoped token per fleet, issue-066).

## Preparation (done)

- `.env` — `GB_ECO_MOVEMENT_TOKENS` now has a third entry:
  `{"label":"Shell Recharge","token":"__FILL_IN_SHELL_TOKEN__"}`. The
  label matches the existing CPO config: first-word normaliser key
  **`shell`** → `CPO_LOGOS["shell"]` = **Shell Recharge**
  (`logos/shell.png`, shell.com) — the same fleet slug/id scheme as the
  other PCPR fleets (`gb:eco:shell-recharge:<id>`).
- The provider is already written for exactly this: tokens are a labeled
  JSON list, a token that fails (e.g. the placeholder until the real value
  is pasted in) is **logged and skipped** — Shell contributes nothing and
  the other fleets still run. Only a total failure throws.
- `.env` is git-ignored (secrets rule, issue-065) — nothing committed.

## Match with the CPO config (verified)

| layer | value |
|---|---|
| OCPI `operator` (in feed) | whatever Shell's feed says → normaliser takes first word → `shell` |
| `CPO_LOGOS` key | `shell` |
| display name | `Shell Recharge` (cpo-logos.js) |
| token label in `.env` | `Shell Recharge` (drives charger-id slug `shell-recharge` + the source line) |

## Remaining

1. User pastes the real token → replace `__FILL_IN_SHELL_TOKEN__` in `.env`
   (and the deploy Secret / docker `-e` when this ships).
2. Pull once, sanity-check the GB slice (expected ~59 chargers ≥300 kW —
   the number used in the earlier planning).
3. Update the UK hint on /sources (it currently lists IONITY / MFG /
   Fastned / Be.EV / evyve / Osprey = 338; Shell Recharge is not in it yet)
   and the issue-072-era count in `DATA_SOURCES.md`, then regenerate the
   freshness expectations if needed.
