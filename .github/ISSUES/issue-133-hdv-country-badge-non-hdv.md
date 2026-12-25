> **GitHub:** #204
* Status: done — fixed 2026-12-25
* Area: `public/js/app.js` (`passFor` country branch, `focusCountry` bounds, back-chip routing/label, capture-phase box edits)

# Issue 133 — HDV view: country badge shows non-HDV sites

## Repro

Check the Heavy-duty CPO box (143 HDV sites; the Germany badge reads
"20 stations"), then click the **Germany country badge** → the map flies to
Germany and renders **373** German stations (the full ≥400 kW fleet of the
selected operators) while the truck box is still checked and the badge counts
still read HDV. Non-HDV locations shown inside the HDV view.

## Root cause

`passFor()` applied the `is_truck` gate only while `activeType === "cpo"`; its
first line was `if (this.activeType !== "cpo") return this.passes(c)`.
A badge click calls `focusCountry()`, which sets `activeType = "country"` —
the `"country"` path fell through to the plain `passes()` filter
(selection + band only), silently dropping the HDV gate. The fly-to bounds
(`focusCountry` filtered with `this.passes`) had the same hole; the badge
counts were already gated via `passFor`.

## Fix

The HDV gate is a property of the **view**, not of the CPO focus — a country
focus drilled in from the truck view composes with it (the same way the slider
refines a focus, issue-043/063):

1. `passFor`: the non-CPO branch now returns `passes(c) && c.is_truck` when
   `activeType === "country" && truckFocus` — so disc/cluster/badge stages all
   count and draw only HDV sites.
2. `focusCountry`: fly-to bounds computed with `passFor` instead of `passes`
   (the flight now lands on the country's HDV sites).
3. Back chip: from a truck-mode country view, "back" goes **up one level to
   the truck view** (box stays checked), not home — mirroring how the slider
   is a refinement inside the focus. The chip labels it "← Germany ·
   Heavy-duty CPO" (a plain country focus still reads "· All countries").
4. Capture-phase box edits during a truck-mode country focus: **re-checking**
   the truck box re-enters the truck view; any other box edit **leaves** it to
   home with the gate dropped (issue-046 leave-to-home rule) — without this,
   a plain focus drop would leave `truckFocus` armed and the re-derived box
   would re-check itself against a non-HDV map (a contradiction).

Top 20 is unaffected (it constrains only the operator set, which the
selection already carries); plain country focus is byte-identical to before.

## QA (19 checks, Playwright, `?debug` probe)

- truck view (143) → Germany badge → renders **20** (the badge's HDV count),
  meta "20 of 13299 · Germany", every rendered site `is_truck`
- chip "Germany · Heavy-duty CPO"; back → truck view (143, box checked);
  back → home
- uncheck the box while in truck-DE → home, gate fully dropped, no chip
- cross-drill (truck view → Poland badge) → Poland's HDV count, same chip rule
- plain (non-truck) country focus unchanged ("· All countries")
- 96/96 unit tests green
