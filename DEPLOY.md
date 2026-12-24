# Deploying HighPowerChargerMap on Kubernetes

This repo ships a Helm chart (`charge-map-chart/`) that runs the app as a
microservice stack. This file is the runbook: what the pieces are, what has
been verified here, and the exact commands to get it live.

## The stack

```
                     ┌─────────────────────────────────────────────┐
   hpcm.nokius.net ──┤  Ingress (TLS)  →  frontend (nginx)         │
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
  `/api/chargers`, `/api/status`, `/healthz`. Distroless image.
- **frontend** — nginx serving the static app; proxies `/api/*` to the api
  service. Static assets are **baked into the image** (see "Images" below).
- **sync-<cc>** — one CronJob per country (20 of them). Each runs the Node
  sync worker for that country: fetches the upstream register, writes
  `chargers:<CC>` hashes + `metadata:sources:<key>` to Redis, and publishes a
  refresh message so the api pods drop their in-memory cache. Live-tier
  countries (CH, FI, BE, DK, IE, PT, GR, FR) run 6-hourly; the rest daily.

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

> Verified here: `helm lint` passes and `helm template` renders all 27
> objects (2 Deployments, 3 Services, 1 StatefulSet, 2 ConfigMaps, 20
> CronJobs) cleanly. **A live `helm install` was not run in this
> environment (no cluster access)** — the steps below are what to execute on
> your cluster.

## Prerequisites on the cluster

1. A Helm 3+ client and `kubectl` with a working context.
2. A **StorageClass** for the Redis PVC (the chart requests 1Gi). Check with
   `kubectl get storageclass`; note the one you want as `default`.
3. **Secrets for the token-gated countries** (see `API_KEYS.md`). Without
   them those countries simply contribute 0 chargers and the rest still
   works — but create them so the data is complete.
4. (For TLS) one of: the cert-manager controller in the cluster (option B,
   in-cluster Let's Encrypt, recommended) or a pre-made TLS secret (option
   A, manual cert) — see "TLS, option A / B" below.

### Create the sync secrets

Each token-gated country reads its credential from an environment variable.
Put them in one k8s Secret and reference it via `sync.envFrom`:

```sh
kubectl create secret generic chargemap-sync-secrets \
  --from-literal=AT_LADESTELLEN_API_KEY="<…>" \
  --from-literal=NO_NOBIL_API_KEY="<…>" \
  --from-literal=DK_ECO_MOVEMENT_TOKEN="<…>" \
  --from-literal=GB_ECO_MOVEMENT_TOKENS='<[{"label":"IONITY","token":"…"},…]>' \
  --from-literal=GB_FASTNED_HEADER_KEY="<…>" \
  --from-literal=GB_FASTNED_HEADER_VALUE="<…>" \
  --from-literal=BE_ECO_MOVEMENT_TOKEN="<…>" \
  --from-literal=GB_OSPREY_USERNAME="<…>" \
  --from-literal=GB_OSPREY_PASSWORD="<…>"
```

That is the complete list: six token-gated countries (AT, NO, DK, BE and the
three UK feeds — Eco-Movement PCPR, Fastned, Osprey). Every other country is
keyless. (Only include the keys you actually have — a missing one leaves that
one source on its last good cache and the rest of the map runs. Never commit
these — the chart references them, the repo does not.)

## Install

Create a values overlay (do not edit the chart's `values.yaml` directly):

```yaml
# deploy/values.yaml
global:
  registry: ghcr.io            # or your mirror
redis:
  persistence:
    storageClass: ""           # your default class, or a name
api:
  image:
    tag: "v0.7.3"
sync:
  image:
    tag: "v0.7.3"
  envFrom:
    - secretRef:
        name: chargemap-sync-secrets
frontend:
  image:
    tag: "v0.7.3"
  service:
    type: ClusterIP            # ← important: expose via Ingress, not LB:80
ingress:
  enabled: true
  className: "nginx"           # your ingress controller
  hosts:
    - host: hpcm.nokius.net
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: chargemap-tls   # a TLS secret with the cert for the host
      hosts: [hpcm.nokius.net]
  annotations:
    # HSTS belongs at the TLS edge (issue-101 M4); this is the standard
    # nginx-ingress annotation for it.
    nginx.ingress.kubernetes.io/force-security-headers: "true"
```

Then:

```sh
# optional: create the TLS secret (or use cert-manager)
kubectl create secret tls chargemap-tls \
  --cert=./hpcm.nokius.net.crt --key=./hpcm.nokius.net.key

helm install chargermap ./charge-map-chart \
  -f deploy/values.yaml \
  -n chargermap --create-namespace
```

Watch it come up:

```sh
kubectl -n chargermap get pods,svc,ingress
kubectl -n chargermap logs deploy/chargermap-charge-map-api   # "API listening on :8080"
kubectl -n chargermap logs -l app.kubernetes.io/name=chargermap-charge-map-redis
# the sync CronJobs run on schedule; force one now to see data flow:
kubectl -n chargermap create job sync-de-now --from=cronjob/chargermap-charge-map-sync-de
```

Smoke-test:

```sh
# through the ingress (TLS):
curl -sI https://hpcm.nokius.net/            | head -3
curl -s  https://hpcm.nokius.net/api/status  | python3 -m json.tool | head
curl -s  https://hpcm.nokius.net/api/chargers | head -c 200; echo
```

`/api/status` should list the sources with `fetchedAt` once at least one sync
job has run; `/api/chargers` should start returning the merged set.

## TLS, option A / B

The chart ships with **no TLS wired in** (`ingress.enabled: false`). Pick
one of two ways to put a certificate on the ingress at deploy time:

### Option A — manual cert, manual renewal

Request the cert wherever it's convenient (your host, `certbot`, the panel
you already use) and import it:

```sh
kubectl create secret tls chargemap-tls \
  --cert=./hpcm.nokius.net.crt --key=./hpcm.nokius.net.key -n chargermap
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
  email: "foss@nokius.net"    # ACME contact (renewal-failure notices)
  ingressClass: "nginx"
  secretName: "chargemap-tls"
ingress:
  enabled: true
  className: "nginx"
  hosts:
    - host: hpcm.nokius.net
      paths:
        - path: /
          pathType: Prefix
  tls:
    - secretName: chargemap-tls   # same name as certManager.secretName
      hosts: [hpcm.nokius.net]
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
curl -sI https://hpcm.nokius.net/ | head -3   # 200, valid cert for the host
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
  ACME contact email — all already in the values overlay, all non-secret.

## First-run notes

- **Data appears after the first sync run.** The CronJobs fire on their
  schedule (daily 03:00 UTC / 6-hourly for live tiers), so a fresh cluster
  shows sample/empty data until the next fire. Force one job per country with
  `kubectl create job <name>-now --from=cronjob/<cronjob>` (as above) to
  populate immediately.
- **Redis is empty at first.** The api serves what Redis holds; nothing there
  = sample markers. That is expected and self-resolves as sync jobs land.
- **The frontend image tag must exist on GHCR** before the pods pull it
  (`ghcr.io/nokius/highpower-chargermap-frontend:<tag>`). If you're testing a
  branch where the frontend job hasn't run, the pods will `ImagePullBackOff`.
- **Redis PVC**: on first deploy the PVC is provisioned from your
  StorageClass. If the class is missing the Redis pod stays `Pending`.

## Upgrade / rollback

```sh
helm upgrade chargermap ./charge-map-chart -f deploy/values.yaml -n chargermap
# to roll back:
helm rollback chargemap -n chargermap
```

Bump the `*.image.tag` values to the new release tag when you cut it. The
`Test` workflow must be green (it pins the `/api/status` contract shared by
the Node and Go shapes) before you tag a release.

## Tear down

```sh
helm uninstall chargemap -n chargermap
kubectl -n chargermap delete pvc --all     # drops the Redis data volume
```

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| frontend pods `ImagePullBackOff` | the `-frontend` image tag isn't on GHCR; build it via CI (merge to main / tag) or build locally and push. |
| api pods crash-loop | check `kubectl logs deploy/chargemap-api`; a bad `REDIS_URL` or a Redis that isn't up yet. |
| `/api/status` has no sources | no sync job has run yet — force one (see above). |
| a country shows 0 chargers | its credential is missing from `chargemap-sync-secrets` (token-gated: AT, NO, DK, BE, GB). Add it. |
| ingress 404 on `/api/*` | the frontend nginx config must proxy `/api/` to the api service — it does by default; confirm the api Service is named `chargemap-api` in the same namespace. |
| TLS warnings / no HSTS | set the ingress `annotations` (see values overlay) or let cert-manager + an ingress controller add them. |

## What this runbook does NOT cover

- Load testing / horizontal scaling beyond the 2 replicas already set.
- A managed Redis (the chart uses a self-hosted StatefulSet; on a managed
  offering you'd set `redis.enabled: false` and point `REDIS_URL` at it).
- Backups of the Redis volume (add a VolumeSnapshot/backup schedule if the
  register cache matters to you — it is regenerable by re-running sync).
