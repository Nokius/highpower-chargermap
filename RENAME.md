# Renaming the repo: `highpower-chargemap` → `highpower-chargermap`

This documents the one manual step a human does (the rename itself, in the
GitHub UI) and the verification around it. **All code-side reference updates
are already committed on `dev`** (part of the v0.7.3 PR), so the repo contents
are ready — this file is just the runbook for the flip.

## Why it's safe

- **GitHub preserves the old name as a permanent redirect.** After the rename,
  `github.com/Nokius/highpower-chargemap` (web, `git clone`, SSH) all
  301/redirect to `…/highpower-chargermap`. Nothing that points at the old URL
  breaks — it follows the redirect. So there is **no hard deadline** to update
  every link, and existing bookmarks/clones/CI keep working.
- **CI derives the image name automatically.** `build-image.yml` builds
  `ghcr.io/nokius/<${GITHUB_REPOSITORY} | lowercase>…`, so the first build
  *after* the rename pushes images under the **new** name with zero workflow
  edits. (`-api` / `-frontend` suffixes are appended in the same place.)
- The only things that **do not** auto-update are the hardcoded names in
  `docker-compose.yml`, the Helm `values.yaml`, the docs/HTML links, and the
  `package.json` name — and all of those are already updated in this PR.

## What the human does (the flip)

One action, in the GitHub UI:

1. Go to **Settings → (scroll to) Danger Zone → Rename…**.
2. Type **`highpower-chargermap`** in the "Repository name" field.
3. Confirm (it asks for the repo name / password, or your 2FA, to confirm).

That's it. The old name becomes a redirect immediately.

> Keep the **owner** as `Nokius` (unchanged) — only the repo name changes.
> Do **not** transfer ownership or change the account; that's a different,
> non-redirected operation.

## Recommended order (so nothing mismatches)

1. **Rename the repo** (the one manual step above). ✅ **done 2026-12-24** — old name now redirects; local clone re-pointed at the new URL, PR #59 survived intact.
2. **Then merge the v0.7.3 PR (dev → main) and cut the `v0.7.3` tag.**

Why this order: `build-image.yml` builds under whatever `${GITHUB_REPOSITORY}`
is *at the moment of the build*. Builds only fire on a push to `main` or a `v*`
tag. So if you rename **first**, the release build runs with the new name and
produces `nokius/highpower-chargermap…` — which matches the already-updated
`values.yaml` / `docker-compose.yml`. (The in-repo references are updated on
`dev` now; the redirect keeps the old name working in the meantime.) Reversing
the order (merge/tag before the rename) would build one image under the old
name while `values.yaml` already points at the new one — a temporary mismatch
until the next rebuild. So: **rename, then release.**

Already done, listed so you can confirm:
- [x] All in-repo references updated on `dev` (see the commit): `docker-compose.yml`,
      `charge-map-chart/values.yaml` + `Chart.yaml`, `README.md`, `DEPLOY.md`,
      `.github/ISSUE_TEMPLATE/config.yml`, `frontend/Dockerfile`,
      `.gitleaks.toml`, `package.json` / `package-lock.json`,
      `public/sources.html` + `disclaimer.html`, and the `user-agent` in
      `app/providers/tr-epdk.js`.
- [x] Historical files **left untouched on purpose**: `CHANGELOG.md` and the
      `.github/ISSUES/*` notes keep the old name (a log shouldn't be rewritten);
      the redirect makes any old link in them still work.
- [x] Test suite green after the rename; gitleaks config still valid.

## Right after you flip

- [ ] **Merge the v0.7.3 PR + cut the `v0.7.3` tag** (step 2 above). The
      `build-image.yml` run it triggers now builds under the **new** name.
- [ ] **Wait for that `build-image.yml` run** to finish. Confirm in the
      **Packages** tab that a new `highpower-chargermap` package appeared with the
      release tag (e.g. `v0.7.3`), alongside `-api` and `-frontend`.
- [ ] **Confirm the old name still redirects:** open
      `https://github.com/Nokius/highpower-chargemap` in a browser — it should
      land on `…/highpower-chargermap`.
- [ ] **Deploy** (or re-run your `helm upgrade`) so the running stack pulls the
      new-named images. `values.yaml` now says `highpower-chargermap`, so a
      fresh install/upgrade from this PR uses the new name.
- [ ] **Watch the live canary** (`live-canary.yml`) for a green run against
      `hpcm.nokius.net` — that's the real "nothing broke" signal.

## One known wrinkle (optional cleanup, not a break)

- **GHCR packages are keyed by name.** After the rename, builds push to
  `nokius/highpower-chargermap`, but the **old** `nokius/highpower-chargemap`
  package (with its old tags, e.g. `sha-ab7df08`) still exists under the old
  name — the rename does *not* move package tags. Nothing breaks (new deploys
  pull the new name; the old package is just stale), but if you want the old
  package gone, delete it from **Settings → Packages → highpower-chargemap →
  Delete** once you've confirmed the new package serves the release. (This is
  the same `read:packages`-gated cleanup as before — optional.)

## Rollback (if something's wrong)

Rename it back the same way (Settings → Rename → `highpower-chargemap`). The
redirect is symmetric, so the original name redirects to the current one and
vice-versa. Then revert the in-repo name change (it's a normal commit —
`git revert`) and rebuild. Nothing else is coupled to the name.
