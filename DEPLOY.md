# Deploying HighPowerChargerMap on Kubernetes

This repo ships a Helm chart (`charge-map-chart/`) that runs the app as a
microservice stack. This file is the runbook: what the pieces are, what has
been verified, and the exact commands to get it live and to keep it healthy.

## The stack

```
                     ┌─────────────────────────────────────────────┐
   <host>          ──┤  Ingress (TLS)  →  frontend (nginx)         │
                     │        /api/*  →  api (Go)  ×2 replicas     │
                     └─────────────────────────────────────────────┘
                                          │ reads
                                          ▼
                     ┌─────────────┐   ┌──────────────────────────┐
                     │  redis  :7  │◄──┤  sync-<cc> CronJob ×20   │
                     │ (StatefulSet)│   │  (node, one per country) │
                     └─────────────┘   └──────────────────────────┘
```

- **redis** — shared cache + pub/sub. StatefulSet, persistence on a PVC.
- **api** — tiny Go service (2 replicas) that reads Redis and serves
  `/api/chargers`, `/api/status`, `/healthz`. Distroless image. A sync write
  publishes a refresh message; the api pods invalidate their in-memory
  cache on it — new data is served within seconds, **no pod restart needed**.
- **frontend** — nginx serving the static app; proxies `/api/*` to the api
  service. Static assets are **baked into the image** (see "Images" below).
- **sync-<cc>** — one CronJob per country (20 of them). Each runs the Node
  sync worker for that country: fetches the upstream register, writes
  `chargers:<CC>` hashes + `metadata:sources:<key>` to Redis, and publishes
  a refresh message so the api pods drop their in-memory cache. Live-tier
  countries (CH, FI, BE, DK, IE, PT, GR, FR) run 6-hourly; the rest daily.
  Every CronJob pins `timeZone: UTC` (issue 136) so the slot labels are true
  UTC regardless of the control plane's local timezone.

The **single-container** form (the Node `Dockerfile`) is the alternative that
serves everything from one container with a disk cache — fine on a small VPS
via `docker-compose.yml`. The Helm chart is the multi-container / k8s form.
Both share the same front end and the same `/api` contract (pinned by the
`Test` workflow).

## Images (built by CI, not by you)

`build-image.yml` pushes three images to GHCR tagged by git tag / branch:
- `ghcr.io/nokius/highpower-chargermap` — the Node app (also what the sync
  workers use; the frontend image bakes `public/` in from it).
- `ghcr.io/nokius/highpower-chargermap-api` — the Go API.
- `ghcr.io/nokius/highpower-chargermap-frontend` — nginx serving `public/`.

**Release tags carry a `v` prefix:** cutting tag `v0.7.3` pushes images tagged
`v0.7.3` (the chart's `*.image.tag` values are `"v0.7.3"` for this reason).

You do **not** build images locally for a normal deploy. CI builds them when
you merge to `main` / cut a `vX.Y.Z` tag. For a dev-branch test deploy you can
point `*.image.tag` at a branch commit SHA tag if CI has pushed one.

> Verified: `helm lint` passes and `helm template` renders all 30 objects
> (2 Deployments, 3 Services, 1 StatefulSet, 1 ConfigMap, 20 CronJobs,
> Ingress, cert-manager Issuer + Certificate) cleanly — pinned by
> `npm run test:chart`, which also asserts that no sync pod template carries
> a `job-name` label (the v1.36 regression guard, issue 151).
> The chart is deployed in production (see "Install") and watched by the
> `live-canary` workflow (every 30 min): the page loads with ≥1000 stations,
> a per-source **data-freshness** check (issue 136), and a per-country
> **data-volume** check (marker + HDV counts per version — a deploy that
> serves fewer markers for a country, or drops one, goes red).

## Prerequisites on the cluster

1. A Helm 3+ client and `kubectl` with a working context.
2. A **StorageClass** for the Redis PVC (the chart requests 1Gi). Check with
   `kubectl get storageclass`; note the one you want as `default`.
3. **Secrets for the token-gated countries** (see `API_KEYS.md` and
   "Create the sync secrets" below). Without them those countries simply
   contribute 0 chargers and the rest still works — but create them so the
   data is complete.
4. (For TLS) one of: the cert-manager controller in the cluster (option B,
   in-cluster Let's Encrypt, recommended) or a pre-made TLS secret (option
   A, manual cert) — see "TLS, option A / B" below.
5. **An ingress controller with a known IngressClass.** Find out what name
   your cluster uses — do not guess:
   `kubectl get ingressclass` → the NAME column is the value for
   `ingress.className` in the overlay (a managed cluster may ship one
   preinstalled under a name like `nginx`; a self-installed ingress-nginx
   usually creates one named `ingress-nginx`). A className that matches
   nothing gives you a **silently unclaimed** ingress: the resource exists,
   `ADDRESS` stays empty, and every request hits the controller's default
   backend → 404. No error is raised anywhere.
6. **The images must be pullable** (see "Image pull access" below). If you
   rely on anonymous pulls, all three GHCR packages must be *public* —
   that is a per-package setting, see below.

### Create the sync secrets

Each token-gated country reads its credential from environment variables.
Put them in one k8s Secret in the app namespace and reference it via
`sync.envFrom` (the pod-spec shape — `secretRef` is a **map** with `name`,
not the kustomize string form):

```sh
kubectl -n chargermap create secret generic chargemap-sync-secrets \
  --from-literal=AT_LADESTELLEN_API_KEY="<…>" \
  --from-literal=NO_NOBIL_API_KEY="<…>" \
  --from-literal=DK_ECO_MOVEMENT_TOKEN="<…>" \
  --from-literal=BE_ECO_MOVEMENT_TOKEN="<…>" \
  --from-literal=GB_ECO_MOVEMENT_TOKENS='<[{"label":"IONITY","token":"…"},…]>' \
  --from-literal=GB_FASTNED_HEADER_KEY="<…>" \
  --from-literal=GB_FASTNED_HEADER_VALUE="<…>" \
  --from-literal=GB_OSPREY_TOKEN="<…>"            # mode 1: direct bearer
  # mode 2 instead of the token (login exchange — needs all three):
  # --from-literal=GB_OSPREY_TOKEN_URL="https://…/login" \
  # --from-literal=GB_OSPREY_USERNAME="<…>" \
  # --from-literal=GB_OSPREY_PASSWORD="<…>"
```

That is the complete list — **eight variables covering five countries**
(AT, NO, DK, BE and the three UK feeds: Eco-Movement PCPR, Fastned, Osprey).
Every other country is keyless. Notes from the providers:

- **Osprey** supports two modes. A direct `GB_OSPREY_TOKEN` takes precedence
  whenever it is set; otherwise `GB_OSPREY_TOKEN_URL` + `GB_OSPREY_USERNAME`
  + `GB_OSPREY_PASSWORD` are exchanged for a bearer at each refresh. Mode 2
  needs **all three** variables — the URL is the login endpoint, and a
  username/password pair without it can never authenticate (the source fails
  every refresh, the rest of the map is unaffected).
- **BE / DK** (Eco-Movement NAP) also read `BE_NAP_TOKEN` /
  `DK_DANISH_NAP_TOKEN` as fallback aliases of the `…_ECO_MOVEMENT_TOKEN`
  variables; one of the two is enough, set the canonical name.
- Only include the keys you actually have — a missing one leaves that one
  source on its last good cache and the rest of the map runs.
- A missing variable does not throw at pod start; the failure shows up in
  the sync **job log** (`kubectl logs job/<name>`), which names the variable.
  Diagnosis is a 10-second log tail, not an archaeology dig.
- Never commit these — the chart references the secret, the repo does not.

**Recreating the secret later** (fresh cluster, namespace deleted/recreated,
rotation): the secret lives in the `chargermap` namespace and dies with it.
Every sync pod then fails with `CreateContainerConfigError` and an **empty
log** — the kubelet cannot resolve `envFrom` before it starts the container,
so there is no application error to read. Re-run the `create secret` command
above (same name, same keys) and the next job run works.

### Image pull access

`helm install` pulls three images from `ghcr.io/nokius/*`. Two ways to
authorise that:

- **Public packages, no secret (the default).** In the GitHub UI, each
  container package has its **own** visibility toggle
  (Settings → Packages → *package* → General) — making the *repository*
  public does **not** make the packages public. Verify before installing by
  pulling anonymously; if a package is private, a bare cluster gets
  `ErrImagePull` with `failed to fetch anonymous token: 401`.
- **Private packages + pull secret.** Create a docker-registry secret and
  reference it in the overlay; valid credentials work for private *and*
  public packages alike:

  ```sh
  kubectl -n chargermap create secret docker-registry ghcr-pull \
    --docker-server=ghcr.io --docker-username=<gh-username> \
    --docker-password='<GitHub token with the read:packages scope>'
  ```
  ```yaml
  global:
    imagePullSecrets:
      - name: ghcr-pull
  ```

  The pairing matters: kubelet **always** offers a listed secret and **fails
  the whole pull if the listed secret is missing** — there is no fallback to
  anonymous. If you stop using a secret, also remove its
  `imagePullSecrets` reference (and vice versa), or pulls of *every* image
  break. Rotate the token before its expiry, or the same failure returns.

## Install (a clean deployment from scratch)

The full flow, in order. Each gate must be green before the next step; one
red gate means stop and fix that stage, not press on.

1. **Prerequisites** (above): kubectl context, StorageClass, the
   `chargemap-sync-secrets` Secret, image pull access, the ingress class
   name.
2. **Write the overlay** `deploy/values.yaml` (below) and run `helm install`.
3. **Come-up gates:**

   ```sh
   kubectl -n chargermap get pods,svc,ingress     # pods Ready; ingress has an ADDRESS
   kubectl -n chargermap logs deploy/chargermap-charge-map-api   # "API listening on :8080"
   curl -sI https://<host>/ | head -3             # 200 through TLS
   curl -s  https://<host>/api/status | python3 -m json.tool | head
   ```

4. **Force the first sync** so the map isn't empty while waiting for the
   03:00 slot. `create job --from cronjob` gives the job the cronjob's name
   and spec; the pod template carries **no** `job-name` label (it must not —
   Kubernetes v1.36+ validates that label against the suffixed Job name and
   a static value breaks every run, issue 151): the API stamps it itself and
   every run is accepted:

   ```sh
   kubectl -n chargermap create job chargermap-charge-map-sync-de \
     --from cronjob/chargermap-charge-map-sync-de
   kubectl -n chargermap logs -f job/chargermap-charge-map-sync-de   # ends with the synced count
   ```

5. **Confirm the data landed:** `/api/status` now shows `fetchedAt` for that
   source, and `/api/chargers` returns the merged set:

   ```sh
   curl -s https://<host>/api/status | python3 -c 'import json,sys
   for k,v in list(json.load(sys.stdin)["sources"].items()): print(k, v["fetchedAt"], v["error"] or "")'
   curl -s https://<host>/api/chargers | head -c 200; echo
   ```

6. **Let the canary take over.** The `live-canary` workflow runs every
   30 min against the live URL: page loads with ≥1000 stations; (issue 136)
   per-source data freshness against each tier's own window — a live-tier
   feed older than its cadence + slack fails the run and names the source;
   and a per-country data-volume check that records each version's marker
   and HDV counts and flags any country serving fewer markers than the
   previous version (or a country that vanishes). That is your standing
   "is the deployment healthy" check; nothing else is scheduled.

### The values overlay

Create `deploy/values.yaml` (do **not** edit the chart's `values.yaml`
directly). The overlay is local configuration — keep it **git-ignored**; the
chart's committed `values.yaml` holds the generic defaults:

```yaml
# deploy/values.yaml  (git-ignored)
global:
  registry: ghcr.io
  imagePullSecrets:
    - name: ghcr-pull            # see "Image pull access"
redis:
  persistence:
    storageClass: ""             # your default class, or a name
api:
  image:
    tag: "v0.7.5"                # release tag — bumped by the release scripts
frontend:
  image:
    tag: "v0.7.5"
  service:
    type: ClusterIP              # ← expose via Ingress, not a LoadBalancer
sync:
  image:
    tag: "v0.7.5"
  envFrom:
    - secretRef:
        name: chargemap-sync-secrets
  countries:                     # one owner per country; all 20 supported
    - CH
    - FI
    - NL
    - BE
    - IE
    - FR
    - PL
    - LT
    - DE
    - SE
    - CY
    - PT
    - ES
    - GR
    - MT
    - AT
    - TR
    - GB
    - "NO"           # quoted: bare NO parses as boolean false (YAML 1.1)
    - DK
ingress:
  enabled: true
  className: "nginx"             # the NAME from `kubectl get ingressclass` — not a guess
  hosts:
    - host: <host>
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: chargemap-tls  # a TLS secret with the cert for the host
      hosts: [<host>]
  annotations:
    # HSTS belongs at the TLS edge (issue-101 M4); this is the standard
    # nginx-ingress annotation for it.
    nginx.ingress.kubernetes.io/force-security-headers: "true"
```

Then:

```sh
# optional: create the TLS secret (or use cert-manager, option B)
kubectl create secret tls chargemap-tls \
  --cert=./<host>.crt --key=./<host>.key -n chargermap

helm install chargermap ./charge-map-chart \
  -f deploy/values.yaml \
  -n chargermap --create-namespace
```

## TLS, option A / B

The chart ships with **no TLS wired in** (`ingress.enabled: false`). Pick
one of two ways to put a certificate on the ingress at deploy time:

### Option A — manual cert, manual renewal

Request the cert wherever it's convenient (your host, `certbot`, the panel
you already use) and import it:

```sh
kubectl create secret tls chargemap-tls \
  --cert=./<host>.crt --key=./<host>.key -n chargermap
```

…then set `ingress.tls` in your overlay. The private key touches your
machine for a moment and then lives only in that Secret. You renew it
yourself (LE certs live ~90 days — an 85-day reminder is the right
habit).

### Option B — cert-manager in-cluster, automatic renewal

Requires the cert-manager controller installed (e.g.
`kubectl apply -f https://github.com/cert-manager/cert-manager/releases/latest/download/cert-manager.yaml`)
and **DNS for the host pointed at the ingress** — Let's Encrypt verifies
ownership via an HTTP-01 challenge served on port 80 by the ingress
controller, so anything else answering 80 (like a host-level Apache) must
be moved out of the way first.

Then the overlay is two additions — enable the cert block and keep the
secret name consistent:

```yaml
certManager:
  enabled: true
  email: "you@example.org"       # ACME contact (renewal-failure notices)
  ingressClass: "nginx"
  secretName: "chargemap-tls"
ingress:
  enabled: true
  className: "nginx"
  hosts:
    - host: <host>
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: chargemap-tls   # same name as certManager.secretName
      hosts: [<host>]
```

`helm install` (or `upgrade`) then provisions an ACME Issuer and a
Certificate; cert-manager opens the ACME account, answers the challenge
through the ingress, and the cert lands in the `chargemap-tls` Secret the
ingress already references. **Renewals are automatic** from that point —
cert-manager re-runs the whole flow a few days before expiry, so the
"keep the certificate current" question answers itself.

Verify after ~1 minute:

```sh
kubectl -n chargermap get certificate          # READY should turn true
kubectl -n chargermap get secret chargemap-tls # tls.crt / tls.key present
curl -sI https://<host>/ | head -3             # 200, valid cert for the host
```

### What stays private in both options

- The **private key never goes in the repo** — never as a value, example,
  or fixture (AGENTS.md secrets rule; the gitleaks tripwire in CI would
  catch it). It exists only in the k8s TLS secret (option A) or is
  generated inside the cluster (option B).
- The **certificate** is public by design (browsers verify it), so nothing
  about the *public* half is sensitive — but we still don't commit it,
  because it rotates every 90 days and a committed copy would rot.
- The only deploy-time inputs are the host name, the secret name, and the
  ACME contact email — all in the values overlay, all non-secret.

## First-run notes

- **Data appears after the first sync run.** The CronJobs fire on their
  schedule (daily 03:00 UTC / 6-hourly for live tiers — true UTC, since
  `timeZone: UTC` is pinned on every job, issue 136), so a fresh cluster
  shows sample/empty data until the next fire. Force one job per country
  (see Install, step 4) to populate immediately.
- **Redis is empty at first.** The api serves what Redis holds; nothing
  there = sample markers. That is expected and self-resolves as sync jobs
  land.
- **Every image the chart references must be pullable** before the pods can
  start (app, `-api`, `-frontend`, redis, sync — one image each). A missing
  or *unreadable* tag means `ImagePullBackOff`. The image package must be
  public **or** the deploy's `ghcr-pull` token must be able to read it — a
  fine-grained token only reads packages its account can see, and a private
  package the token cannot list will 401 at pull time. Run the pre-flight
  (below) before every upgrade; it catches this in seconds instead of after
  the rollout.
- **Redis PVC**: on first deploy the PVC is provisioned from your
  StorageClass. If the class is missing the Redis pod stays `Pending`.
- **Finished jobs don't pile up.** The chart caps each CronJob at one
  successful and one failed Job object in history
  (`successfulJobsHistoryLimit` / `failedJobsHistoryLimit: 1`). On small
  nodes this matters: sync pods request 2 GiB, so a stack of 20 lingering
  "Successful" job pods would eventually stop new syncs from scheduling.
  `kubectl -n chargermap get jobs` should show at most one job per country.

## Upgrade / rollback

The normal path is the two-command release (below) — `release-ship.sh` runs
exactly this sequence with waits and verification at each step. The manual
form, for upgrading by hand:

```sh
# 0. Note the current revision — it is the rollback target:
helm list -n chargermap

# 1. Pre-flight: every image in the target values resolves with the pull
#    credential (reads the cluster's ghcr-pull secret, or set GHCR_TOKEN
#    in your shell). Fails loudly on a missing or unreadable image — do
#    NOT upgrade when red.
bash tools/preflight-pull.sh -n chargermap -f deploy/values.yaml

# 2. Upgrade. The release name is 'chargermap' (not 'chargemap').
helm upgrade chargermap ./charge-map-chart -f deploy/values.yaml -n chargermap

# 3. Watch BOTH rollouts to completion. A pod in ImagePullBackOff means the
#    pre-flight was skipped or the secret changed since. The render gate
#    (npm run test:chart) asserts every image-consuming pod spec carries
#    imagePullSecrets.
helm status chargermap -n chargermap
kubectl -n chargermap rollout status deploy/chargermap-charge-map-frontend
kubectl -n chargermap rollout status deploy/chargermap-charge-map-api

# 4. Verify the NEW build is actually serving (not the old one still up):
curl -s https://<host>/version.json     # version/commit = the release you cut

# 5. Verify the data is fresh — the same check the canary runs (issue 136):
#    per-source age vs. its own tier's window; a live-tier breach is red.
node tools/canary-freshness.mjs        # HPCM_URL defaults to the live host

# 6. Verify the data VOLUME matches the previous version — the canary runs
#    this too, but it is the one that catches a deploy changing what the map
#    shows (see the note below). A marker drop for a country, or a country
#    disappearing, exits non-zero.
node tools/canary-volume.mjs           # HPCM_URL defaults to the live host
```

> **Marker-shape changes land per country, one sync later.** A deploy
> changes the *code*, but each country's cached markers were *written* by
> whichever sync job last ran for it — so a change to what a marker carries
> (e.g. the HDV flag being stamped at sync time) does not appear for a
> country until that country's next sync fires. Daily-tier countries can
> therefore show the old shape for up to a day after an otherwise-good
> deploy, while 6-hourly live countries pick it up within the hour. This is
> expected, self-resolves on the next slot, and is exactly what the
> data-volume check (step 6) is watching so a *regression* — a country
> actually serving fewer markers than before — is not mistaken for the ramp.

**Roll back** (old pods' image refs stay in the Helm release history; the
old overlay is whatever you had before step 1):

```sh
helm rollback chargermap -n chargermap <revision>   # the revision from step 0
kubectl -n chargermap rollout status deploy/chargermap-charge-map-frontend
kubectl -n chargermap rollout status deploy/chargermap-charge-map-api
```

A rollback restores the **code, not the data**: Redis keeps whatever the
sync jobs wrote, and the old api pods simply re-read it. If the upgrade is
healthy but a sync slot misbehaved, do not roll back — re-run the affected
country's sync job (Install, step 4) and let the canary's freshness check
confirm recovery.

Notes:

- Bump the `*.image.tag` values in the overlay to the release tag; the
  release scripts do this. The `Test` workflow must be green (it pins the
  `/api/status` contract shared by the Node and Go shapes, and the chart
  render gate) before you tag a release.
- **Sync CronJobs pick up chart changes via this upgrade** — nothing else.
  `helm upgrade` patches the CronJob objects in place; the next scheduled
  slot already runs the new spec, and no pod restart is involved. This is
  how the issue-136 `timeZone: UTC` pin reaches a running deployment: on
  a managed cluster whose control plane keeps a local timezone, the slot
  labels fired an hour off ("03:00" ran at 02:00 UTC) until the upgrade.
- If you changed the image **tags** in the overlay, the api and frontend
  roll; the sync CronJobs are stateless about the image tag in the same
  way — the next slot uses the new image.

## Releasing (two commands)

The release is **the version section in CHANGELOG.md** — everything else
follows from it. A release section carries a **"### For users" subsection**
(last in the section) with 3–6 plain-language, user-facing bullets (no issue
numbers, no file names). That subsection is the single source of truth for
user-facing notes: at tag time the `build-image` workflow creates the GitHub
Release from it, and the sources page's "What's new" section renders that
release body at page load. No second notes file exists.

```sh
# 1. On dev, with the release section finished: close Unreleased as
#    [0.7.6], verify the For-users notes (prints a preview), run the full
#    test gate, bump package.json / lock / values.yaml image tags /
#    Chart.yaml / the local deploy overlay, and commit. Fails before
#    touching anything if the notes are missing.
scripts/release-prepare.sh 0.7.6 "HDV view + license column"

# 2. Push, open the PR, wait for the human merge to main — then:
#    tags the merged commit, waits for the three GHCR images, makes sure
#    the GitHub Release exists (creates it from the tagged tree if the
#    workflow didn't), verifies the body is non-empty, syncs dev back to
#    main, and does the pre-flight + helm upgrade + rollout check.
scripts/release-ship.sh 0.7.6
```

`node tools/release-notes.mjs <version|unreleased>` previews exactly what
the release (and the page) will show, at any point during development.
A failure at any step of `release-ship.sh` leaves the previous version
running; a tag without "For users" lines skips the release (with a warning)
and the sources page's section simply stays hidden — nothing breaks.

## Tear down

```sh
helm uninstall chargermap -n chargermap
kubectl -n chargermap delete pvc --all     # drops the Redis data volume
```

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| frontend pods `ImagePullBackOff` | the `-frontend` image tag isn't on GHCR, or the image package isn't public and the `ghcr-pull` token can't read it. Run `bash tools/preflight-pull.sh` to see exactly which image/tag fails and why; make the package public or fix the token. |
| api pods crash-loop | check `kubectl logs deploy/chargermap-charge-map-api`; a bad `REDIS_URL` or a Redis that isn't up yet. |
| `/api/status` has no sources | no sync job has run yet — force one (see Install, step 4). |
| a country shows 0 chargers | its credential is missing from `chargemap-sync-secrets` (token-gated: AT, NO, DK, BE, GB). Add it. |
| sync pod `CreateContainerConfigError`, **empty log** | the `chargemap-sync-secrets` secret is missing from the namespace (fresh cluster / namespace recreated). Recreate it — see "Create the sync secrets". |
| ingress object exists but `ADDRESS` empty; site 404s | `ingress.className` matches no IngressClass, so the controller never claims it. `kubectl get ingressclass` → fix the className → `helm upgrade`. |
| sync jobs fail pulling `highpower-chargermap` / `-api` but frontend is fine | those GHCR *packages* are still private (frontend is public) — flip the package visibility, or use the pull-secret path. Mixed visibility is the usual cause. |
| `ErrImagePull` on every image after deleting a pull secret | a pod spec still lists the now-missing `imagePullSecrets` entry. Remove the reference (values overlay) and re-apply, or recreate the secret. |
| ingress 404 on `/api/*` | the frontend nginx config must proxy `/api/` to the api service — it does by default; confirm the api Service is named `chargermap-charge-map-api` in the same namespace. |
| live feeds older than 6 h (or any feed older than its tier window) | a sync slot was missed or a source keeps failing — the canary's freshness check flags the exact source; re-run that country's sync job and read its log. |
| sync slots run an hour off their label (the "03:00" sync lands ~02:00 UTC) | the CronJobs had no `timeZone` set, so the control plane's local timezone applied (issue 136 — a managed cluster keeps a local timezone). Upgrade with the current chart; it pins `timeZone: UTC` on every sync CronJob and the next slot is correct. |
| TLS warnings / no HSTS | set the ingress `annotations` (see the values overlay) or let cert-manager + an ingress controller add them. |

## What this runbook does NOT cover

- Load testing / horizontal scaling beyond the 2 replicas already set.
- A managed Redis (the chart uses a self-hosted StatefulSet; on a managed
  offering you'd set `redis.enabled: false` and point `REDIS_URL` at it).
- Backups of the Redis volume (add a VolumeSnapshot/backup schedule if the
  register cache matters to you — it is regenerable by re-running sync).
