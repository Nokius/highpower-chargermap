# Issue 077 — Three Norwegian CPOs are missing real logos (use their favicons)

> **GitHub:** #136 — mirrors this file (imported 2026-12-24).

**Status:** FIXED · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)

Three CPOs that appear in the NO (NOBIL) data render with a letter badge or a
placeholder instead of a real icon:

| CPO key | Display | Chargers (NO) | Current icon | Fix |
|---|---|---|---|---|
| `avinor` | Avinor | 4 | letter badge (no file) | favicon from avinor.no |
| `supercharge` | SG Supercharge | 4 | letter badge (no file) | favicon from its site |
| `fastcharge` | FastCharge | 19 | **blue dot placeholder** | favicon from fastcharge.no |

The `fastcharge.png` that ships today is a generic blue circle (a stand-in added
in issue-074), not the operator's actual mark — so it reads as "no logo".

## What to do

For each, fetch the operator's real favicon and save it as a **32×32 PNG** in
`public/logos/`, then point the CPO manifest at it. Per the issue-022 convention
these are hand-added to `public/js/cpo-logos.js` (NOT via the generator), with a
file pin recorded in `tools/research/cpo-rest.json` so a future generator run
reuses them instead of orphan-pruning them.

- **Avinor** — the Norwegian airport operator (Oslo / Sola / Værnes sites).
- **Supercharge** — SG Supercharge (SG Energi's fast-charging network, incl.
  the HGV "tungtransport" sites).
- **FastCharge** — fastcharge.no, 19 sites.

## Notes

- The `supercharge` key is the first word of "Supercharge" / "SG Supercharge …";
  the display name should be checked against what the operator actually calls
  the network (SG Supercharge).
- Verify each PNG is a recognisable brand mark (not a default/placeholder)
  before committing.
- After the change: the CPO filter rows and the marker discs should show the
  real logos, not letter badges / the blue dot.

## Shipped

- **`logos/avinor.png`** — the site favicon (maroon disc + white airport
  mark). Upscaled from the 16 px .ico; Avinor publishes nothing larger.
- **`logos/supercharge.png`** — the site favicon (blue lightning bolt),
  downscaled from 192 px.
- **`logos/fastcharge.png`** — replaced the blue-dot placeholder. The
  fastcharge.no favicon is *itself* a blank blue circle (no glyph — verified
  at the pixel level), so the real mark is the **chevron** from the site
  wordmark, rendered in the brand blue (#01A8D8) so it reads at 32 px on
  the white logo disc.
- **`cpo-logos.js`** — `avinor` now points at its logo; **`supercharge`
  gains an entry** (`SG Supercharge`, `supercharge.no`) — it had none and
  was showing a letter badge; `fastcharge` keeps its entry (file swapped).
- **`tools/research/cpo-rest.json`** — file pins for all three (incl. a new
  `avinor` entry) so a future generator run reuses them instead of
  orphan-pruning them (issue-022 convention).
- Verified in a real browser: all three filter rows carry their distinct
  logos (3 different files, all served 200); no page errors.
