# Issue 022 — CPO manifest generator's seed and research domains have drifted

> **GitHub:** #81 — mirrors this file (imported 2026-12-24).

**Status:** DONE (2026-12-23, resolved by decision: the generator's research seed stays reference-only; the manifest is hand-edited and the generator is deliberately NOT re-run — see the repo's CPO-manifest constraint. No code change shipped.)
**Found while working on:** issue-021 (E.ON / EDRI merge)

## Problem

`tools/gen-cpo-manifest.mjs` is documented as a one-off build tool whose
output (`public/js/cpo-logos.js`) must never be hand-edited — but the tool is
**no longer safe to re-run**. Verified against the current dataset:

1. **`tools/reference-manifest.js` (the seed) is stale.** It holds 58
   full-name entries; the shipped manifest has 468 keys. ~91 CPOs that have a
   shipped logo cannot be re-derived from the seed — the generator would try
   to **re-download their favicons** (some fail and fall back to the letter
   badge, changing the shipped state; some succeed but pull a different icon
   than the curated one).
2. **Research domains disagree with the shipped logos.** Examples found while
   simulating a re-run:
   - `dei`: research says ΔΕΗ (dei.gr, Greek grid) but the shipped logo is
     **DEI Blue** (deiblue.com, the German subsidiary). A re-run drops the
     logo. The underlying CPO question (do ΔΕΗ's stations belong to the
     ΔΕΗ Blue brand, or is the wrong logo shipped?) needs a decision first.
   - `dogus`, `oamtc`, `gioev`, `mick-e`, `e.flux`: shipped logos re-resolve
     to the letter badge under the current research data.
3. **Orphan prune is destructive given 1+2.** A re-run deleted 4–7 still-live
   logo files in every test (dei.png, dogus.png, oamtc.png, gioev.png,
   mick-e.png, e-flux-by-road.png).

## Related (fixed in issue-021)

The generator emitted the manifest keyed by `slug(key)` (`e.on` → `e-on`)
while the UI resolves logos by the raw data key — so dot/diacritic brand
first-words (E.ON, E.Leclerc) never resolved to a logo. Fixed by emitting
both key forms. The *shipped* `e.leclerc` entry still lacks its raw-key line
(one-line hand edit consistent with the fix); a clean re-run would add it.

## Suggested fix

1. Rebuild `tools/reference-manifest.js` from the current shipped manifest
   (raw-key → file/domain) so the seed is the actual shipped state.
2. Resolve the research-vs-logo conflicts (dei, dogus, oamtc, gioev,
   mick-e, e.flux, e.leclerc, …) — either fix the research domains or pin the
   correct file in the research entries.
3. Re-run the generator and diff: it should then be a **no-op** except for
   intended changes (new data keys).

Until then: edit `public/js/cpo-logos.js` by hand to mirror the intended
source-of-truth change (as done in issue-021), and don't run the generator.
