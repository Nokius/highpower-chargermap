# Issue 095 — Mark truck-only CPOs with a truck icon (enhancement)

**Status:** OPEN — enhancement (not started)
**Source:** user idea (2026-12-23): "mark some CPO as Truck only by showing a
mdi:truck, similar to what we do with mdi:ev-station"

## Idea

Some high-power sites are truck pads, and a few operators could be
truck-focused. Nothing in the UI signals that a marker is a truck pad or an
operator is truck-only — e.g. the Q8 rows in the filter give no hint that two
of those seven chargers sit at truck facilities.

## Honest state of the data (checked 2026-12-23)

Searched all 12,329 chargers' names for truck vocabulary (truck / LKW / Lastbil
/ Lasten / Lastwagen / Transporter). **73 chargers** match, across 15 CPOs. The
truck signal is **per station** (it's in the site name), not a field the sources
expose. Shares of each affected CPO's in-dataset fleet:

| CPO | truck / total | share | country |
|---|---|---|---|
| Milence | 12 / 28 | **43 %** | NL |
| EVN | 12 / 34 | **35 %** | AT |
| Q8 | 2 / 7 | 29 % | DK |
| PowerUp | 2 / 11 | 18 % | CH |
| Uno-X | 18 / 120 | 15 % | NO |
| E-Flux | 7 / 83 | 8 % | NL |
| St1, Neste, TotalEnergies, Vattenfall, … | 1–3 each | ≤ 4 % | — |

So it's a **gradient, not a switch**: **Milence** (a Dutch truck-charging
specialist) and **EVN** run a large share of truck pads; Uno-X has the most
truck sites in absolute terms (18) but they're a minority of its big fleet;
Q8's two "Q8 Truck …" pads are under a third. No CPO is 100 % truck at the
≥300 kW tier (the only 100 % cases, enerjump/eponet, are single chargers — not
reliable), and the sources give no vehicle-class field, so "truck-only" can
only be *inferred* from site names. The right unit is therefore **the share**,
not a binary flag.

## Proposed design (to refine before implementing, mockup-first)

- **Icon**: `mdi:truck` as an inlined static SVG path (a `TRUCK_ICON_SVG`
  next to `EV_ICON_SVG` in app.js — same CSP pattern as the ev-station icon,
  issue-009).
- **Detection** (data-driven, re-evaluated each sync): a charger is a truck
  pad when its name matches a per-language truck vocabulary list
  (en "truck", de "lkw/lasten/lastwagen", dk "lastbil", …). A CPO's truck
  **share** = truck pads / its in-dataset chargers.
- **Display rule** (the threshold question): show the truck glyph only where
  the share is meaningful — candidates: **Milence 43 %**, **EVN 35 %**,
  **Q8 29 %**. A floor around **≥25 %** flags Milence/EVN/Q8 and excludes the
  long tail; a CPO could also hand-assert `truck: true` to override.
  Alternatively, drop the binary and show the **share** where it's non-trivial
  ("18 of 120 truck pads"), which is honest for mixed fleets like Uno-X.
- **Where the icon shows**:
  1. **CPO filter row** — small truck glyph beside the name for truck-heavy
     operators (styled like the muted "top" chip).
  2. **CPO detail card** — a "N truck pads" stat cell (honest even for mixed
     fleets).
  3. **Map marker / popup** — optional; a truck pad could carry the glyph in
     its popup line. Keep the discs clean unless the user wants it.
- **Manifest flag** stays as an override for CPOs the data can't decide.

## Open questions

1. **Binary flag vs share display** — flag CPOs above a threshold (≥25 % →
   Milence/EVN/Q8) vs show the raw share where it's non-trivial (covers mixed
   fleets like Uno-X honestly).
2. **Which CPOs qualify** and at what threshold — the data supports Milence
   (43 %), EVN (35 %), Q8 (29 %); the rest are under 18 %.
3. **Which UI surfaces** get the icon (filter row / detail card / popup / discs).
4. **Name-matching reliability** — the detection rides on site names; a source
   exposing a real vehicle-class field would make this exact (and is the long-
   term fix).

## Not done yet

No code. This is a tracked enhancement; decide the open questions, then
implement mockup-first per the usual workflow.
