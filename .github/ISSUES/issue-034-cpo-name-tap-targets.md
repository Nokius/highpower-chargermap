# Issue 034 — CPO name buttons are 17 px tap targets (M2)

> **GitHub:** #93 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Severity:** low (touch ergonomics)
**Found:** issue-027 (QA sweep), item M2

`.cpo-name-btn` measures **17 px** tall (row: 28 px) on iPhone 13 and
Pixel 5 — far below the 44 px touch guideline, and the button is the
control that opens the detail dialog, so users must hit the text
precisely (the row label is not the target).

**Fix:** make the whole row the button (or pad the hit area via
`::before`/padding without moving the visual), keeping the checkbox as a
separate ~44 px target. Verify the dialog opens on row-edge taps in the
Playwright device pass.

## Shipped
In the existing `≤700px` media query: CPO rows get `min-height: 44px` (label
vertical padding zeroed so the name button fills the row), and
`.cpo-name-btn` stretches to the full row height (`align-self: stretch`,
vertically centred) so its own box — not just the 17px text — is the detail
tap target. The rest of the row still toggles the checkbox; desktop keeps the
dense 13px/17px layout (verified: 43px button on 375px, 17px on 1280px).
Playwright: the detail dialog opens on both centre and right-edge taps of the
name button at 375px.
