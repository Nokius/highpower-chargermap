# Issue 032 — Two different /api/status shapes behind the same URL (S5)

> **GitHub:** #91 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Severity:** low (maintenance trap — no live bug: the frontend degrades
silently when fields are missing)
**Found:** issue-027 (QA sweep), item S5

The node server returns `{mode, refreshing, fetchedAt, count,
sources{name:{…}}, tiers, version, commit, tag, buildDate, error,
providers}`; the Go API (`api/main.go`) returns `{cacheBuiltAt,
countries[…], sources{CC:{…}}, tiers}`. Any new field the frontend
expects must exist in **both** implementations.

**Fix options:** (a) a shared JSON contract test asserting both shapes
carry the union of fields the frontend reads (the field lists in this
issue as the checklist), or (b) make the Go API mirror the node shape.
Also document which deployment shape serves what (see M4 in issue-027).

## Shipped
Contract test (option a):
* `test/status-contract.mjs` (`npm test`, zero deps, `node --test`) starts the
  Node server on a scratch port and asserts the shared subset the front end
  reads — top-level `sources` + `tiers`; per source `country`/`tier` present
  and non-null, `tier` ∈ tiers, `fetchedAt`/`publishedAt`/`error` present and
  ISO-parseable when set — holds against the live Node shape.
* The same check runs against the documented Go shape (a recorded fixture
  `test/fixtures/status-go.json` of what `api/main.go` emits).
* `api/main.go`: the response body is now built by the pure function
  `buildStatusResponse(meta, sources, cacheBuiltAt)`; `api/status_test.go`
  drives it through the same contract **without a Redis**, so the Go side is
  testable in CI.
* New `.github/workflows/test.yml` runs both tests on PRs and `main`.
* The two-shapes difference is now documented in the README
  ("Deployment shapes" table, see issue-036).
