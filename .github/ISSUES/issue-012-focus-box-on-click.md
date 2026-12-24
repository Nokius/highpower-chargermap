# Issue 012 — Green focus box appears around the whole "Live countries" table after clicking a link

> **GitHub:** #71 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (v0.7.3, `dev`) — verified with Playwright/Chromium:
click on a table link → wrapper `outline-style: none` (no box); Tab to the
link → `:focus-visible` outline present. Same for CPO rows (click → no
outline, hover background kept via `:focus-within`; Tab → row outline via
`:has(input:focus-visible)`). Search input click keeps its border/shadow
highlight.
**Type:** bug / a11y
**Severity:** low–medium (visual; also an a11y anti-pattern)
**Component:** `public/css/style.css`

## Report

On the data-sources page (`/sources.html`), clicking any link in the
"Live countries" table (e.g. *ladestellen.at*) leaves a **green box around
the entire table** after the new tab opens / when returning to the page.
The link itself is correctly un-outlined, but the table is boxed.

## Root cause

Three rules in `style.css` paint focus indicators keyed off `:focus` /
`:focus-within` — states that fire on **plain clicks too**, not only
keyboard focus:

1. `.sources .table-wrapper:focus-within { outline: 2px solid #2f9e44 }`
   — the reported box: *any* click on a link inside the table outlines the
   whole wrapper. No `:focus-visible` guard, so it can never be suppressed.
2. `#panel .cpo-card .filter-list label:focus-within` (and `.cpo-masters
   label:focus-within`) — same bug in the map panel: clicking a CPO
   checkbox/label paints a green outline around the whole row (repro'd on
   Chromium 1440×900).
3. `a:focus, button:focus, input:focus, …` + a separate
   `*:focus` / `*:focus:not(:focus-visible)` pair — the suppression depends
   on the browser's `:focus-visible` heuristic; Safari/iOS keep the ring
   after a tap, so the box persists there too.

## Fix

- **Remove** the `.table-wrapper:focus-within` rule. It adds nothing: each
  link already gets its own `:focus-visible` outline when it has keyboard
  focus (a box *around the table* while a single cell is focused is noise,
  and it can never distinguish click from keyboard).
- **Guard** the two CPO label rules with `:focus-visible`
  (`label:focus-within:not(:focus-visible) { outline: none }`) so a click
  on a CPO checkbox no longer boxes the row, while keyboard navigation
  still shows the row outline.
- **Collapse** the global `:focus` rules: delete the bare `*:focus` outline
  (superseded by `:focus-visible`) and the `a:focus/button:focus/…` block
  (duplicates the `:focus-visible` rules below it — two outlines, the
  green `#2f9e44` one being the one that leaks on click). Keyboard focus
  remains fully visible via the existing `*:focus-visible` rule.

## Verification

Chromium Playwright: after a **click** on a table link / CPO label —
wrapper and labels report `outline-style: none`. After **Tab** to the same
elements — the `:focus-visible` outline is present (keyboard users are not
regressed). Re-run the static-page sweep (issue-006) to confirm no
regression on footer / src-link focus styles.
