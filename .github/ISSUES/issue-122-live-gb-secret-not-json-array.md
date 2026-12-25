> **GitHub:** #190 — mirrors this file.
> **LOCAL ONLY** — the exact commands to inspect and patch the credential
> (including the operator's kubeconfig) live in `~/.hpcm-issues/`
> (issue-122), outside the repo. This file carries the scrubbed form.

# Issue 122 — Live UK owner fleet dark: the cluster `GB_ECO_MOVEMENT_TOKENS` secret is not a JSON array

* Status: resolved (2026-12-25, operator action on the live cluster)
* Owner: Nokius
* Area: the sync-credentials k8s secret (see DEPLOY.md for its name), `app/providers/gb-eco-movement.js` (correct, no change)

## Symptom

Found by the live-vs-dev comparison. On `hpcm.nokius.net` the
`GB_ECO_MOVEMENT` row in `/api/status` shows an error and **0 kept chargers**,
so the entire UK *owner* fleet (IONITY UK, Shell Recharge, etc. — ~148
chargers on a healthy run) is missing from the live map. The three UK
*secondary* sources (gb-mfg, gb-fastned, gb-be-ev) are separate rows and are
fine; only the token-gated owner fleet is down.

## Root cause

The provider (`gb-eco-movement.js`) correctly does `JSON.parse` on
`GB_ECO_MOVEMENT_TOKENS` and throws a clear error if it is not a JSON array
of `{label, token}`. The provider is **not** the bug.

The defect is the **value stored in the cluster secret**: it is three
comma-separated `{…}` objects **with no enclosing `[ ]`** — `JSON.parse`
fails at the first `}`. The local `.env` stores the same logical value
single-quoted (`'[{…},{…},{…}]'`): dotenv strips the surrounding quotes at
runtime, so the local process sees a valid array — which is why GB works on a
dev machine and not in the cluster (k8s injects the secret value verbatim;
there is no dotenv quote-stripping there).

## Fix (operator action — no repo change)

The value must be a valid JSON array:

1. Read the current value from the secret (name in DEPLOY.md) and confirm
   it is a list of `{label, token}` objects missing only the brackets —
   validate with `JSON.parse` **before** touching anything; never print the
   value, only its structure (length, array?, bracket balance).
2. Wrap it in `[ … ]` (or rebuild it from the known-good `.env` array,
   quotes removed) and re-apply it to the secret.
3. Re-run the GB sync; the `GB_ECO_MOVEMENT` row should go from error →
   `kept ≈ 148`.

> **LOCAL ONLY** — the exact `kubectl` commands (read/validate/patch, with
> the operator's kubeconfig and the secret name) are in the vault copy.

## Verification

* The `GB_ECO_MOVEMENT` row on the live site is error-free with `kept > 0`.
* The live header count rises by ~148 and the UK CPO fleet reappears.

## Close conditions

* The `GB_ECO_MOVEMENT` live row is error-free with `kept > 0`.
* The secret value is a valid JSON array (verified by `JSON.parse`).
* No token content is committed to the repo or pasted into the issue
  (this file intentionally carries only the structural diagnosis).

## Public-hygiene note (the runbook was purged from history)

The first version of this record was pushed on `dev` with the operator's
local kubeconfig path and a ready-to-run `kubectl` runbook for the
credential-bearing secret inline. That is exactly the sensitive detail that
belongs in `~/.hpcm-issues/` only. It was corrected in place here and on
GitHub (#190), then **purged from history**: the single `dev` commit that
introduced the exposed version was rewritten so the file is scrubbed from
the moment it is added, and `dev` was force-pushed. No cluster IP or secret
value was ever exposed — only the operator's local kubeconfig path, and
`main` was never touched. (GitHub keeps the now-unreachable objects briefly;
the repo is private, and the exposed detail is a path, not a credential.)

## Sibling

Issue-121 (the "sample data" badge) comes from the same live-vs-dev
comparison. That one is a code fix (done); this one is a deployment-value
fix.
## Resolution (2026-12-25)

The live cluster secret was patched as runbooked: the value was three
comma-separated `{label, token}` objects missing only the **leading** `[`
(the diagnosis said "brackets" — it was specifically the front one), so the
fix was to prepend `[`. Verified by `JSON.parse` before and after (structure
only: 3 entries, keys `label`+`token`, labels IONITY / evyve / Shell
Recharge — no token content was ever printed). A one-off GB sync then wrote
392 chargers (exit 0; Shell Recharge 429s absorbed by the provider backoff)
and the live `GB` status row is `error: null, kept: 149`.

Close conditions met:
- [x] `GB_ECO_MOVEMENT` live row error-free with `kept > 0` (149)
- [x] secret value is a valid JSON array (verified by `JSON.parse`)
- [x] no token content committed or pasted into the issue
