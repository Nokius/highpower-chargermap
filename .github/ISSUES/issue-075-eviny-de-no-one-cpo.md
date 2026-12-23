# Issue 075 — Eviny: DE and NO should read as one CPO (icon + per-country website)

Status: **OPEN** · Severity: CPO identity · Reported 2026-12-23 (user) · Milestone: 0.7.3

## What the user sees

Two separate rows in the CPO filter, both labelled **"Eviny"**:

| Key | Country | Chargers | Icon | Website link |
|---|---|---|---|---|
| `bilkraft` | DE | 81 | ✅ `logos/bilkraft.png` (correct) | `eviny.de` (correct) |
| `eviny` | NO | 113 | ❌ letter badge | `eviny.com` (**wrong**) |

They are split because the first-word normaliser keys them differently: the DE
register's operator string starts with "Bilkraft" (the legacy brand name) while
NOBIL's starts with "Eviny" — same company, rebranded.

## Requested behaviour (user)

1. **One CPO**, not two rows — the DE and NO parts are connected.
2. **The German icon for both** (the DE icon is the current Eviny mark; reuse it).
3. **Different website per country**: DE → `eviny.de`, **NO → `hurtiglading.eviny.no`**
   (the correct Norwegian site — "hurtiglading" = fast charging; the current
   `eviny.com` is wrong for the NO chargers).

## Implementation plan

1. **`app/merge.js` — `CPO_ALIASES`: `"bilkraft": "eviny"`.** The alias table
   (existing mechanism: `edri → e.on`, `vincharge → eliso`) maps the key *after*
   the first-word chop, so DE's "Bilkraft …" stations fold into the `eviny` key.
   One row in the filter (194 chargers), one identity, and the NOBIL + DE
   numbers combine for the Top-20 count.
2. **`public/js/cpo-logos.js`** — the `eviny` entry gains
   `file: "logos/bilkraft.png"` (reuse the German mark; no new file). Drop the
   now-unused `bilkraft` entry (or keep it pointing at the same file as a
   fallback — the alias means the dataset no longer emits that key).
3. **Per-country website.** The manifest carries a single `domain` per key, and
   the link is rendered from it. Make it country-aware: allow
   `domains: { DE: "eviny.de", NO: "hurtiglading.eviny.no" }` on an entry
   (plain `domain` stays as the fallback) and resolve by the **charger's
   country** where the link points at a specific station (detail card /
   popup). Eviny is the first CPO that needs this (the only one so far with
   genuinely different per-country sites), so keep it a manifest-level
   generalisation, not a hard-coded special case.
4. **Top 20** — `tools/cpo-top20.json`: replace `bilkraft` with `eviny` (after
   aliasing, `bilkraft` is no longer a dataset key and the generator would drop
   it); regenerate `cpo-top20.js` and fix its explanatory note ("Eviny is keyed
   bilkraft" becomes "Eviny's DE spelling Bilkraft is aliased to eviny,
   issue-075").
5. **Tests/docs** — extend `test/gb-mapping.test.mjs`-style coverage if
   practical; note the alias in `DATA_SOURCES.md`/`CHANGELOG.md` when shipped.

## Scope guard

- The alias only changes the *filter identity*; charger ids, counts per
  country and the map are untouched (DE chargers stay `de:…`, NO stay
  `no:nobil:…`).
- The NOBIL CPO list is unaffected for everyone else — only the `bilkraft`
  key disappears from the dataset (folded into `eviny`).
