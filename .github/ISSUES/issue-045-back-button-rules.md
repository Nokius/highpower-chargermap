# Issue 045 — Back button missing (or mislabelled) for several map interactions

> **GitHub:** #104 — mirrors this file (imported 2026-12-24).

**Status:** DONE — see "Shipped"
**Severity:** medium (consistency — the app hides the only way back, or shows a
nonsensical label, depending on how the view was narrowed)
**Found:** user directive (2026): "QA when the back button is not shown when the
user interacts with the map app … (unless all CPOs are shown there should be a
back button) … verify the back button makes sense in regards to the label."

## Rule

**Unless ALL charge-point operators are shown, the map must show the back
button**, and its **label must make sense** (name the thing being focused and
what "back" returns to).

## QA matrix (1280×900, live `dev`, after 043/044)

| # | Interaction | CPOs shown | Back button | Verdict |
|---|---|---|---|---|
| 1 | baseline (all) | 484/484 | none | OK (all shown) |
| 2 | uncheck "Top 20" | 464/484 | **none** | **GAP** — narrowed, no way back |
| 3 | CPO focus ("N chargers") | 1/484 | "← IONITY · all operators" | OK |
| 4 | single CPO via list | 1/484 | "← IONITY · all operators" | OK |
| 5 | country badge (Germany) | Germany only | "← **DE** · All countries" | **GAP** — label is a raw ISO code, not "Germany" |
| 6 | "strongest" from plain selection | 1/484 on screen | **none** | **GAP** — narrowed, no way back |
| 7 | "strongest" from a CPO focus | 1/484 | "← IONITY · all operators" | OK (044) |
| 8 | slider move during a CPO focus | 1/484 | "← IONITY · all operators" | OK (043) |

## Root causes

1. **Case 2** — `focusCpos(…, fromList=true)` only creates a focus (chip) when
   the selection is a *minority* (`n*2 < total`). Unchecking a large block
   ("Top 20", 20 ops) from "all" leaves 464 shown — above the minority line —
   so no focus, no chip. The gate predates the back-button rule and hides the
   only way back for the common "uncheck a group" interaction.
2. **Case 5** — `setMeta()` builds the country chip label from `this.active`,
   which is the raw ISO code; it never calls `countryName()`. `COUNTRY_NAMES`
   is also missing `CY` (Cyprus), so the Cyprus badge would read "← CY · All
   countries" and the meta line shows the code too.
3. **Case 6** — `showStrongest` hides the chip unless a CPO focus was captured
   into strongest mode (044). Entering strongest from a *plain* selection
   (no prior focus) leaves the chip hidden even though the map now shows one
   CPO's chargers only.

## Spec

- **Any narrowed view shows the back button.** A CPO focus (and therefore its
  chip) is created for every **proper non-empty** selection (`0 < n < total`),
  not only minorities. `n === total` (all shown) → no chip; `n === 0` (all
  cleared) → no chip (nothing selected to return to; the meta reads 0). This
  supersedes issue-042's minority-only gate; the single-careless-uncheck
  concern it addressed is handled better by *having* the chip (it is the
  escape) than by hiding it.
- **Country-focus label uses the country name.** Chip and meta read
  "← **Germany** · All countries", not "← DE". `COUNTRY_NAMES` gains the
  missing codes present in the data (at minimum `CY: "Cyprus"`); any code
  without a name falls back to the code (existing behaviour).
- **Strongest always shows the back button** (with a sensible label). During a
  strongest view the chip reads "← **<CPO>** · all operators" (or "← N
  operators · all operators" when a multi CPO focus was captured into it),
  regardless of whether a focus was captured. Clicking it exits strongest —
  restoring the captured focus when one was, otherwise returning to the full
  view — so there is always a visible way back.

## Verification

Re-run the matrix above (every row except the "all shown" baseline shows a
back button with a sensible label), plus the issue-041/042/043/044 suites.
043's "strongest without focus → chip hidden" expectation flips to "chip
shown" under this issue.

## Shipped

`public/js/app.js`:
- **Country-focus chip names the country, not the ISO code.** `setMeta` no
  longer uses `this.active` directly; a new `scopeLabel(scope)` returns the
  CPO display name (or "N operators" for a multi-focus) for CPO focus and
  `countryName()` for country focus. The meta line uses the same label, so
  "Germany (1445 stations)" is consistent between badge, meta and chip.
  `COUNTRY_NAMES` gains the missing `CY: "Cyprus"` (Cyprus is in the data).
- **The chip is a single source of truth: `setChip()`.** It shows the chip
  whenever the map is narrowed (a CPO focus, a country focus, or a strongest
  view) and hides it only when everything is shown. The strongest branch
  names the place "back" returns TO — the captured focus when one was taken
  into strongest (so a chained "strongest" still points at the first
  capture), else the strongest operator — so the label always matches the
  restore action.
- **Any non-empty proper subset is a focus.** Both gates that decided
  "minority only" (issue-042) became `0 < n < total`: the `focusCpos`
  `fromList` check and `autoFocusFromSelection` in the row/master handlers.
  Unchecking "Top 20" (or a single box) now creates the focus — chip
  "← 464 operators · all operators", list mirror, pre-edit snapshot — so
  there is always a visible way back; "all" and "none" still produce no
  focus.
- **Strongest always shows the chip.** `showStrongest` records the
  pre-strongest view (`strongestFocus.view`) and calls `viewEngine.setChip()`
  (visible, named) instead of hiding it when no focus was captured.
  `clearStrongestFocus`'s no-capture exit flies back to that view and
  re-renders, so the chip re-hides via `setChip` once all operators are shown
  again (no lingering chip over the full view).

Verified (Playwright, 1280px, zero console errors): the 11-case back-button
matrix (all narrowed views show a correctly-labelled chip; only "all shown"
has none — incl. Germany/Cyprus country labels, uncheck-Top-20/one-box
subsets, strongest from plain selection and from a focus), plus the
issue-041 (9), 042 (14), 043 (8), 044 suites. 043's "chip hidden during
strongest" expectations were updated to the 045 spec (chip visible, naming
the restore target).
