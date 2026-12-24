# Issue 010 — Power bars out of sync with the slider's default value

> **GitHub:** #69 — mirrors this file (imported 2026-12-24).

**Found:** 2026-12-21, user report ("only one bar is green after page load").

## Root cause

Two sources of truth disagree about the default state:

- **Static HTML** (`index.html`): the slider has `value="2"` (400 kW) but the
  bar layer declares exactly **one** `<div class="bar active">`.
- **JS** (`load()` in `app.js`): `updateActiveBars()` sets bars 0–2 active
  from the slider value — but it only runs **after the charger data has
  loaded** (it is called inside `load()`).

Consequences:

1. On every first paint the card briefly shows 1 green bar for a 400 kW
   setting (flicker before JS runs).
2. If the data fetch fails or is slow/blocked (`/api/chargers` down,
   offline, ad-blocker), `load()` never completes, `updateActiveBars()` never
   runs, and the panel keeps showing the stale one-bar state while the
   header says "400 kW". The static markup is simply wrong for the default
   value.

## Fix

- Static markup now declares the correct default: bars 0–2 active
  (`<div class="bar active">` × 3), matching `value="2"` / 400 kW.
- `updateActiveBars()` also runs **immediately on DOM ready** (before
  `load()`), so the bars always mirror the slider even when the API is
  unreachable.

## Status

Fixed — verified with Playwright: 3 green bars at t=200 ms (no interaction);
with the API blocked the panel still shows 3 bars + the slider value; moving
the slider updates 0–N bars as before.
