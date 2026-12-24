# Issue 039 — Detail-card "isolate" stat: focus the CPO like a country, with a back chip

> **GitHub:** #98 — mirrors this file (imported 2026-12-24).

**Status:** DONE — ported into `public/js/app.js` (see "Shipped")
**Severity:** UX (consistency)
**Found:** user request after issue-038

## Problem

`isolateCpo()` (the "N chargers in this dataset" stat card in the CPO
detail card) works by **mutating the CPO filter list** — it unchecks every
other operator, resets the slider, and fits the bounds. That is a filter
action wearing a focus costume, and there is **no way back** except manually
re-checking "All". The country badges already do this better: click → the
map scopes to that country, the filter list is untouched, and the **back
chip** restores the captured overview.

## Spec (previous function is replaced)

- `isolateCpo()` is **replaced**, not extended. The stat card becomes
  **`focusCpo(cpo)`** on the `viewEngine`, symmetric with `focusCountry(cc)`:
  - The map shows **only this CPO's discs** (at the current slider band;
    other operators' discs and any country focus are hidden).
  - `flyToBounds` to the CPO's footprint (maxZoom 8), exactly like a badge
    click.
  - **No mutation of the CPO filter list or the slider** — the panel stays
    as the user left it; the map is just focused.
  - Meta line: `N of M stations · <CPO name>`.
  - The existing **back chip** appears (it is shared with country focus):
    label `← <CPO> · all operators`. Clicking it clears the focus and
    flies back to the captured overview — restoring the exact previous view
    (checkboxes and slider were never touched, so there is nothing else to
    restore).
- CPO focus and country focus are **mutually exclusive**: entering one
  clears the other (one back chip, one scope).
- Any **filter interaction ends the focus** (same rule the "strongest" mode
  already follows): a CPO checkbox/master click or a slider change clears
  the focus, and the normal zoom-ladder view takes over.
- Zooming out to ≤4 while focused drops the focus back to badges (same
  escape hatch as country focus).
- The detail card itself **closes** on the stat click (the backdrop would
  otherwise dim the focused map).
- The "strongest" stat card is **unchanged** — it keeps its own
  threshold/ring/popup behavior.

## Constraints

- CSP unchanged (class-based DOM, `escapeHtml` everywhere, no inline
  styles beyond the existing display toggle on the chip).
- The back chip is the single shared mechanism — no second button added.
- Mockup first (`/tmp/mockup`, variant `g`, over the real app), verify
  desktop + mobile, then port into `public/js/app.js`.

## Mockup results (variant `g`, `variants/isolate.js`)

Verified desktop 1280 + iPhone 13 390, full session, no console/page errors
(the one 404 is the mockup root's missing `favicon.ico` — a mockup-server
artifact, also present on the real app):
- **Focus:** "N chargers" stat → only that CPO's discs, meta `23 of 10678 ·
  Tesla`, back chip `← Tesla · all operators`. **CPO filter list + slider
  untouched** (All still checked), so back chip fully restores the overview.
- **Back:** returns to the captured overview (zoom 5 badges, 2921 stations).
- **Filter ends focus:** a CPO checkbox click clears the focus; the ladder
  takes over with the user's own filters. Same for a slider change.
- **Mutual exclusion:** CPO focus over an active country focus swaps to the
  CPO (one back chip, one scope).
- **Zoom out ≤4** while focused drops back to the badges overview.

## Design note — a real bug the mockup surfaced

The old `destZoom` (set to steer the ladder decision mid-flight) was **never
reset**, so once set it pinned `targetView()` to the destination zoom forever.
Two consequences: (a) the existing "zoom out to ≤4 drops the focus" rule was
unreachable, and (b) a wide CPO's `fitBounds` can land at zoom 4, which
`targetView()` then read as "badges" — so a Tesla focus died the instant the
flight started. Fix: make the destination **flight-scoped** (`flight` flag,
cleared on `zoomend`/`moveend`/a 1.2 s fallback) and clamp wide CPOs to the
discs floor (zoom 6) exactly as country focus clamps up. This fix belongs in
the production `viewEngine` too (country focus has the same latent bug).

## Shipped

`isolateCpo` now simply closes the detail card and calls the new
`viewEngine.focusCpo(cpo)` — the old body (filter unchecking, slider reset,
fitBounds+clamp) is deleted. The engine gains `activeType`
("country"|"cpo") so the two focuses are mutually exclusive and share the one
back chip; `showDiscs` scopes by it, `setMeta` labels it (`"← Tesla · all
operators"`, display names in meta + chip). Any CPO checkbox / slider
interaction ends the focus (`endMapFocus`, bound once); "strongest" mode
drops an active focus and hides the chip; a data refresh resets the state.

Also fixed the stale-`destZoom` bug the mockup surfaced (see design note):
the destination now only steers the view decision **while a fly is in
flight** (`flight` flag via `beginFlight()`, cleared on `zoomend`/`moveend`/
a 1.2 s fallback), and wide CPOs are clamped to the discs floor (zoom 6).
Country focus and the back chip use the same mechanism — its "zoom out drops
the focus" rule now works, and a Tesla focus no longer dies at zoom 4.

Verified in the real app (desktop 1280 + iPhone 13 390): focus shows only
the CPO's discs with the correct label and an untouched filter list, back
restores the overview, filter/slider interactions end the focus, country and
CPO focus exclude each other, zoom-out drops to badges, and "strongest" mode
coexists cleanly. Zero console/page/CSP errors.
