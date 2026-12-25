> **GitHub:** #186 — mirrors this file.

# Issue 118 — Note on the sources page: Malta reports no charger over 300 kW at the moment

* Status: resolved (shipped in v0.7.4)
* Owner: Nokius
* Area: `public/sources.html`, `tools/gen-sources-table.mjs` (note placement), `app/source-meta.js`

## Context

ChargeMap is a **high-power** charger map: the dataset rule keeps only DC
chargers with `max_kw >= MIN_KW` (`MIN_KW = 300`, `app/merge.js`). Malta's REWS
register currently has **no 300 kW+ DC charger** (strongest DC pillar is ~60 kW),
so the MT sync legitimately produces **0 qualifying chargers**.

That is the expected steady state for Malta (a small country) and is fine to
live with — **when** the register gains a 300 kW+ DC charger it will appear
automatically, no code change needed. But right now the "Live countries" table
lists Malta like any other country, and a reader who opens the map sees no
Maltese markers and no explanation. The note should set that expectation.

## What to do

Add a short, human-readable note **directly below the "Live countries" table**
in `public/sources.html` (not inside the table — the table is auto-generated
from `app/source-meta.js`, so the note must live outside the generated block,
e.g. a `<p class="table-note">` after `</table>`) stating, in the page's
plain-language style:

> Malta currently has no high-power charger over 300 kW in its national
> register, so the map shows no Maltese markers yet. The register is checked
> on every sync — a 300 kW+ charger will appear as soon as one is added.

Word it to match the existing "Technical notes" tone (no jargon, no
`passesDataRule`/`MIN_KW`/provider names). One or two sentences.

## Where it lives / how to keep it correct

* If the note is placed **outside** the generated block (between the table and
  the next `<h2>`), a future `node tools/gen-sources-table.mjs` run will not
  clobber it. Keep it there.
* If we ever drop Malta as a tracked country, or Malta starts reporting ≥300 kW
  chargers, remove the note at that time (watch `kept` in the MT sync stats —
  it will stop being 0).

## Close conditions

* The note is present below the "Live countries" table on the live sources
  page, in plain language.
* A `tools/gen-sources-table.mjs` re-run does not remove the note (it is
  outside the generated block).
* CHANGELOG entry + PR.
