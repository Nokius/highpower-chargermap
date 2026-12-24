# Issue 030 — Version injection into HTML used raw string concatenation (S3)

> **GitHub:** #89 — mirrors this file (imported 2026-12-24).

**Status:** DONE — resolved by issue-029
**Severity:** low (theoretical: values are maintainer-controlled SemVer + hex hashes today)
**Found:** issue-027 (security & mobile QA sweep), item S3

## The risk (as found)

`app/server.js` `serveStatic()` spliced `versionInfo.version` /
`versionInfo.commit` into every HTML page with template-literal string
concatenation:

```js
`<script>window.APP_VERSION = '${versionInfo.version}'; window.GIT_COMMIT = '${versionInfo.commit}';</script>`
```

Safe only as long as no version/tag/commit value ever contains `'` or
`</script>`. A future tag like `v1.0's` would be HTML/JS injection into
every page served.

## Resolution

Fixed as part of **issue-029** (strict CSP), which made the inline
injection impossible to keep: the injection was removed entirely.

- Nothing read `window.APP_VERSION` / `window.GIT_COMMIT` (verified by grep
  across `public/`).
- The footer version text now comes from the external
  `public/js/version-footer.js`, which reads `version`/`commit`/`buildDate`
  from `/api/status` (already a JSON API — no string splicing).
- The injection's companion cruft in `server.js` went with it: a duplicated
  `import { execSync }` at the top of the file, a dead `GIT_HASH` constant,
  and a second duplicated import at the bottom of the file.

The JSON API path means any future odd character in a version string is
serialized by `JSON.stringify` in the API response — no markup context, no
injection surface.
