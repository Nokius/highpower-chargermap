# Issue 032 — Two different /api/status shapes behind the same URL (S5)

**Status:** OPEN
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
