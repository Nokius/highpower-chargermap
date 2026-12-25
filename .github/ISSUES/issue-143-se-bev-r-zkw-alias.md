# Issue 143 — SE CPO naming: register spellings, HTML entities, and the operator icons

> **GitHub:** #217
> **Status:** open — implemented on dev; ships with the next release (then close #217)
> **Area:** CPO normalization, SE data, CPO branding
> **Date:** 2026-12-25

## What this is

Sweden's NOBIL register (issue 142) revealed a cluster of CPO-identity
problems in one go. All resolved on dev:

### 1. `BEV_R CHARGE` — its own CPO (bevr.se), NOT Z-kW

The register lists 22 sites under the party name `BEV_R CHARGE`. Initial
reading merged it into Z-kW; the user clarified it is its own brand — BEV_r
(bevr.se, "the intelligent layer of electric freight"). The merge was
reverted: `bev_r` keeps its own key, display name, and icon (the site
serves no favicon — the icon is the B glyph cropped from the site's inline
SVG wordmark).

### 2. `LIR Teknik AB / Z-kW …` — the Z-kW brand's real spelling

10 more sites spell the Z-kW brand (lirteknik.se) as
`"LIR Teknik AB / Z-kW - <place>"` — first word `lir`, which no branded
row matched. **Alias `lir → z-kw`** (test: `normalizeCPO("LIR Teknik AB /
Z-kW - Strömsund") === "z-kw"`). The manifest carries a dual `lir` entry
so pre-alias caches still resolve.

### 3. `Heavy Duty OKQ8 SE` — the Q8 truck arm

35 sites named "OKQ8 Truck …" are registered under the operator
`Heavy Duty OKQ8 SE` — first word `heavy`. Same company as the q8.dk / DK
NAP "Q8H" networks (issue-093). **Alias `heavy → q8`** so all three
spellings share one branded row and logo; `q8.se` added to the per-country
domain map.

### 4. `Eon` vs `E.ON` — one site off the main row

The register lists ~140 E.ON sites as `E.ON` / `E.ON Drive Public Sweden`
(first word `e.on`) but exactly one — **Importgatan 2, Norrköping** — as
bare `Eon` (first word `eon`), so it rendered as its own CPO. **Alias
`eon → e.on`** (scoped: the key exists nowhere else).

### 5. HTML entities in the register text — a parser bug, fixed at the source

The register HTML-escapes its text fields. 11 Swedish operators carry
`&amp;`: `RE&amp;GO AB` (230 stations!), `Porsche Sales &amp; Marketplace`,
`Park &amp; Charge`, … — the CPO key became `re&amp;go` and marker names
showed a literal `&amp;`. Fix lives in the shared NOBIL parser
(`decodeEntities`, no-nobil.js) applied to name/operator/street/city —
correct for NO and SE alike, at the source. **Alias `"re&amp;go" →
"re&go"`** additionally covers caches written before the decode landed.
The user sees `RE&GO` with the reandgo.com favicon; one stray
`Re&Go.` (typo in the register, 1 station) stays on its own row — a
register-side data error, not ours to alias.

### 6. Operator icons from the user-supplied websites (20 CPOs)

Icons added from each CPO's own site (32×32 standard,
`tools/research/cpo-rest.json` + regenerated `public/js/cpo-logos.js`):
Virta (virta.global — corrects the old virta.fi domain), Rifil, Cheap
Charge, ChargeNode, Monta (SE+NO), kWatt, GITO, Nima, Preem, Voltiva,
Eways, Erinion, Einride, Hedin Supercharge, Hemfosa, RE&GO, BEV_r,
Alfredsson Energy (user-supplied URL), plus the Z-kW and Q8 dual-key
entries. Notable sourcing: BEV_r's site serves no favicon at all (icon
cropped from the inline SVG wordmark); Eways serves favicons through a
ShortPixel CDN proxy (original files used instead); Preem's favicon is an
SVG (rasterized). Research notes record the register-station counts so the
dataset stays auditable.

### 7. `gen-cpo-manifest.mjs` now normalizes its data keys

The generator keyed entries by the raw first word of the operator string;
the k8s sync writes `normalizeCPO`'d keys (and my local file-cache swap
had skipped that step, inflating the key set with raw spellings). The
generator normalizes now — idempotent, and the manifest matches what the
live cache carries post-deploy.

## Deployment watch (per user request)

A deploy changed what the map shows for DE/NO/NL/AT/TR/ES/PL with the
v0.7.6 HDV stamp — those countries' daily caches were written by the
pre-feature image and only re-stamp on their next sync. **New
`tools/canary-volume.mjs`** (wired into the 30-min live canary) records
per-country marker + HDV counts per version and, on each new version,
flags: any country serving **fewer** markers than the previous version
(fail), any country that **vanishes** (fail), HDV drops (warn). State
lives in the GitHub runner cache; a cold cache re-baselines silently.
Tests: `test/canary-volume.test.mjs` (5 cases, incl. the v0.7.6→0.7.7
HDV ramp being legal, a vanished country failing, a one-country drop
failing).
