> **GitHub:** #194 — mirrors this file.

# Issue 126 — CI helm-render gate broken: the "latest" Helm release no longer ships binaries as assets

* Status: resolved (fix on dev; the gate goes green on the next CI run)
* Owner: Nokius
* Area: `.github/workflows/test.yml` (CI)

## Symptom

PR #183 could not merge: the `helm-render` job failed at **Install Helm** —
before any of our code ran. Every PR since was red in the same place.

## Root cause

The install step scraped the GitHub releases API for `helm/helm`
`releases/latest` and filtered assets ending in `-linux-amd64.tar.gz`.
Helm v4 (now what `/releases/latest` resolves to) publishes **only
signature files** (`.asc`, `.sha256`) as release assets — the binary
tarballs moved to `get.helm.sh`. The filter therefore matched nothing,
`$HELM_TGZ` came out empty, and `curl` failed with "blank argument where
content is expected". An upstream change to Helm's release layout broke a
CI step that implicitly depended on it. (The old GitHub tarballs also used a
different archive layout — top-level `helm/` — than get.helm.sh's
`linux-amd64/`.)

Not a chart defect: the chart renders fine — locally the gate is green on
the same commit.

## Fix

`test.yml` now pins a known-good version and pulls it from the official
binary mirror, with the archive path explicit:

- `curl -sL https://get.helm.sh/helm-v3.21.0-linux-amd64.tar.gz`
- extract `linux-amd64/helm`, move to `/usr/local/bin`
- no more `/releases/latest` scraping, no python one-liner

Pinning keeps the gate reproducible (a future upstream layout change can't
silently re-break it, and a version bump is a deliberate, reviewable edit).
Verified against the actual v3.21.0 binary: the render gate passes 3/3.

## Verification

* `npm run test:chart` with helm v3.21.0 (the pinned binary) → 3/3.
* Next CI run on `dev`: `helm-render` green.

## Close conditions

* The `helm-render` job passes on the next run of `test.yml`.
