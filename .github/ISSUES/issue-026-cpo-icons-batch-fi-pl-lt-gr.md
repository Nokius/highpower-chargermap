# Issue 026 — CPO icons & websites for operators (FI/PL/LT/GR batch)

**Status:** DONE
**Fix:** 11 new logos in `public/logos/`; `public/js/cpo-logos.js`, `tools/research/cpo-rest.json`, `tools/reference-manifest.js`

## What

Seven operators were missing their icon (letter badge in the CPO filter) and/or
had a missing or wrong website. Each is now wired with the icon from the
operator's own site (32×32 PNG, the repo's logo standard) and the correct domain,
following the established pattern (issues 021/023/024/025: hand-edit the
generated manifest to match the source-of-truth files; the generator's seed
gains the matching entry — a full generator re-run is still blocked by issue-022).

| CPO key | countries | was | now | icon source |
| ------- | --------- | --- | --- | ----------- |
| `kss`      | FI       | "KSS", domain **kss.fi** (stale) | **KSS Energia**, **kssenergia.fi** | kssenergia.fi favicon (orange "KSS") |
| `faast`    | FI (16)  | display **"FaaSt"**, no domain | **Faast**, **faast.fi** | faast.fi 32×32 favicon (cyan FAAST wordmark) |
| `ikrautas` | LT       | no domain | **Įkrautas**, **ikrautas.lt** | ikrautas.lt app icon |
| `ekoen`    | PL (7)   | no domain | **Ekoen**, **ekoen.pl** | ekoen.pl favicon (green E) |
| `electrip` | PL (3) + GR (1) | no domain | **Electrip**, **electripglobal.com** | electripglobal.com favicon (blue lightning "e") |
| `eleport`  | PL (1) + LT (3) | domain ok, no icon | icon added | eleport.com favicon — **SVG, rendered to PNG** (the manifest validation drops `.svg` as unreliable in `<img>`) |
| `arinea`   | PL (3)   | no domain | **Arinea**, **arinea.pl** | arinea.pl favicon (orange/red "A" arrow) |

## Notes

- **`faast`** — the site's own logo says "Faast" (one "a"); the previous
  display "FaaSt" was a guess. Corrected.
- **`kss`** — the previous domain `kss.fi` belongs to a different company;
  the operator (confirmed via the AFIR feed's operator field) is KSS Energia
  Oy at **kssenergia.fi**. The old domain would have linked users to the wrong
  company's site.
- **`ikrautas`** — the research JSON had the entry under the key `"įkrautas,"`
  (Lithuanian diacritic + trailing comma, i.e. the raw feed string), which can
  never match the generator's data key `ikrautas` (the normaliser strips
  diacritics and commas). The entry was moved to the real data key.
- **`electrip`** spans two countries (PL and GR) — one entry covers both.
- **`eleport`** — the only icon in this batch that ships as SVG on the site;
  it was rasterised to the 32×32 PNG standard so it passes the manifest's
  PNG validation and renders reliably in `<img>`.

## Verified

- Playwright: every row in both tables shows the correct logo (1 logo img, 0
  badges) or the correct letter badge (Duda-Cars, intentionally no icon) and
  the corrected display names; searching each CPO name surfaces exactly its row.
- Regressions: E.ON Drive, In Balance grid, EDP, B. Widmann (issue-025) all
  still render.
- All changed files pass JS/JSON syntax checks; all new logos served 200.

## Batch 2 (PL dealers & operators)

Four more PL operators, same kind of fix:

| CPO key | was | now | icon source |
| ------- | --- | --- | ----------- |
| `budimex`   | "Budimex", domain **budimex.pl** (the construction company) | **Budimex Mobility**, **budimexmobility.pl** | budimexmobility.pl favicon (yellow "bx") |
| `hazel`     | no domain | **Hazel**, **hazel-ev.com** | hazel-ev.com favicon (green hazel leaf) |
| `nexet`     | no domain | **Nexet**, **nexet.pl** | nexet.pl favicon — SVG, rasterised to 32×32 PNG, padded square (the mark is wide) |
| `duda-cars` | no domain | **Duda-Cars**, **duda-cars.pl** | **no icon** — kept as the letter badge on request (the site *does* publish a "DC"-star favicon; not used) |

- **`budimex`** — the plain `budimex.pl` domain is the construction group; the
  charger operator is its mobility division at budimexmobility.pl. The previous
  domain would have linked users to the wrong company. Display name follows the
  division's own branding ("Budimex Mobility").
- **`duda-cars`** — the site does publish a favicon (the "DC"-star mark), but
  per request it keeps the initial-letter badge rather than adopting it. If
  the icon is wanted later, it is
  `duda-cars.pl/wp-content/uploads/2026/04/cropped-DC_logo_2026_gwiazda-04-32x32.png`.

