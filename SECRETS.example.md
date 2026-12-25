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
| `AT_LADESTELLEN_API_KEY` | ladestellen.at / E-Control (Austria) | `app/providers/at-ladestellen.js` | env / k8s | — | the site's **own public** web-app key (in its public JS bundle) — public data, not a secret; an issued key is being requested from E-Control (`office@e-control.at`) as a robustness upgrade |
| `GB_ECO_MOVEMENT_TOKENS` (×3: IONITY, evyve, Shell Recharge) | Eco-Movement | `app/providers/gb-eco-movement.js` | env / k8s | — | clean (never in history) |
| `GB_FASTNED_HEADER_KEY` / `_VALUE` | Fastned | `app/providers/gb-fastned.js` | env / k8s | — | clean (never in history) |
| `GB_OSPREY_TOKEN` (mode 1) **or** `GB_OSPREY_TOKEN_URL` + `GB_OSPREY_USERNAME` / `_PASSWORD` (mode 2 — all three; the URL is the login endpoint) | Osprey | `app/providers/gb-osprey.js` | env / k8s | — | the token takes precedence when set. History: password never in history; username (a contact mailbox) scrubbed in Phase 2 |
| `NO_NOBIL_API_KEY` | NOBIL (Norway) | `app/providers/no-nobil.js` | env / k8s | — | clean (never in history) |
| `GB_GRIDSERVE_API_KEY` | Gridserve (UK) — value of the `ec-subscription-key` header | `app/providers/gb-gridserve.js` | env / k8s | — | not yet configured (local .env placeholder only) |
| `DK_ECO_MOVEMENT_TOKEN` | Eco-Movement NAP (Denmark) | `app/providers/dk-danish-nap.js` | env / k8s | — | clean (never in history) |
| `BE_ECO_MOVEMENT_TOKEN` | Eco-Movement NAP (Belgium) | `app/providers/be-eco-nap.js` | env / k8s | — | clean (never in history) |
| Sweden (SE) | Eco-Movement DATEX-II via trafficdata.se | `app/providers/se-trafficdata.js` | **none — keyless catalogue lookup** | — | the old committed fallback token was **public data** (identical to the value trafficdata.se's public CKAN API hands to anyone); code now resolves it fresh per refresh, stores no copy |

> A keyless source needs no row here — if there is no credential, there is
> nothing to track. SE was keyless except for a committed rotating token, which
> has been removed (see the gitleaks tripwire).

> Fallback aliases: `BE_NAP_TOKEN` → `BE_ECO_MOVEMENT_TOKEN` and
> `DK_DANISH_NAP_TOKEN` → `DK_ECO_MOVEMENT_TOKEN` are read interchangeably by
> their providers; set the canonical name above.

## Rotation checklist (when a key leaks or expires)

1. **Invalidate with the issuer first** — a new value must exist before the
   old one is removed from history, so the service keeps working.
2. Put the new value in `.env` (local) / the Actions secret / the k8s Secret.
3. Scrub the old value from git history with `git filter-repo` and force-push
   (see the secrets rule in AGENTS.md); GitHub keeps pre-rewrite commits, so
   step 1 is what actually contains the exposure.
4. Update the "last rotated" date in the table above.
5. Run the gitleaks scan over the rewritten history to confirm it reads clean.
