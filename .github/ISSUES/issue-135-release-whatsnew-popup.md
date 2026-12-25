> **GitHub:** #206
* Status: open — design discussion, no implementation
* Area (proposed): `public/js/version-footer.js`, a new `docs/release-notes/`, CI bake step (same path as `version.json`)

# Issue 135 — Release notes for users: "What's new" affordance + sha → changelog link

## The two ideas

1. A popup / affordance in the map app showing the latest improvements of the
   current version.
2. Link the commit sha in the footer (`0.7.5 (4432ef6)`) to the changelog in
   the repo, so users can read what changed.

## Ground truth

- `version-footer.js` (one script, all five pages) renders the version + short
  sha as **plain text** with a tooltip. No link, no notes anywhere in the app.
- `CHANGELOG.md` exists only in the GitHub repo — invisible from the site.
- No release/announcement mechanism exists; we also don't create GitHub
  Releases today.

## The core tension

This is a utility map: people open it in a hurry to find a charger. A modal
that auto-pops on first load after every deploy greets every returning visitor
with a dialog for content most won't read — and "most won't read" is true for
every version after the first one they care about. That argues for a
**passive affordance**, not a popup:

- **Recommended:** a small "What's new" button next to the version in the
  footer, shown only while `localStorage("hpcmSeenRelease") < currentVersion`.
  One tap opens a light, non-blocking overlay (Esc / × / tap-outside closes;
  the map stays usable); it lists 3–6 *user-facing* bullets plus a link to
  the full changelog.
- Alternative: auto-open once per version (same overlay, non-blocking).
  More reach, roughly 10× the annoyance; easy to switch later since both use
  the same stored-flag logic.

## Content

Curated **per release, for users** (3–5 plain-language bullets), not the raw
`CHANGELOG.md` — that one is developer-oriented (issue numbers, chart
versions, internal mechanics). Proposed source: `docs/release-notes/vX.Y.Z.md`
in the repo, baked into the image at build time by the same CI mechanism that
bakes `version.json`. A release without a notes file hides the button (dev
builds naturally have none).

## The sha deep link (small, independent)

The footer's short sha becomes a link to the changelog **as of that version**
— pinned to the tag, not `main` (which runs ahead of the deployed release):

    https://github.com/Nokius/highpower-chargermap/blob/v0.7.6/CHANGELOG.md

The overlay's "full changelog" link uses the same URL.

## Open decisions

1. Do it at all? Shape: passive footer button (recommended) /
   auto-open-once / dedicated release-notes page?
2. Where the user-facing notes live: repo file baked at build time
   (recommended) / separate page / GitHub Releases?
3. Confirm the tag-pinned changelog URL as the deep link.
