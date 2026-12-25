> **GitHub:** #206
* Status: done — implemented 2026-12-25 (sources-page variant; footer sha link dropped)
* Area: `public/sources.html` (generated block), `tools/gen-release-notes.mjs`, `docs/release-notes/`, `public/css/sources.css`, `test/release-notes.test.mjs`

# Issue 135 — Release notes for users: "What's new" section on the sources page

## The two original ideas

1. A popup / affordance in the map app showing the latest improvements of the
   current version.
2. Link the commit sha in the footer (`0.7.5 (4432ef6)`) to the changelog in
   the repo, so users can read what changed.

## Decisions (with the user, 2026-12-25)

1. **No popup, map app untouched.** The sources page is where people already
   go for project info — the notes live there; the map stays a map.
2. **Placement: below "Support the project"** (the user's choice) — keeps the
   data tables up top and the about-the-project block together.
3. **The footer sha link was dropped** — keep the footer 100% untouched; the
   sources page carries everything.

## Implementation

- `docs/release-notes/vX.Y.Z.md` per release: 3–6 plain-language,
  user-facing bullets (`"- "` lines; `**bold**` becomes `<strong>`).
  Deliberate split from `CHANGELOG.md` (dev-oriented: issue numbers,
  internals).
- `tools/gen-release-notes.mjs`: bakes the section between the
  generated-block markers in `sources.html`, keyed off `package.json`'s
  version (`--version vX.Y.Z` previews before the bump is committed).
  No notes file → the section is baked **hidden and empty** (`.rn-hidden`),
  so a missing file can never show an empty section. Idempotent.
- Bullets are HTML-escaped before the bold pass — the notes land verbatim in
  a public file.
- Changelog link is **tag-pinned** (`blob/v0.7.6/CHANGELOG.md`) — exactly
  what that release shipped, not where `main` is heading.
- `test/release-notes.test.mjs` (4 tests, scratch repo via `HPCM_ROOT`):
  bullets + bold + escaping, hidden-empty state, idempotency, committed file
  carries the release state. 100/100 suite.
- QA: Playwright, desktop + mobile — section order, bold rendering,
  tag-pinned link, zero console errors.
- Release checklist (notes file + generator run) added to `DEPLOY.md`.

## Visual QA revision (2026-12-25, after first screenshots)

The first draft tinted the version and the arrow bullets with the Liberapay
yellow — the same yellow as the donate button directly above, so the CTA
color lost its uniqueness and the arrows read listicle-y. Revision:
- version as a quiet **chip** in the app accent green (4.7:1 on panel — AA)
- bullets with the **muted dot** the "Report issues" list already uses
- only interactive text in the page's link blue
- body text 17.8:1; verified at 1280 and 375, zero console errors

Rule of thumb kept: the yellow is reserved for the one thing that wants to
be clicked.
