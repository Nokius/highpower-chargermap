# Issue 095 — Truck orientation: truck pads marked, truck-heavy CPOs chipped

> **GitHub:** #157 — mirrors this file (imported 2026-12-24).

**Status:** Phase 1 DONE (2026-12-23) — Phase 2 (walk every CPO/source for
truck orientation) tracked below, still open
**Source:** user idea (2026-12-23): "mark some CPO as Truck only by showing a
mdi:truck, similar to what we do with mdi:ev-station"

## Data basis (checked 2026-12-23, 12,329 chargers)

The sources flag trucks only in the **site name** ("Milence Truck Charging
Station …", "AGROLA … LKW", "Vattenfall - Lastbil - …"); no feed exposes a
vehicle class. **73 chargers** carry truck vocabulary, across 15 CPOs:

| CPO | truck / total | share | country |
|---|---|---|---|
| Milence | 12 / 28 | **43 %** | NL |
| EVN | 12 / 34 | **35 %** | AT |
| Q8 | 2 / 7 | 29 %* | DK |
| PowerUp | 2 / 11 | 18 % | CH |
| Uno-X | 18 / 120 | 15 % | NO |
| E-Flux | 7 / 83 | 8 % | NL |
| St1, Neste, TotalEnergies, Vattenfall, … | 1–3 each | ≤ 4 % | — |

\* counted under `q8` + `q8h` keys; the issue-093 alias merges them at the
next sync.

## Phase 1 — implemented (2026-12-23, commit on dev)

Client-side and data-driven — no source/schema change, so every sync keeps
working and the 24 h silent refresh updates the marks:

- **Detection**: `TRUCK_NAME_RE` in app.js (`truck|lkw|lastbil|lasten|lastwagen|
  transporter`, word-boundary, case-insensitive). `refreshTruckStats()` runs
  after every `/api/chargers` load, tags each charger `is_truck` and builds
  the per-CPO `{truck, total}` share. **Tested**: `test/truck-detect.test.mjs`
  reads the *shipped* regex out of app.js and pins the known truck and
  non-truck names (39 tests pass).
- **The 73 truck pads**: their map popup shows a neutral `truck pad` pill
  (inlined truck glyph + label) beside the status pill — verified on a
  live "Milence Truck Charging Station Saint-Witz".
- **Truck-oriented CPOs**: a truck-glyph chip on the filter row when
  **≥2 truck pads AND ≥25 %** of the CPO's in-dataset ≥300 kW chargers are
  truck pads → currently **EVN (12/34)** and **Milence (12/28)**. The chip's
  tooltip reads "CPO for heavy-duty transport — 12 of 34 chargers in this
  dataset are truck pads (site names)". Q8 crosses the threshold once the
  `q8h→q8` alias lands. Deliberately NOT flagged: Uno-X (15 %), E-Flux
  (8 %), the ≤4 % tail, and the single-charger 100 % cases (enerjump,
  eponet) — noise.
- **Detail card**: a truck-oriented CPO's stat reads **"CPO for
  heavy-duty transport"** — with no share in the card (the exact count lives
  in the filter-row chip's tooltip); any other CPO with truck sites keeps the
  plain count ("18 truck pads / of 120 in this dataset"), so mixed fleets
  stay honest. For a top-20 CPO the stat spans the grid full-width (avoids a
  lone 5th cell).
- **Override**: a CPO can hand-assert `truck: true` in the manifest if the
  name-derived share understates it.

## Phase 2 — open: go through ALL CPOs / sources for truck orientation

Name matching finds only truck pads that announce themselves. Remaining work,
in suggested order:

1. **Per-country vocabulary pass** — extend `TRUCK_NAME_RE` where feeds use
   words the current list misses: BE "vrachtwagen", NL "vrachtwagen" (note
   "E-Truck" already matches via "truck"), NO "lastbil" alone ("Lading Truck"
   matches today), AT/DE "Nutzfahrzeug", FI "kuorma-"/"kuorma-auto" (the two
   Neste pads say "TRUCK" already), PT "caminhão", ES "camión", IT "camion/
   TIR", PL "ciężarówka", GR "φορτηγώνιο", TR "kamyon". Verify each against
   the actual station names before adding — the word-boundary keeps
   "transport"/"transporter" safe either way.
2. **Location-context pass** (the manual one the user asked to track): motorway
   rest areas, distribution parks and truck stops that don't tag themselves in
   the name. Start with the live countries holding the most ≥300 kW chargers
   (DE 5,748, FR 1,937, NO 811, AT 818, NL 457), because that's where missed
   truck pads are most numerous.
3. **Source-level vehicle class** — prefer a feed field over name guessing
   where one exists: OCPI 2.2 `evse` attributes (`category`, allowed vehicle
   types), DATEX II equipment/vehicle constraints, AEGI entrance constraints.
   Where a provider exposes it, map it to `is_truck` in that provider.
4. **Re-derive the share table** after each new country ships; revisit
   `TRUCK_ORIENTED_MIN_SHARE` / `TRUCK_ORIENTED_MIN_COUNT` if the picture
   changes (they're module constants at the top of the detection block).

## Decisions taken (from the original sketch)

- **Share-aware display, not a binary**: chip for the strongly oriented
  (≥25 %), raw "N of M" stat in the detail card for everyone else.
- **Surfaces**: filter-row chip + **Heavy-duty CPO master box** + detail-card stat +
  popup pill. The map discs themselves stay clean (the icon on every truck
  disc would clutter the overview); the popup pill is where the driver
  actually needs it.
- **Heavy-duty CPO master box (2026-12-24, done)**: a third master
  box next to `All` / `Top 20` in the CPO card's sticky filter row — the truck
  glyph + a "(beta)" suffix (the row is tight; the full "heavy-duty CPO" name
  sits in the box's tooltip and in the back chip), unchecked by default. Checking it is a **view toggle, exactly like
  Top 20**: the map shows only the truck-oriented operators (the ones wearing
  the truck chip — currently milence 52 %, evn 35 %, g&v 33 % of their
  ≥300 kW fleet), the list mirrors it, the back chip reads
  "← Heavy-duty CPO · all operators", and unchecking / the chip / any box edit returns
  to ALL CPOs. The set re-derives with every sync (truckStats), so newly
  flagged CPOs join the view automatically. Composed into the focus engine
  (topFocus/truckFocus, snapshot/restore, "All"-box leave-to-all) so it never
  fights the Top 20 view or the back-button rules (issue-042/045/046).
  Verified headless: check → exactly {milence, evn, g&v} on, others off,
  chip + meta correct; uncheck and chip-click both restore all. The label names the feature ("heavy-duty CPO" = a CPO for heavy-
  duty transport); the view is a live, name-derived approximation, and the
  chip/box stay honest about that.
- **Icon**: inlined static SVG (`TRUCK_ICON_SVG` next to `EV_ICON_SVG`),
  same CSP pattern as the ev-station icon (issue-009). The original
  mdi:truck is a *stroke* icon — filled, it collapses into a black blob at
  13 px — so the shipped glyph is the Font Awesome Free `truck` (CC BY 4.0,
  credited in the README) instead; its cab and wheels stay legible at small
  sizes.
