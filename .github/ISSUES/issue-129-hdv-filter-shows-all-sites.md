> **GitHub:** #200
* Status: on dev, pending merge (2026-12-25) — closed when the HDV PR lands
* Area: `public/js/app.js` (viewEngine.passFor, per-row truck icon, CPO detail card), `tools/research/hdv-cpos.json` (ORLEN tier), issue-095 HDV feature

# Issue 129 — HDV filter / per-CPO truck icon / detail card all misleading (showstopper set)

Three distinct defects surfaced while QA'ing the updated HDV beta, all in the
same feature and all **blockers to bringing it to live**. They are one logical
showstopper — "the HDV surfaces disagree with what a truck driver expects" —
so they are tracked together under this issue.

---

## 129a — Heavy-duty CPO (truck) filter shows ALL sites of mixed operators

The "Heavy-duty CPO" master box shows **every** charger of an HDV-oriented CPO,
not only the HDV ones. For a mixed operator that is actively misleading:

- **Uno-X**: 120 sites, only 18 HDV — the truck view showed all 120.
- **Q8**: 60 sites, 2 HDV — showed all 60.
- **St1**: 77 sites, 6 HDV — same.

**Root cause:** `viewEngine.passFor()` treated `truckFocus` like the Top-20
view — a plain power-band rule with no HDV condition. The CPO *set* was correct
(`truckOrientedKeys()`); only the per-site predicate was missing `is_truck`.
All map stages (badges/clusters/discs) and the meta count route through
`passFor`, so fixing that one function fixes the whole view.

**Fix:** `if (this.truckFocus) return this.passes(c) && c.is_truck;` — truck
view now = HDV-marked sites ∩ the selected power band. HDV-only operators
(Milence) are unaffected: all their ≥300 kW sites are marked by the sync.

**Verified (live local):** in-band ALL (broken) **203** → in-band HDV (fixed)
**67**.

---

## 129b — Per-row truck icon, when pressed, must show only that CPO's HDV sites

The truck glyph next to a CPO's name in the filter list is a `<button>` a user
will tap expecting "show me *this* operator's truck sites". But it was a plain
`<span>` with no handler, sitting **inside the `<label>`** that wraps the CPO
checkbox — so tapping it just toggled the operator's **whole fleet** in/out
(and the label's default checkbox toggle fired too). The truck icon promised
"HDV only" and delivered "everything".

**Fix:** the badge is now a real `<button>` (`type=button`, `stopPropagation`
so the label's checkbox toggle does not also run). Clicking it enters a
single-operator HDV focus: `focusCpos([cpo], …, truckFocus:true)` — the map
shows **only** that operator's `is_truck` sites, the back chip reads
"← Q8 · HDV only · all operators", and back restores the pre-click selection.
The `scopeLabel` gains a "· HDV only" suffix for this focus. CPOs with no
HDV-marked sites get no badge (a button that flies to an empty map is worse
than none).

**Verified (live local):** Q8 → **2** of 60, ORLEN → **4** of 69, Uno-X →
**18** of 120, Milence → 33/33; `onlyOwn: true` in every case; back restored
all 583 operators.

---

## 129c — CPO detail card's HDV block was never actually rendered

The detail card's `hdvBlock` (share bar, badge, truck MW, per-signal breakdown)
was built in a local variable but the injection line was a **silent no-op** —
the `cpd-hdv` block never reached `body.innerHTML`. So the card showed the
plain "N truck pads of M" stat with none of the HDV context the feature
promises (HDV-only vs verified network, the 4.8 MW ORLEN has, the per-signal
audit breakdown).

A secondary defect found while fixing it: the share bar set its width via an
inline `style="width:…"` attribute, which the CSP (`style-src` without
`unsafe-inline`, issue-037) **blocks** — so even when injected, the bar would
have rendered empty and logged a CSP console error.

**Fix:** the block is now a single builder used for **any** operator with
HDV-marked sites (tiered operators get the badge, non-tiered get the same bar
+ breakdown without one — the card no longer hides the HDV story behind the
tier table). The bar width is set via a **CSSOM write** (`el.style.width`)
from a `data-share` attribute after insertion — DOM style writes are not
CSP-gated, so no console error and the bar fills correctly.

**Verified (live local):** ORLEN card → "4 of 69 · VERIFIED HDV NETWORK ·
4.8 MW · marked because: 1 MW power ×4"; Milence → "33/33 · HDV-ONLY"; Q8 →
"2/60 · VERIFIED HDV NETWORK". Share bar fills (3% / 100%). **Zero CSP errors.**

---

## 129d — ORLEN (1 MW megawatt-hub operator) missing from the HDV tier/filter

ORLEN's 4 × **1.2 MW** "HUB ładowania ORLEN MOP" hubs were correctly flagged by
the mislabel power-anomaly rule (D) in the data, but ORLEN had **no tier entry**,
so it carried no HDV badge and was **not** in the Heavy-duty master box — an
operator running a 1 MW truck megawatt program was invisible to the filter.

**Fix:** ORLEN added to `tools/research/hdv-cpos.json` as `hdv: operator`
(verified HDV network, not "only" — its car forecourts stay unmarked). Basis is
the data-shape heuristic (4× 1.2 MW DC hubs at service stations; forecourts
don't deploy 1.2 MW car chargers) and is marked for re-verification against
ORLEN's truck-hub program. Regenerated both tier files (server + browser);
server-side and client-side resolvers now agree. ORLEN appears in the
Heavy-duty box (now 71 HDV sites across 10 operators, all `is_truck`).

**Note:** the tier table is *data, not code* — adding ORLEN was a one-line
research edit + `node tools/gen-cpo-manifest.mjs --hdv-only`, no code change.

---

## Tooling guard added (so 129d's edit can't corrupt the logos)

The first attempt to add ORLEN ran the generator's **full** logo pipeline as a
side effect (it re-derived `cpo-logos.js` and its orphan-prune `unlink`s any
`public/logos/*.png` not in its reference set — a destructive operation that
must never fire for an HDV research edit). Added a **`--hdv-only`** mode to
`gen-cpo-manifest.mjs` that regenerates only the two HDV tier files and exits
before the logo pipeline. The full generator (favicon downloads, orphan prune)
now runs only for logo/manifest research changes.

## Verification

`npm test`: **94/94** green (incl. the 16 in test/hdv-cpos.test.mjs; the
delisting test updated so ORLEN now expects an `operator` tier). Go build +
status tests pass. Playwright: master box, per-row icon, detail card, and the
CSP-clean share bar all verified against the live local build; no page errors.

---

## 129e — HDV focus labelled "HDV only" for HDV *operators* (label bug)

After a–d shipped, QA feedback: "the HDV filter shows only HDV-only, not HDV
operators with their locations." The filter was in fact correct — the master
box shows HDV-only **and** HDV-operator sites (71 sites / 11 operators:
Milence 33, Uno-X 18, St1 6, ORLEN 4, G&V 3, Q8 2, …), and the per-CPO truck
icon shows that operator's HDV sites. The defect: `scopeLabel()` stamped
**every** truck focus "· HDV only" — the phrase reserved for the HDV-only
operator tier (Milence) — so a driver clicking Uno-X read "Uno-X · HDV only"
and concluded the filter excludes HDV operators. The detail card already said
"VERIFIED HDV NETWORK" for Uno-X, contradicting the chip.

**Fix:** tier-aware qualifier mirroring the card badge — "HDV-only network"
(tier `only`), "verified HDV sites" (tier `operator`), "truck sites"
(non-tiered with HDV marks). Verified live: Milence → "HDV-only network",
Uno-X/Q8/ORLEN → "verified HDV sites". Data unchanged; labels only.

Also committed: `tools/classify-hdv.mjs`, the data-driven re-verification aid
(the "ORLEN logic" formalized) that re-derives tier candidates from the
dataset with confidence grades for the next bulk human review pass.

---

## 131f — Truck focus skips the ≤400 kW band fallback (issue-048 regression)

User report: "when a CPO is selected with ≤400 kW the next lower value would
be selected — that no longer happens in dev." Reproduced (issue-048 itself
still works for *normal* CPO focus — varo, max 396 kW, @400 band shows its
2× 396 kW sites at the 350 band) but **the truck-icon focus** (129b) did not:
`passFor()`'s `truckFocus` branch applied the strict band rule and skipped
the per-CPO band fallback, so a CPO whose HDV sites all sit below the
selected band rendered an empty map — EVN (12 HDV sites at 300–360 kW,
default band 400) showed "0 of 13299 stations".

Root cause: the 129b fix (`if (this.truckFocus) return this.passes(c) &&
c.is_truck`) was inserted where issue-048's fallback lives a few lines below,
and the truck branch short-circuited past it. The fallback was designed for
the CPO focus; the truck focus inherited the shape of a CPO focus (single
operator, back chip, snapshot/restore) without inheriting its band behaviour.

**Fix (issue-131):** `cpoEffectiveBand` now keeps a second, **HDV-only** band
histogram (rebuilt alongside the full one at the same two sites, after
`refreshTruckStats()` sets `is_truck`). `forCpo(cpo, idx, truckOnly)` reads
the matching table. The truck branch of `passFor` applies the same arming
rule as issue-048 (fallback only at `fallbackEntryBand`, strict elsewhere —
issue-057 preserved) but over the HDV histogram, so "the next smaller
available value" means "the next lower band that still has an HDV site".
Scope: the fallback applies to **single-CPO** truck focus only
(`!Array.isArray(this.active)`); the Heavy-duty CPO master view (a
multi-operator focus) stays strict, consistent with Top 20 (issue-053).
Counting the whole fleet for the fallback would land on a band where the
truck subset is still empty (EVN's fleet reaches 500 kW; its HDV sites only
360) — that is exactly why a second histogram is needed rather than reusing
the first.

**Verified (fresh page loads, live dev build):** EVN truck focus @400 →
**4 HDV sites @ 360 kW** (was 0), all `is_truck`; slider moved to 600 while
focused → strict 0 (issue-057); master truck view @400 → 71 sites / 10
operators unchanged (still strict); @1200 → 8 (milence 3, yaway 1, orlen 4);
normal focus varo @400 → 2× 396 kW via the 350 band (issue-048 intact).
`npm test` 94/94.
