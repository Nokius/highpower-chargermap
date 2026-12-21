# Issue 034 — CPO name buttons are 17 px tap targets (M2)

**Status:** OPEN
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
