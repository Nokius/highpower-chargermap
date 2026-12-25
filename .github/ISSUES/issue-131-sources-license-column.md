> **GitHub:** #202
* Status: done — decided **B** (License replaces Link, URL → tooltip), implemented; cell text "No license published"
* Area: `app/source-meta.js` (added `license`), `tools/gen-sources-table.mjs` (column), `public/sources.html` (generated), `public/css/style.css`

# Issue 131 — Sources table: License column instead of the Link column

## The proposal

The "Live countries" table's **Link** column is low value for an end user:

1. The links are mostly **not human-readable** — raw feed endpoints, API docs,
   download pages (nap-dk.eco-movement.com, info.nobil.no/api, …).
2. **5 of 24 are behind authentication** (DK NAP token, GB Fastned header,
   GB Osprey Bearer, GB Eco-Movement per-CPO tokens, NO NOBIL key) — the
   link is a dead end for a visitor.

A **License** column answers the question an end user actually has ("can I
reuse this data?") and signals trust. The URL stays available in a tooltip /
secondary affordance so nothing is lost.

## Ground truth (audited 2026-12-25, 24 live sources)

| state | count | sources |
|---|---|---|
| license recorded | **2** | BE Eco-Movement (CC BY 4.0), NO NOBIL (CC BY 4.0) |
| no license recorded | 22 | everything else |
| URL auth-gated | 5 | DK, GB×3 (Fastned/Osprey/Eco-Movement), NO |

Implication: a License column today is mostly honest emptiness — "Not stated"
×22. Its value materializes as the licenses get researched (a per-source
research pass; many national registers publish their license on the dataset
page even when the endpoint is gated).

## Decision options

**A — Add License as the 4th column, keep the link as a small secondary
affordance** (hostname in a tooltip, or a muted "source ↗" under the
license cell). Honest now ("Not stated"), gets stronger over time as
licenses are filled in. Slight width cost on mobile (5 cols).

**B — Replace Link with License (URL → tooltip only, nothing visible).**
Cleanest table, but the link disappears for everyone — including the open,
readable ones (data.gov.ie, opendata.ndw.nu) where the URL *is* the useful
human-readable destination.

**C — Keep the table as-is; move the license into the Provider cell**
(the way NOBIL's is today: "…register (CC BY 4.0)"). Zero layout change,
zero "Not stated" noise — but licenses stay an afterthought and there's no
consistent place to see them.

**D — Phase it: keep Link now, research + record the 22 missing licenses
first, then switch to A/B with the column already mostly filled.** Costs a
research pass before any UI change; avoids shipping a column that is empty
for 90% of rows.

## Constraints for the decision

- The table is **generated** (`tools/gen-sources-table.mjs` from
  `app/source-meta.js`) — the change is a `license` field + a column, not
  hand-edited HTML.
- "Not stated" must mean exactly that — never guess. If a source's dataset
  page states a license, record it with the page as the basis; if nothing
  says, it's "Not stated".
- Auth-gated vs open is already half-derivable from the `desc` text (token /
  bearer / api key); if we go with A, the gated ones could read e.g.
  "Not stated · access by token" so the dead-end link is at least explained.

## Decision (2026-12-25, with the user)

**B** — the License column *replaces* the Link column. The source URL is not
lost: it rides in the license cell's `title` tooltip. For sources with no
license, the cell reads **"No license published"** (the user's exact words)
— never a guess, and muted (`#live-table td.license-none { color: var(--muted) }`)
so honest emptiness reads differently from a real license grant. Mobile:
same 4 columns as before, so the pre-existing scroll behavior is unchanged.

## License audit results (recorded in `app/source-meta.js`, 2026-12-25)

| License | Sources (basis = the source's own catalog/portal page) |
|---|---|
| CC BY 4.0 | BE Eco-Movement (API docs), DK Danish NAP (API docs, same publisher), DE Bundesnetzagentur (data page), IE TII (data.gov.ie), ES RIPREE (datos.gob.es catalog), GR YPFAGI (data.gov.gr resource metadata), LT Vialietuva (data.gov.lt catalog), NO NOBIL (already recorded) |
| Open Licence 2.0 | FR IRVE (data.gouv.fr dataset page) |
| CC Attribution (version unstated) | SE Trafikverket (trafficdata.se catalog says "Creative Commons Attribution") |
| **No license published** (14) | AT, CH, CY, FI, MT, NL, PL, PT, TR, GB ×4 (Eco-Movement, MFG, Fastned, Be.EV, Osprey — the open-data proxies / privacy pages state none) |

Gated endpoints whose docs *do* state the license (DK, NO) are recorded
honestly; the 5 auth-gated URLs remain in tooltips so the dead-end nature is
visible where someone wants the raw feed.

## Resolution

- `app/source-meta.js`: `license` field on all 24 entries.
- `tools/gen-sources-table.mjs`: emits `<th>License</th>`; cell = license text,
  `class="license-none"` when not published, `title="<url>"` always.
- `public/sources.html`: regenerated.
- Tests: full suite green (96). Issue-131 done.

## Open question (decided)

B; cell text for unpublished = "No license published".
