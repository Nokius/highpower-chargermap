# Issue 095 — Truck orientation: truck pads marked, truck-heavy CPOs chipped

> **GitHub:** #157 — mirrors this file (imported 2026-12-24).

**Status:** Phase 1 DONE — Phase 2 investigation done (2026-12-25, live v0.7.5):
**awaiting user decision** — see "Challenge & decision" below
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

## Investigation — which providers mark trucks, and where (2026-12-25, live v0.7.5, 13,279 chargers)

**Q1 — Do any providers mark CPOs or EVSEs as truck/heavy-duty in a
structured field?** **No.** All 22 providers were scanned for a
vehicle-class / heavy-duty / equipment-constraint field. The *only* truck
signal in the entire pipeline is the **site name string**: no feed exposes a
structured vehicle class, and the merged schema (`merge.js`) keeps none. One
real but dead candidate: OCPI 2.2 can carry `evse.attributes` (category /
allowed vehicle types) — probed the Be.EV/Fuuse feed from inside the cluster:
**254 EVSEs, 0 attributes populated**. Unusable. BNetzA's DATEX II CSV has no
vehicle-constraint column either.

**Q2 — Which providers contain truck-name sites today?** 10 of 22:
dk-danish-nap, se-trafficdata, no-nobil, fr-irve, ndw-ocpi, at-ladestellen,
pl-eipa, be-eco-nap, finland-afir, swiss-ocpi. (They contribute *pads* with
trucks in the name; none contributes a *truck-only* flag.)

**Full CPO list with ≥1 truck-named pad (live, shipped regex):**

| CPO | truck/total | share | countries | chip today? |
|---|---|---|---|---|
| milence | 17/33 | 52 % | DK/FR/NL/BE/DE | ✅ |
| evn | 12/34 | 35 % | AT | ✅ |
| g&v | 2/6 | 33 % | BE | ✅ (2/6 — fragile, see C3) |
| powerup | 2/11 | 18 % | CH | no |
| uno-x | 18/120 | 15 % | NO | no |
| e-flux | 7/52 | 13 % | NL | no |
| eviny / st1 / neste / q8 / totalenergies / greenway / shell / circle | 1–4 each | ≤ 4 % | — | no (correctly) |
| enerjump, eponet, varo | 1 pad | 50–100 % | FR/CH/NL | no (correctly — n=1) |
| "Vattenfall - Lastbil - …" ×2 | 1/1 | 100 % | SE | no — **these are 2 fake CPOs, see C2** |

## Challenge & decision (2026-12-25)

Challenging the Phase 1 result against the live data. Four findings, then the
actual open question.

**C1 — The regex misses the plural. Real bug.** `\btruck\b` does not match
"Trucks". The FR feed contains **6 ENGIE "Vianeo Camions – Trucks Only"
stations** that are currently untagged. Adding `trucks` + `camions|camion`
moves the count 80 → **99 pads** and flips g&v from 2/6 to 3/6 (50 %). No new
CPO crosses the chip threshold — but the counts the chip tooltip quotes are
understated. Cheap fix, clearly correct.

**C2 — SE Vattenfall: the CPO falls back to the *site name*. Real bug.**
`se-trafficdata.js` uses the operator tag, else the site name, as the CPO — so
all 12 Vattenfall sites in SE are 12 distinct one-charger "CPOs"
("Vattenfall - Lastbil - Iduns väg 102" is a CPO key). This breaks CPO
aggregation *and* makes truck aggregation garbage (the two truck pads become
two fake 100 %-oriented CPOs). Fix: the site-name fallback should collapse to
a neutral operator ("Vattenfall") or be dropped; alias/normalize it.

**C3 — The 25 %-share rule is fragile at small denominators.** g&v earns its
chip on 2 of 6 (now 3/6). A single pad added or removed at a 6-charger CPO
flips the chip. Options: raise `TRUCK_ORIENTED_MIN_COUNT` to 3 (would kill the
g&v chip; keep milence 17, evn 12), or leave it and accept small-CPO wobble.
This is a taste call, not a correctness call.

**C4 — Name-only detection has a hard ceiling: 80/13,279 = 0.6 %.** Truck
pads at motorway rest areas that don't say "truck/LKW" in the name are
invisible to us, and no structured field exists to fix it (Phase 2.3 is a
dead end for every feed we use). The only remaining lever is the manual
location-context pass (Phase 2.2: rest areas / distribution parks), which is
unbounded manual work with low confidence per hit.

**What the user asked — "track CPOs or *also* EVSE locations?"** We already
track both, at different layers: each **pad** is tagged `is_truck` (popup
pill) and the **CPO chip** is *derived from* the pads (≥25 % share). So the
granularity exists. What does **not** exist is a *view over the pads*
themself: the Heavy-duty master box filters by truck-*oriented CPOs*, which
hides truck pads run by non-chipped CPOs — e.g. **Uno-X's 18 truck pads (15 %
share, no chip)** and EVINY's 4 vanish from the truck view even though they
are real truck locations. So the real decision is a *view* decision, not a
storage one.

### Decision options (pick, or mix)

- **A — Bug fixes only (recommended baseline).** Fix C1 (plural +
  camions) and C2 (SE site-name CPOs). Keep the current CPO chip + pad pill
  as-is. Small, safe, data stays honest. No new surface.
- **B — A + vocabulary pass (Phase 2.1).** Also extend the regex with the
  per-country list. Measured against live data it adds **nothing but
  camions** (already in A): vrachtwagen, caminhão, ciężarówka, φορτηγ, kamyon,
  kuorma… match 0 sites today. Pure future-proofing for countries not yet in
  the dataset — cheap, word-bounded, zero visible change now.
- **C — A + a "Truck pads" master box (the "also track EVSE locations" answer,
  for real).** A third→fourth master box next to All / Top 20 / Heavy-duty
  CPO that shows **all truck-named pads** (99 after A) regardless of CPO —
  the per-EVSE view. Reuses `is_truck` + the existing focus engine (same
  pattern as the 2026-12-24 Heavy-duty box). Trade-off: two overlapping truck
  views (CPO-oriented vs pad-level) that users may conflate; the pad view
  mixes 12,000 mixed-fleet operators with genuine truck stops. The label can
  keep them apart: "Heavy-duty CPO" = operators built for trucks; "Truck
  pads" = individual truck-capable locations.
- **D — Skip C4 entirely** (recommended): no manual location-context
  annotation pass. 0.6 % coverage with an honest "(site names)" tooltip beats
  a confident-looking manual overlay we'd have to maintain by hand.

**My recommendation: A + D now; C if the user wants the pad-level view
(separate, shippable); B only if a new country is added.**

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
