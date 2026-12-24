# Issue 089 — Shell Recharge UK token (Eco-Movement) — prepared, awaiting key

> **GitHub:** #151 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) ·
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

## Shipped

- User supplied the real token → pasted into `.env` (a stray quote from the
  placeholder was fixed); `readTokens()` returns all three fleets.
- **Live-verified:** full PCPR pull — IONITY 94, evyve 229, Shell Recharge
  **12,899** locations (13,222 total). The Shell token also unlocks
  Ubitricity-branded hubs (Shell's London partner network) — all low-power,
  so they add no markers; the **53 "Shell Recharge" DC fast chargers
  (300–400 kW)** are what land in the map.
- The eco fleet went through the same pipeline as a real sync (dataset rule
  → dedupe → unique-ids → **CPO normalisation** — an earlier naive splice
  skipped the normaliser and left raw "Shell Recharge" strings; the fix
  applies `mergeAll`'s first-word chop so the rows key to `shell` and merge
  into the existing CPO row, logo included).
- GB slice: **338 → 391** (Shell Recharge +53); grand total 11,840 → 11,893.
  Cross-country focus correctly shows 102 Shell stations at the default
  400 kW band (the CPO filter is global, not GB-only).
- Docs updated: /sources UK hint (338 → 391, Shell Recharge added), the
  source-meta desc (three live tokens) and the DATA_SOURCES GB line
  (three live tokens, 149 UK chargers ≥300 kW from the PCPR).
- The rate-limited fleet pull ran via a resumable page-cached script
  (each page persisted; 429 → 30–120 s backoff) — the daily sync cadence
  on a healthy connection does this in one pass.

## Remaining (deploy-time, out of repo)

- The Shell token must go into the deploy Secret / docker `-e` when 0.7.3
  ships (`.env` only covers local runs) — like the other two PCPR tokens.
