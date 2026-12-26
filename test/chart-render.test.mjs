#!/usr/bin/env node
// chart-render.test.mjs — render the Helm chart with a real YAML parser and
// assert the manifest is actually deployable (issue-108, verification gate).
//
// What this catches that `helm lint` + grep cannot:
//   * CronJobs concatenated without `---` document separators (a parse sees
//     far fewer objects than the template emits) — the 2026-12-24 deploy bug.
//   * Image refs that are not valid `registry/name:tag` (e.g. a Go template
//     string left in values.yaml, or a missing-registry join) → InvalidImageName.
//   * A container `command` whose entrypoint path does not exist in the built
//     image (e.g. `node /app/sync-country.js` when the file is at
//     /app/app/sync-country.js) → instant exit-127 with an empty log.
//
// Requires the `helm` binary on PATH (CI installs it). Hermetic: `helm
// template` needs no cluster. Run with:  npm run test:chart

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import assert from "node:assert/strict";

const require = createRequire(import.meta.url);
const yaml = require("js-yaml"); // CJS — createRequire is the stable interop

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const chart = resolve(root, "charge-map-chart");

function render() {
  return execFileSync("helm", ["template", "chargermap", chart, "-n", "chargermap"], {
    encoding: "utf8",
    maxBuffer: 10 ** 7,
  });
}

test("chart renders and every document parses", () => {
  const raw = render();
  const docs = [...yaml.loadAll(raw)].filter((d) => d && typeof d === "object");
  // 2 Deployments, 3 Services, 1 StatefulSet, 2 ConfigMaps, 20 CronJobs,
  // 1 Ingress, 1 Certificate, 1 Issuer = 31 (cert-manager objects present
  // because the gate renders with them on; the count must stay >20).
  assert.ok(docs.length >= 20, `expected >=20 objects, parsed ${docs.length} — a document is malformed or missing its --- separator`);
  const kinds = new Map();
  for (const d of docs) kinds.set(d.kind, (kinds.get(d.kind) || 0) + 1);
  assert.equal(kinds.get("CronJob"), 20, `expected 20 CronJobs, found ${kinds.get("CronJob")}`);
  assert.equal(kinds.get("Deployment"), 2, `expected 2 Deployments, found ${kinds.get("Deployment")}`);
});

test("every sync CronJob pins timeZone: UTC (issue-136)", () => {
  const docs = [...yaml.loadAll(render())].filter((d) => d && typeof d === "object");
  const cronjobs = docs.filter((d) => d.kind === "CronJob");
  assert.equal(cronjobs.length, 20);
  for (const c of cronjobs) {
    assert.equal(c.spec.timeZone, "UTC", `${c.metadata.name} missing timeZone: UTC`);
  }
});

test("no sync CronJob pod template carries a job-name label (issue-151)", () => {
  // Kubernetes v1.36+ validates that the pod template's `job-name` label equals
  // the Job's FULL name (which the cron controller derives as name + a
  // schedule-hash suffix, e.g. …-sync-at-29970900). A static label can never
  // satisfy that, so every job creation is rejected (FailedCreate) and the
  // data goes silently stale — the 2026-12-26 outage. The template must simply
  // not set the label; the Job API adds its own managed labels.
  const docs = [...yaml.loadAll(render())].filter((d) => d && typeof d === "object");
  const cronjobs = docs.filter((d) => d.kind === "CronJob");
  assert.equal(cronjobs.length, 20);
  for (const c of cronjobs) {
    const labels = c.spec.jobTemplate.spec.template.metadata?.labels || {};
    assert.equal(labels["job-name"], undefined,
      `${c.metadata.name} sets job-name in its pod template — a static value can't match the suffixed Job name, so every run is rejected on k8s v1.36+`);
  }
});

test("every image ref is a valid registry/name:tag", () => {
  const docs = [...yaml.loadAll(render())].filter((d) => d && typeof d === "object");
  const images = [];
  const walk = (o) => {
    if (!o || typeof o !== "object") return;
    if (typeof o.image === "string") images.push(o.image);
    for (const v of Object.values(o)) walk(v);
  };
  for (const d of docs) walk(d);
  assert.ok(images.length >= 3, `expected >=3 image refs, found ${images.length}`);
  // A Go template string ({{ … }}), a bare name with no tag, or an unresolvable
  // registry all fail here. Allow the public redis ref (no registry host).
  const valid = /^([a-z0-9.-]+\/)?[a-z0-9._\/-]+:[A-Za-z0-9][A-Za-z0-9._-]*$/;
  for (const img of images) {
    assert.equal(img.includes("{{"), false, `image ref is an unrendered Go template: ${img}`);
    assert.match(img, valid, `invalid image ref (want registry/name:tag): ${img}`);
  }
});

test("every image-consuming pod spec carries imagePullSecrets when configured", () => {
  // Regression guard (issue-127): the api and frontend Deployments used to
  // omit imagePullSecrets entirely, so their kubelets pulled the (private)
  // images anonymously and died with 403 mid-rollout. When the value IS
  // configured — as in every real deploy overlay — every pod that pulls a
  // built image must carry it. Render with the secret set and check all
  // four consumers: 2 Deployments (api, frontend), 1 StatefulSet (redis),
  // 20 CronJobs (sync).
  const raw = execFileSync(
    "helm",
    ["template", "chargermap", chart, "-n", "chargermap", "--set", "global.imagePullSecrets[0].name=ghcr-pull"],
    { encoding: "utf8", maxBuffer: 10 ** 7 },
  );
  const docs = [...yaml.loadAll(raw)].filter((d) => d && typeof d === "object");
  const podSpecs = [];
  for (const d of docs) {
    if (d.kind === "Deployment" || d.kind === "StatefulSet") {
      podSpecs.push([d.metadata.name, d.spec.template.spec]);
    } else if (d.kind === "CronJob") {
      podSpecs.push([d.metadata.name, d.spec.jobTemplate.spec.template.spec]);
    }
  }
  assert.equal(podSpecs.length, 23, `expected 23 image-consuming pod specs, found ${podSpecs.length}`);
  for (const [name, spec] of podSpecs) {
    const ips = spec.imagePullSecrets;
    assert.ok(Array.isArray(ips) && ips.some((s) => s.name === "ghcr-pull"),
      `pod spec of ${name} lacks the configured imagePullSecrets — its image pulls anonymously and fails on private packages`);
  }
});

test("sync container entrypoints exist in the image layout", () => {
  const docs = [...yaml.loadAll(render())].filter((d) => d && typeof d === "object");
  // The app image uses WORKDIR /app and COPY app ./app, so a relative path
  // in the pod command (e.g. "app/sync-country.js") resolves to a file that
  // must exist at that path in the repo. Absolute paths resolve under /app.
  const cjs = docs.filter((d) => d.kind === "CronJob");
  assert.equal(cjs.length, 20);
  for (const cj of cjs) {
    const spec = cj.spec.jobTemplate.spec.template.spec;
    for (const c of spec.containers || []) {
      const cmd = c.command;
      if (!Array.isArray(cmd)) continue;
      for (const arg of cmd) {
        if (typeof arg !== "string") continue;
        if (/\.[cm]?js$/.test(arg) || arg.endsWith(".sh")) {
          // Absolute paths live under the image's WORKDIR /app, so /app/app/x
          // maps to app/x in the repo; relative paths are already repo paths.
          const repoPath = resolve(root, arg.replace(/^\/app\//, ""));
          assert.ok(existsSync(repoPath), `entrypoint ${arg} not found in the image (checked ${repoPath})`);
        }
      }
    }
  }
});
