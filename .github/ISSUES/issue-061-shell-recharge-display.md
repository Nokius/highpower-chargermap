# Issue 061 — "Shell Recharge" displayed as "Shell"

> **GitHub:** #120 — mirrors this file (imported 2026-12-24).

**Area:** CPO branding (list rows, detail card, back chip)
**Status:** FIXED
**Reported by:** user (2026-07-13): "Shell is styled as Shell Recharge, track it as an issue"

## Problem

The dataset key `shell` (767 chargers, from "Shell Recharge" namespaced by
the first-word normaliser) displayed as **"Shell"** — the bare brand. The
operator behind these stations is **Shell Recharge** (shellrecharge.com),
so the bare name is misleading. Same class of fragment display-name bug
as issues 025/059 and the Powerdot fix in issue 060.

## Fix

The display name of the `shell` key is now **"Shell Recharge"** in
`public/js/cpo-logos.js` (served manifest) and `tools/research/
cpo-top60.json` (generator seed). The data key `shell` is unchanged —
it is the first-word dedup mechanism.

The separate Finnish operator keyed `recharge` (26 stations,
rechargeinfra.com) is **not** touched: it keeps displaying "Recharge",
so both rows are distinct.

## Verification

- List row for `shell` shows "Shell Recharge" with the Shell logo.
- Focusing it names the back chip "← Shell Recharge".
- The FI "Recharge" row is unchanged. Full regression 041–059 passes.
