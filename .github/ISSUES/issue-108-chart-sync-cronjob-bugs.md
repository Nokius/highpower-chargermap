# Issue 108 — Chart: per-country sync never worked (five rendering/spec bugs)

> **GitHub:** #175 — mirrors this file (imported 2026-12-24).

**Status:** open (fixes are on dev for the *new* renders; the deployed release
still needs re-verification)
**Priority:** high (blocker for all per-country data refresh)

During the first real Helm deployment (2026-12-24) five separate faults in
`charge-map-chart/` surfaced in sequence. Each passed `helm lint` and
looked correct; together they meant no country sync ever ran.

## The five faults (all fixed on dev, chart 0.3.6–0.3.11)

1. **values.yaml carried Go template strings** (`0648000`).
   `repository: "{{ .Values.global.registry }}/…"` — values files are plain
   data, never evaluated, so the image name rendered as the literal
   template text → `InvalidImageName`.
2. **envFrom in the wrong shape** (`b38091b`). The kustomize string form
   (`- secretRef: name`) was handed to the pod spec, which needs
   `secretRef: {name: …}` → `expected map, got string`.
3. **CronJob range emitted no `---` between countries** (`fe545bb`). All 20
   documents concatenated into one → parsers saw 11 objects; kubectl apply
   of the full render failed with `mapping values are not allowed`.
4. **9 template files lacked trailing newlines** (`fe545bb`). File joins
   glued a last line onto the next document's `---`.
5. **Sync command pointed at the wrong path** (`864579b` + `5adb07e`).
   `/run-sync.sh` → the image has it at `/app/run-sync.sh` (exit 127,
   empty log); then the wrapper's own `node /app/sync-country.js` → the
   module is at `/app/app/sync-country.js` (MODULE_NOT_FOUND). docker-compose
   carried the same path bugs — per-country sync has likely never worked
   there either.

## Still open

- **Verification gate:** add a CI job that renders the chart with a sample
  overlay and (a) parses the result with a real YAML parser asserting 30
  objects / 20 cronjobs, (b) checks every image ref matches
  `^ghcr.io/nokius/[a-z-]+:[A-Za-z0-9.]+$`, (c) checks every sync container
  command path exists in the app image (or at least matches the Dockerfile
  layout). Grep-based object counts would have missed all of 1/3/4.
- **Release:** none of the chart fixes are on `main` (main is at 0.3.5).
  The next release must carry chart 0.3.11 so the published chart is the
  one that deploys.

## Files

`charge-map-chart/values.yaml`, `templates/sync-cronjob.yaml`,
`templates/{api,frontend}-deployment.yaml`, `templates/redis-statefulset.yaml`,
`templates/ingress.yaml`, `templates/nginx-configmap.yaml`,
`templates/{api,frontend}-service.yaml`, `docker-compose.yml`
