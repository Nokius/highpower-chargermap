# Issue 039 — Detail-card "isolate" stat: focus the CPO like a country, with a back chip

**Status:** MOCKUP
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
