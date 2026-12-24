# Issue 049 — CPO focus back chip disappears when zooming out to the badge tier

> **GitHub:** #108 — mirrors this file (imported 2026-12-24).

**Status:** FIXED
**Severity:** high (breaks the issue-045 rule: "unless ALL operators are
shown, the map must show the back button")
**Found:** user report (2026): "when a CPO is selected and the map gets
zoomed out to badges, the CPO back button is gone."

## Problem

`viewEngine.targetView()` deliberately *discards* the active focus when the
settled zoom is ≤ 4:

```js
if (z <= 4) {
  this.active = null;
  this.activeType = null;
  ...
}
```

Zooming out from a CPO focus (e.g. IONITY, chip "← IONITY · all operators")
to the badge tier therefore wipes `active`/`activeType`, and the back chip
hides — while the CPO list **still shows the CPO selected** (1/484 on, the
rest off) and the meta still reads "84 of 10688 stations". The user is left
in a narrowed view with no way back, exactly the class of bug issue-045
eliminated for every other path.

## Spec

- A CPO focus (and a country focus) **survives zooming out**. At the badge
  tier the map shows the badge view *of the current selection* (the badges
  already respect the filter), and the back chip stays visible with its
  normal label. "Back" flies to the captured overview and restores the list.
- The zoom-out-loses-focus behaviour is removed entirely; the chip is the
  only way (besides editing the list) to clear a focus, consistent with
  issue-045.

## Verification

- Select a CPO (chip up, zoom 5–8 discs) → zoom out to 4, then 3: the chip
  stays ("← IONITY · all operators"), the list stays 1/484, and the badge
  counts reflect the focused CPO.
- issue-045's full back-button matrix still passes; 041–048 suites pass.
