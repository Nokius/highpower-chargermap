# Issue 110 — DEPLOY.md runbook: several inaccuracies found during real deploy

> **GitHub:** #177 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (DEPLOY.md)
**Priority:** medium (runbook correctness)

The 2026-12-24 IONOS mk8s deployment surfaced these runbook gaps; each cost
a debugging detour:

1. **IngressClass name.** The runbook's overlay example says
   `className: "nginx" # your ingress controller` without explaining how to
   find the class. mk8s ships a class named `nginx` — but a vanilla
   helm-installed ingress-nginx creates one named `ingress-nginx`; using
   the wrong name gives a silently unclaimed ingress (empty ADDRESS, 404
   on the default backend). Add a "kubectl get ingressclass → use the NAME"
   step and a troubleshooting row for exactly this symptom.
2. **No mention of GHCR package visibility.** "Make the repo public" does
   NOT make the container images public — GHCR package visibility is a
   separate toggle per package (Settings → Packages). The deployer hit
   ErrImagePull twice before finding only one of three packages was
   public. Add a step: verify all three packages are Public (or use the
   pull-secret path) *before* helm install.
3. **Pull-secret section is stale.** The ghcr-pull docker-registry secret is
   documented for the private phase; with public packages it is unneeded and
   a *stale reference to a deleted secret* breaks pulls (kubelet fails the
   whole pull when a referenced secret is missing). Document the no-secret
   default and the "delete the reference if you stop using the secret"
   pairing.
4. **No "recreate the secrets after a namespace recreation" section.** The
   sync secret lives in the chargermap namespace; recreating the ns (or a
   fresh cluster) silently drops it → every sync pod fails with
   CreateContainerConfigError and an EMPTY log. Add a section listing the
   exact secret names + the six env keys each requires (see issue 112 for
   the key-name corrections).
5. **`create job --from=cronjob` naming quirk.** The pod template carries a
   job-name label equal to the cronjob name, so a hand-made job must use
   that exact name (or strip the label). One-liner + note.
6. **Overlay's envFrom example** — already fixed in-repo (b38091b); confirm
   the runbook text shows the corrected shape after that commit.
