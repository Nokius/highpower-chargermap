# Issue 139 — "What's new" dropped its changelog link on the real notes

> **GitHub:** (created with the PR)
> **Status:** done (fixed)
> **Area:** sources page, release notes renderer
> **Date:** 2026-12-25

## Symptom

The "What's new" section on the live sources page rendered the v0.7.6
release notes correctly (right version chip, right lines) but without the
"Full changelog for this version →" footer link — the one line that points
visitors at the matching `CHANGELOG.md` on GitHub.

## Root cause

`public/js/release-notes.js` suppresses the footer link when the rendered
section already mentions the changelog — its guard tested
`bodyDiv.textContent.indexOf("changelog")`. The real v0.7.6 notes end with
the prose "…with a link to the full changelog.", so the word test matched
and the link was dropped. A word is not a link.

## Fix

The guard now tests the raw release body for the file path
(`CHANGELOG.md`) — the only thing that would actually be a duplicate link.
Regression test added: a body that merely *mentions* "changelog" in prose
still gets the tag-pinned link. 117/117 node tests green.
