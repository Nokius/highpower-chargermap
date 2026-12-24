# Issue 007 — Header meta: missing space between count and "of N stations"

> **GitHub:** #66 — mirrors this file (imported 2026-12-24).

**Found:** 2026-12-20, Playwright deep QA of v0.7.3-dev (desktop + mobile).

## Symptom

The header meta pill renders the station counter as one run of text with no
word spacing:

```
2920of 10671 stations
```

The `.count` and `.of` spans sit adjacent in the DOM
(`<span class="count">2920</span><span class="of">of …</span>`), and the
flex `gap` on `.meta` is too subtle to read as a word separator in context.

## Fix

Leading space inside the `.of` span in `public/js/app.js` (`updateMeta`):
`<span class="of"> of ${allChargers.length} stations</span>`.

## Status

Fixed — see PR #59 (commit after QA run). Verified: `2920 of 10671 stations`
at 1440/1024/800/700/375/320 px, no overflow at any width.
