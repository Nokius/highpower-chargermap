# Issue 063 — Sliding the kW slider drops the country focus and shows all countries

> **GitHub:** #122 — mirrors this file (imported 2026-12-24).

**Area:** Map view engine (country focus × power slider)
**Status:** FIXED (option 1 — slider keeps the scope; box edits still exit it)
**Reported by:** user (2026-12-23)

## Bug

With a country selected (badge click, e.g. Germany — chip
"← Germany · All countries", 1,445 stations at the 400 kW default),
moving the kW slider **deselects the country**: the view falls back to
all countries at the new band (1,445 → 14 stations at 1 MW — 10,692
stations worldwide at 1 MW… precisely the all-countries count).

## Expected behaviour (user)

The country badge is a **scope**; the slider should filter **within**
the country (Germany at 1 MW = 4 stations, chip and list intact), the
same way the slider already refines a CPO focus without dropping it
(issue-043/044).

## Repro (verified live, 2026-12-23)

1. Load the map (default: all CPOs, 400 kW, zoom 5 → country badges).
2. Click the Germany badge → `active:"DE"`, chip "← Germany · All
   countries", count 1445.
3. Slide the kW slider to 1000 → `active:null`, chip hidden,
   count **14** (= all countries at 1 MW; Germany alone would be 4).

## Root cause

`endMapFocus()` (public/js/app.js, bound to `#kw-slider` `input` +
`#cpo-filter` `change`) ends **any** active focus when the input is not
a CPO box. CPO focus is special-cased at the top (`if (wasCpoFocus)
{ if (e.type === "input") return; … }` — the slider keeps a CPO focus,
issue-043). The fall-through for everything else is unconditional:

```js
// Country focus: any list/slider input simply ends it (the user's own
// filters define the normal ladder view from now on).
viewEngine.active = null;
viewEngine.activeType = null;
viewEngine.fallbackEntryBand = null;
viewEngine.sync();
```

The comment cites the issue-039 design ("CPO checkbox / slider input
ends the focus"), but 043/044 later made the **slider** preserve a CPO
focus — the country path was never revisited, so it keeps the old
"any input ends it" rule. The map filter itself already supports the
expected behaviour: `passFor(ch, scope)` applies the country scope plus
the slider band, so keeping `activeType:"country"` across a slider move
would show exactly "chargers in this country at/above the band" with
the correct meta count — no filter logic to change.

## Blast radius / interactions to decide

- **Slider** (the reported case): keeping the focus is a 2-line change
  in the fall-through (skip the clear when `activeType === "country"`
  and `e.type === "input"`). Chip, list, back all stay consistent;
  "back" then flies to the captured overview and hides the chip, as
  today.
- **CPO box edits while a country focus is active** (All / Top 20 /
  rows): these *also* currently end the country focus (same
  fall-through). With a country scope active, "All" would mean "all CPOs
  **in the country**" — a selection, not a focus exit. Deciding what
  box edits do under a country scope is the real design question the
  slider-only fix sidesteps.

## Resolution (user: option 1 for now)

`endMapFocus()` now returns early when `activeType === "country"` and the
event is a slider `input` — the same rule CPO focus already had
(issue-043). The country scope now survives the slider: the band is a
refinement **within** the country (Germany @ 1 MW = its 4 chargers,
chip "← Germany · All countries" stays up). CPO box edits (All / Top 20 /
rows) still exit a country focus, as does "back", a badge re-click or
another country. The full "box edits refine within the scope" model
(option 2) is a possible follow-up once the user has checked option 1.

Verified (Playwright): badge → 1,445 @ 400 kW; slide to 1 MW → **4**
(Germany only), focus + chip kept; back to 400 kW → 1,445; "All" box
edit still exits; badge re-click + "back" still land on the all-countries
overview. Full 041–058 regression: zero FAILs.

1. **Slider only** — slider moves keep the country scope (the reported
   fix); CPO box edits still exit it. Smallest change, matches the
   report.
2. **All filter inputs** — both slider and box edits keep the country
   scope (a country focus becomes a hard scope; only "back" / badge
   re-click / leaving to another country ends it). More consistent, but
   redefines the box-edit semantics and the chip label.

The investigation supports that **neither** is a data bug: the numbers
are right, only the scope handling on slider input is wrong.
