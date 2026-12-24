# Issue 021 — Merge the "e.on" and "edri" CPOs into one: E.ON Drive

> **GitHub:** #80 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Fix:** `app/merge.js` (`CPO_ALIASES`), `tools/research/*`, `tools/reference-manifest.js`, `public/js/cpo-logos.js`, new logo `public/logos/e-on-drive.png`

## Problem

The dataset carried two CPO keys for the same company:

| Key | Stations | Source(s) | Raw feed name |
| --- | --- | --- | --- |
| `e.on` | 105 | de-bundesnetz (100), ndw-ocpi (3), at-ladestellen (2) | "E.ON …" |
| `edri` | 4 | pl-eipa | "EDRI Poland Sp. z o. o." |

**EDRI is E.ON's EV-charging brand** (edri.com — "E.ON Drive"). The Polish
register lists the operator as "EDRI Poland Sp. z o. o.", which the CPO
normalisation split off as a separate `edri` key. In the filter list the same
company appeared twice, as **E.ON** and **EDRI** (no logo, letter badge).

## Fix

1. **Alias at the data boundary** — `app/merge.js`: `normalizeCPO()` maps
   `edri → e.on` (`CPO_ALIASES`), after all the existing lowercasing/
   first-word logic, so every spelling ("EDRI Poland Sp. z o. o.", "EDRI",
   "edri") collapses to the canonical `e.on` key. One entry per company in
   the CPO filter: **E.ON Drive, 109 stations**.
2. **Single brand identity** — the research JSONs and `reference-manifest.js`
   now carry one `e.on` entry: display **"E.ON Drive"**, domain **edri.com**
   (the E.ON Drive brand site; `eon-drive.com` in the old reference was
   stale). The standalone `edri` research entry is removed.
3. **New logo** — `public/logos/e-on-drive.png` (32×32, the official E.ON
   Drive mark from edri.com's icon assets) replaces `logos/eon.png` (the
   plain eon.com wordmark), which was removed as orphaned.
4. **Manifest** — `cpo-logos.js` maps both the slug key `e-on` (used by
   `cpoDisplay()`) and the raw data key `e.on` (used by the logo/domain
   lookups) to the merged entry; the `edri` entry is gone.

## Root cause found along the way (fixed in the generator)

`tools/gen-cpo-manifest.mjs` emitted the manifest keyed by `slug(key)`
(`e.on` → `e-on`), but the UI resolves logos by the **raw** data key
(`e.on`, dot kept). Brand first-words containing a dot or a diacritic never
matched, so those CPOs silently fell back to the letter badge. Affected:
`e.on` and `e.leclerc`. The generator now emits **both** the slug and the
raw key (deduped) for every data key. Note: `e.leclerc` in the *shipped*
manifest still needs the raw-key line added (a hand edit consistent with the
generator fix, since a full re-run of the generator is not safe yet — its
`reference-manifest.js` seed and several research domains have drifted from
the shipped logos and a re-run would re-download ~91 logos and prune live
ones). See the follow-up issue for the seed rebuild.

## Verified

- `normalizeCPO("EDRI Poland Sp. z o. o.")` → `e.on` (unit-tested against the
  real raw feed name)
- Live API after restart: `e.on` = 109 stations, no `edri` key
- Playwright: CPO card shows one "E.ON Drive" row (top-20 list) with the red
  E.ON Drive logo; clicking it filters the map; "EDRI" appears nowhere
- All changed files pass syntax checks; logo served 200 from the app
