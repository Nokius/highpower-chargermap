> **GitHub:** #200
* Status: on dev, pending merge (2026-12-25) — closed when the HDV PR lands
* Area: `public/js/app.js` (viewEngine.passFor, truck view), issue-095 HDV feature

# Issue 129 — HDV filter (truck view) shows ALL sites of mixed HDV operators, not just HDV ones

## Symptom

Found in live QA of the updated HDV beta (2026-12-25). The "Heavy-duty CPO"
(truck icon) filter shows **every** charger of an HDV-oriented CPO, not only
the HDV ones. For a mixed operator that is actively misleading:

- **Uno-X**: 120 sites in the dataset, only 18 HDV-marked — the truck view
  showed all 120 (7-Eleven corner stores and car forecourts included).
- **Q8**: 60 sites, 2 HDV — the truck view showed all 60.
- **St1**: 77 sites, 6 HDV — same.

A truck driver selecting the truck filter expects *only* truck facilities.
This broke the core promise of the filter and was a **showstopper for
bringing the updated beta to live**.

## Root cause

`viewEngine.passFor()` (public/js/app.js) treats `truckFocus` like the
Top-20 view: the strict band rule `c.max_kw >= sliderBand` — a power filter
with no HDV condition. The CPO *set* is correct (`truckOrientedKeys()`);
only the per-site predicate was missing the HDV condition.

All map stages (badges / clusters / discs) and the meta count route through
`passFor`, so fixing that single function fixes the whole view.

## Fix

```js
if (this.topFocus || this.truckFocus) {
  if (this.truckFocus) return this.passes(c) && c.is_truck;
  return c.max_kw >= KW_STEPS[Number(el("kw-slider").value)];
}
```

Truck view now = HDV-marked sites (the full signal stack from the sync:
name/address, operator vehicle-class field, 1 MW MCS cabling, the
mislabel power anomaly, HDV-only CPO tier) ∩ the selected power band.
HDV-only operators (Milence) are unaffected in practice — all their
≥300 kW sites are marked `hdv` by the sync, so their whole fleet passes.

## Verification (live local server, 2026-12-25)

Truck view entered via the filter box; 10 HDV-oriented CPOs, 341 fleet
sites, 79 HDV sites:

- in-band ALL (the old, broken behaviour): **203**
- in-band HDV (the fix): **67**

`npm test`: 94/94 green (incl. the new test/hdv-cpos.test.mjs).

## Note

`c.is_truck` is the client-side flag: `c.hdv_source` when the sync stamped
the full signal stack, else the name/address fallback (pre-stack responses).
Either way the filter and the popup reason line read the same flag, so the
map and the popups stay consistent.
