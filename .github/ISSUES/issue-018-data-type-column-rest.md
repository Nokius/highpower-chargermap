# Issue 018 — "Data Type" column mislabels PL and TR as "REST"

> **GitHub:** #77 — mirrors this file (imported 2026-12-24).

**Status:** DONE
**Type:** data-quality / accuracy (sources page + `/api/status`)
**Severity:** low
**Component:** `app/source-meta.js` (the `format` field), `public/sources.html`

## The problem

The Live-countries table has a column headed **Data Type**, fed from the
`format` field in `app/source-meta.js`. For 14 of 16 rows that value is a real
*data type* (CSV, XLSX, GeoJSON, DATEX II, KML, JSON, OCPI). Two rows instead
say **REST** — but REST is a *transport/architecture style* (HTTP + JSON
over the wire), not a data type. So the column mixes "what the bytes are"
with "how we reach them", and the two REST rows don't name the type at all.

## Audit (label vs. what the provider actually parses)

| CC | label today | what we really parse | verdict |
|----|-------------|----------------------|---------|
| CH | OCPI | OCPI JSON | OK |
| FI | GeoJSON | GeoJSON (`features`) | OK |
| NL | OCPI | OCPI JSON | OK |
| BE | OCPI | OCPI JSON | OK |
| IE | OCPI | OCPI JSON | OK |
| FR | CSV | CSV (two feeds) | OK |
| **PL** | **REST** | **HTML page with an embedded `var pools=[…]` JSON array (+ ajax detail snippets)** | **wrong** |
| LT | DATEX II | DATEX II XML | OK |
| DE | CSV | CSV | OK |
| SE | DATEX II | DATEX II XML | OK |
| CY | DATEX II | DATEX II XML | OK |
| PT | JSON | JSON (Qlik-generated) | OK |
| GR | OCPI | OCPI JSON | OK |
| MT | KML | KML | OK |
| AT | XLSX | XLSX | OK |
| **TR** | **REST** | **JSON** (SOAP-style JSON gateway, `JSON.parse(body)`) | **wrong** |

## Fix

Name the actual data type in both cases, so the whole column is one kind of
thing again:

- PL `REST` → **HTML** (we scrape the register page and pull the embedded
  JSON + per-point detail; the wire type is HTML)
- TR `REST` → **JSON** (the gateway returns a JSON document, exactly like PT)

No other rows change.

## Convention (so the column stays honest)

`format` = the **data type of the feed as received** (CSV, XLSX, GeoJSON,
DATEX II, KML, JSON, OCPI, HTML). It never names a transport or protocol
style (REST, API, gateway). Where the payload is a known protocol document
(OCPI, DATEX II), that protocol name *is* the data type, so it stays.

## Acceptance

- No row in the Data Type column names a transport (REST/API/…).
- PL shows HTML and TR shows JSON (matching what each provider parses).
- `source-meta.js` is the single source of truth; the table is regenerated
  from it (no hand-editing `sources.html`).


## Resolution (DONE)

Changed the `format` field in `app/source-meta.js` (the single source of
truth, which feeds both the static table and `/api/status`):

- PL `REST` → **HTML**
- TR `REST` → **JSON**

Regenerated the table. Verified: the rendered table shows PL = HTML, TR = JSON
(Playwright), no transport-style type anywhere in the column, and after a
server restart `/api/status` reports the same. The full Data Type column is
now one kind of thing: CSV, DATEX II, GeoJSON, HTML, JSON, KML, OCPI, XLSX.
