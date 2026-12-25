* Status: resolved (shipped in v0.7.5, deployed 2026-12-25, rev 12)
> **GitHub:** #196
* Deploy / image pull / chart

# Deploy: image pull 403/401 — no credential wired, package not pullable

Deploying v0.7.4 (helm rev 11) left the Go API pods in `ImagePullBackOff`
while the frontend rolled out fine.

## What happened

- kubelet error: `failed to fetch anonymous token: 401` for
  `ghcr.io/nokius/highpower-chargermap-api:v0.7.4` — the pod spec carried **no
  `imagePullSecrets`**, so the pull was anonymous, and the package is not
  public (anonymous manifest → 403).
- `highpower-chargermap-frontend` **is** public → anonymous pull → 200 → the
  frontend pods were fine. Same registry, different package visibility.
- The cluster secret `ghcr-pull` holds a fine-grained PAT for the account —
  it can pull `frontend` (public, no read grant needed) but gets **401 on
  token exchange** for `highpower-chargermap` and `highpower-chargermap-api`,
  and cannot list them either. The operator's classic PAT (scopes
  admin:org, delete:packages, repo, workflow, write:packages) 401s too.

## Root cause (two layers)

1. **Chart gap:** only `sync-cronjob.yaml` and `redis-statefulset.yaml`
   attach `global.imagePullSecrets` to the pod spec. The `api-deployment.yaml`
   and `frontend-deployment.yaml` pod specs do not — so api and frontend pull
   anonymously and work only while their packages happen to be public.
2. **Access gap:** the app/api image packages are not visible to or pullable
   by the account's own tokens, although CI pushes them fine (`GITHUB_TOKEN`
   has the write grant). They do not appear in `/users/Nokius/packages?
   package_type=container` for either token — only `frontend` does.

Same failure class as the v0.7.3 "helm applied 1 of 20 cronjobs" event
(issue 108): image gated, workload has no usable credential, failure surfaces
late (in the rollout) instead of at pre-flight.

## Fix (v0.7.5)

- Chart: `global.imagePullSecrets` on the api + frontend Deployment pod specs
  (now all four image consumers: api, frontend, redis, sync).
- Render gate: `test/chart-render.test.mjs` asserts `imagePullSecrets` on all
  four pod specs — a chart that drops it from any one fails CI.
- Runbook (DEPLOY.md + `tools/preflight-pull.sh`): before `helm upgrade`,
  verify every `image:tag` in the target values resolves with the deploy
  credential (GHCR token exchange → manifest 200). Fails loudly and early
  instead of during rollout.
- Docs: DEPLOY.md states the credential rule explicitly — the pull credential
  needs read on **all three** image packages (or the packages are public).

## Open question (live fix)

Which account/namespace **owns** `highpower-chargermap` +
`highpower-chargermap-api` and can pull them? Options:
1. They are private under the account and the tokens simply lack
   `packages: read` → add the scope to the `ghcr-pull` token (or a classic
   PAT with that scope).
2. They live under a different owner (e.g. an old org/account from before the
   rebrand) → point the chart values at the real reference, or re-push.
3. Interim: set both packages **Public** (matching `frontend` — the repo is
   public, the images carry no secrets; credentials are injected at runtime).

Until one of these lands, the `ghcr-pull` secret cannot pull them, and the
chart fix alone cannot heal a live pull. The pre-flight check is what turns
"found out 5 minutes after the upgrade, API in backoff" into "refused before
the upgrade".
## Follow-up (operator, post v0.7.5)

The code-side fix is in (credential on every pod spec + pre-flight gate).
The live cluster still cannot pull `highpower-chargermap` /
`highpower-chargermap-api` because the `ghcr-pull` token has no read on
them. To finish the heal:

1. Determine which account/namespace owns those two image packages and
   make them pullable: grant the token `packages: read` (a classic PAT
   works; fine-grained tokens only read what their account can see —
   these two are invisible to it) or set the packages to Public (they
   carry no secrets — credentials are injected at runtime; the repo is
   public).
2. Refresh `ghcr-pull` in the cluster with the working credential.
3. `GHCR_TOKEN=... bash tools/preflight-pull.sh -n chargermap -f
   deploy/values.yaml` → all OK.
4. `helm upgrade chargermap ./charge-map-chart -n chargermap -f
   deploy/values.yaml`, watch the api pods come up.
## Resolution (2026-12-25)

Two independent faults, both real, neither the token:

1. **The secret's `auths` key was `https://ghcr.io`** (the `docker login
   https://ghcr.io` footgun). The kubelet matches the image's registry
   (`ghcr.io`) against the key, finds no match, and **silently ignores the
   secret** → anonymous pull → 401 on private packages. This is the answer
   to "why is the secret not used": it was there, and it was ignored.
   Fixed in-cluster by rewriting the key to `ghcr.io`.
2. **The pre-flight presented the credential wrong**: `Bearer <token>` with
   a mangled scope, while docker/buildah/kubelets send
   `Authorization: Basic base64(user:token)` + `?account=user` — and GHCR's
   `/token` endpoint rejects classic PATs as Bearer (401). The pre-flight now
   performs the real pull dance; it also detects and reports the `https://`
   key fault explicitly.

Verified: buildah pulled `highpower-chargermap:v0.7.5` with the same token
(its log shows the Basic+account exchange succeeding); the pre-flight went
3× OK; `helm upgrade` (rev 12) rolled the api + frontend out cleanly and the
footer now reports 0.7.5.

Lessons encoded so it does not recur:
- pre-flight is a hard step of the upgrade runbook (DEPLOY.md)
- the render gate asserts `imagePullSecrets` on every image-consuming pod
- the pre-flight's own credential handling (Basic+account, full-scope
  encoding, `https://`-key detection) is unit-visible in its output
