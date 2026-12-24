# SECRETS — internal credential ledger (LOCAL ONLY — do not commit)
#
# This is the EXAMPLE that ships in the repo. Copy it to `SECRETS.md` in the
# repo root (git-ignored) and maintain the table there; SECRETS.md itself
# never gets committed.

This file is git-ignored. It is the operator's book of record for every
credential the service uses: **what** it is, **where** the actual value
lives, and **when** it was last rotated. It references the variable, it does
not copy the value — the value stays in exactly one place.

## Where values live (single source of truth per environment)

| Environment | Mechanism | Notes |
|---|---|---|
| Local / dev | `.env` (git-ignored) | `docker-compose.yml` reads it; never committed |
| CI | GitHub Actions `secrets` context | referenced as `${{ secrets.<NAME> }}` only |
| k8s / prod | k8s `Secret` `chargemap-sync-secrets` | injected via the chart's `sync.envFrom`; values entered at deploy time |

The rule (AGENTS.md): a credential is anything that authenticates you. It is
never committed — not as a default, not as a fallback, not "public". A
provider reads its credential from an environment variable and fails to its
stale-cache path when the variable is unset.

## Credential register

<!-- One row per credential. Update the "last rotated" date whenever you
     reissue a key. Remove a row when a credential is retired. -->

| Variable | Provider / issuer | Used by (provider file) | Lives in | Last rotated | Status |
|---|---|---|---|---|---|
| `AT_LADESTELLEN_API_KEY` | ladestellen.at (Austria) | `app/providers/at-ladestellen.js` | env / k8s | — | **rotate before public** (was in history) |
| `GB_ECO_MOVEMENT_TOKENS` (×3: IONITY, evyve, Shell Recharge) | Eco-Movement | `app/providers/gb-eco-movement.js` | env / k8s | — | clean |
| `GB_FASTNED_HEADER_KEY` / `_VALUE` | Fastned | `app/providers/gb-fastned.js` | env / k8s | — | clean |
| `GB_OSPREY_USERNAME` / `_PASSWORD` | Osprey | `app/providers/gb-osprey.js` | env / k8s | — | username was in history (low risk) |
| `NO_NOBIL_API_KEY` | NOBIL (Norway) | `app/providers/no-nobil.js` | env / k8s | — | clean |
| `DK_ECO_MOVEMENT_TOKEN` | Eco-Movement NAP (Denmark) | `app/providers/dk-danish-nap.js` | env / k8s | — | clean |
| `BE_ECO_MOVEMENT_TOKEN` | Eco-Movement NAP (Belgium) | `app/providers/be-eco-nap.js` | env / k8s | — | clean |
| Sweden (SE) | Eco-Movement DATEX-II via trafficdata.se | `app/providers/se-trafficdata.js` | **none — keyless catalogue lookup** | — | token removed from code; nothing to store |

> A keyless source needs no row here — if there is no credential, there is
> nothing to track. SE was keyless except for a committed rotating token, which
> has been removed (see the gitleaks tripwire).

## Rotation checklist (when a key leaks or expires)

1. **Invalidate with the issuer first** — a new value must exist before the
   old one is removed from history, so the service keeps working.
2. Put the new value in `.env` (local) / the Actions secret / the k8s Secret.
3. Scrub the old value from git history with `git filter-repo` and force-push
   (see the secrets rule in AGENTS.md); GitHub keeps pre-rewrite commits, so
   step 1 is what actually contains the exposure.
4. Update the "last rotated" date in the table above.
5. Run the gitleaks scan over the rewritten history to confirm it reads clean.
