> **GitHub:** #191 — mirrors this file.

# Issue 123 — A committed Go binary (`api/api`) carries an operator build path

* Status: open — hygiene; no public exposure on `main`/`dev`
* Owner: Nokius
* Area: repository hygiene / git history

## Finding

A compiled Go binary, `api/api`, was committed in older history. The build
embeds the operator's local build path (a `/home/<user>/…` string) — personal
information that does not belong in a repository, and a binary that should be
built in CI, not checked in.

Discovered while auditing history for the issue-122 leak; it is a **separate**
finding (see the sibling note below) and was *not* part of that incident.

## Reachability (as of this writing)

- **Not on public `origin/dev` or `origin/main`**, and **absent from the dev
  tip** — it was removed from the working branch, so nothing ships with the
  current code or images.
- Still reachable from older side branches: `fix/ci-image-build-v073` and the
  three `origin/dependabot/*` branches (all private, all stale relative to
  `dev`).

## Recommended resolution

1. Delete the stale remote branches that still carry it
   (`fix/ci-image-build-v073` if it is superseded, and the `dependabot/*`
   branches once their PRs are handled) — this drops the blob from the live
   ref graph.
2. Add `api/api` (and the general `**/*.exe`/binary pattern) to `.gitignore`
   so a local `go build` can never be re-committed.
3. GitHub GCs the now-unreachable object in the background; no force-push of
   `dev`/`main` is required since they never contained it.

## Why it's low severity

The repository is private, the exposed string is a local build path (not a
credential, not a cluster IP), and the blob is not on the two long-lived
publicly-faithful branches. No secret rotation is warranted.

## Sibling

The 2026-12-24 public-hygiene incident (issue-122) exposed the operator's
kubeconfig path in the *same audit*. That one was scrubbed in place and purged
from `dev` history; see the LOCAL ONLY vault copy for the full detail.
