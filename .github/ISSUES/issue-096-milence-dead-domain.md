# Issue 096 — Milence's website was a dead domain (milence.fr)

> **GitHub:** #158 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23)
**Source:** user report ("CPO milence has following url milence.com, it's wrong in our set")

## Problem

The CPO manifest carried `milence.fr` for Milence — a domain that does not
resolve. The live site is **milence.com** ("Charging the future of road
transport — Milence", which also matches the truck-heavy fleet profile).

## Fix

- `cpo-logos.js`: `domain: "milence.fr"` → `"milence.com"` (the detail card
  and every link resolve through the manifest, so both update at once).
- Mirrored in `tools/research/cpo-top60.json` (issue-022 convention: hand-
  mirror, don't re-run the generator) with a note that .fr does not resolve.
- Verified the shipped logo against milence.com's current favicon — identical
  mark, so no logo change was needed.

Verified in Chromium: the Milence card links https://milence.com/.
