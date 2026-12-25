> **GitHub:** #206
* Status: done — implemented 2026-12-25 (final design: runtime, GitHub Release as source of truth)
* Area: `public/sources.html` + `public/js/release-notes.js` (new), CSP in `nginx.conf` / chart configmap / `app/server.js`, `.github/workflows/build-image.yml` (release creation), `tools/release-notes.mjs` (new, extractor), `CHANGELOG.md` ("For users" convention), `test/release-notes.test.mjs`, `test/ui-smoke.spec.mjs`

# Issue 135 — Release notes for users: "What's new" section on the sources page

## The two original ideas

1. A popup / affordance in the map app showing the latest improvements of the
   current version.
2. Link the commit sha in the footer (`0.7.5 (4432ef6)`) to the changelog in
   the repo, so users can read what changed.

## Decisions (with the user, 2026-12-25)

1. **No popup, map app untouched.** The sources page is where people already
   go for project info — the notes live there; the map stays a map.
2. **Placement: below "Support the project."**
3. **The footer sha link was dropped** — footer 100% untouched.
4. **No second notes file.** A separate `docs/release-notes/vX.Y.Z.md` was
   the first implementation and got rejected as duplication: it says the
   same thing as the changelog in other words, and duplications drift. The
   industry answer is that the **GitHub Release is the notes** — so it
   became the single source of truth.
5. **Runtime, not build-time.** The page fetches the release body of the
   deployed version from the GitHub API when it loads. The per-release
   action is exactly the `gh release create` the release process already
   performs — no repo file, no generator run, no rebuild ordering.

## Implementation

- **Convention:** each release section in `CHANGELOG.md` carries a
  **"For users" subsection** (last in the section) — 3–6 plain-language,
  user-facing bullets, no issue numbers. That IS the user-facing content;
  nothing else carries it.
- **`tools/release-notes.mjs <version|unreleased>`** extracts the body from
  the right section (runs to the next `###`/`##` heading — a dev subsection
  placed after "For users" can't leak in). Tested: 0.7.5 → its line,
  unreleased → the 5 bullets, missing version / missing subsection → exit 1.
- **`build-image.yml` → `create-release` job** (tag pushes only, independent
  of the image jobs): extracts with the tool and runs
  `gh release create <tag> --title <version> --notes-file release-notes.md`.
  No "For users" lines → warning, no release, images still ship, the
  section simply stays hidden.
- **`public/js/release-notes.js`** (fetched at page load, `sources.html`
  only): version from `/api/status` → `/version.json`; fetches the release
  for that version; renders **markdown-lite** (`**bold**`, `*italic*`,
  `` `code` ``, `[text](url)`, "- " bullets) into a single list. Every
  fragment is built via `textContent`/`setAttribute` — no innerHTML; link
  hrefs are **whitelisted to github.com** (full URLs, `/owner/repo/…`
  paths; `..`, external, `javascript:` dropped to plain text). Empty body /
  404 / network / no version → the section keeps `.rn-hidden`.
- **CSP:** `connect-src 'self' https://api.github.com` in nginx.conf, the
  chart configmap and the dev server (three copies, kept in sync with a
  comment) — the only new network surface.
- **Tests:** `test/release-notes.test.mjs` (11: extraction incl. failure
  paths; href whitelist incl. traversal attempts; token parsing; DOM
  rendering with a stub — chip, strong, noopener, tag-pinned changelog
  link, empty body refused) + 2 Playwright tests in `ui-smoke` (mocked
  API: rendered with version chip; 404 and network-failure → hidden, page
  unaffected). 111/111 green.
- **QA:** mocked-runtime desktop render verified (chip, bold leads, clean
  list, "changelog" mention in the body suppresses the redundant footer
  link); zero console errors on a successful fetch.
- Visual language (QA pass): version chip in the app accent (4.7:1, AA);
  muted-dot bullets like the "Report issues" list; link blue for
  interactive text; the yellow is reserved for the Liberapay CTA.

## What died on the way here

- The first draft's yellow arrows + yellow version → replaced (see above).
- `docs/release-notes/vX.Y.Z.md` + `tools/gen-release-notes.mjs` (baked
  block) → deleted: duplication, two writing moments, a second file to
  remember. Replaced by the "For users" subsection + Release + runtime
  fetch.

## Release tooling (2026-12-25)

The per-release action is exactly the writing moment the flow already
performs, wrapped in two scripts (see DEPLOY.md "Releasing"):

- `scripts/release-prepare.sh <ver> [desc]` — on dev, with the release
  section finished. Verifies the "For users" notes first (and previews
  them), runs the full test gate, and only then closes Unreleased as
  [ver] (content stays with its section), bumps package.json/lock/
  values.yaml image tags/Chart.yaml + the local deploy overlay, commits.
  A missing-notes failure exits before touching anything (clean tree).
- `scripts/release-ship.sh <ver>` — after the PR merged to main. Tags the
  merged commit, waits for the three GHCR images, ensures the GitHub
  Release exists (creating it from the tagged tree if the workflow
  didn't), verifies the body is non-empty, syncs dev back to main, then
  pre-flight + helm upgrade + rollout check. A failure at any step leaves
  the previous version running.
- `node tools/release-notes.mjs <ver|unreleased>` previews exactly what
  the release (and the sources page) will show.

Both scripts were validated end-to-end in a stubbed simulation (real git
remote, stubbed gh/curl/kubectl/helm): the prepare success + clean-failure
paths, and the full ship lifecycle — tag → images → release body captured
byte-for-byte equal to the For-users lines → deploy.
