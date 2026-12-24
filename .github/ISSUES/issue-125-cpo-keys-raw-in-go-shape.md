> **GitHub:** #193 — mirrors this file.

# Issue 125 — Live (Go) shape carries raw CPO operator names; the CPO Top 20 list never matches

* Status: resolved (fix on dev, ships with the next image deploy + a one-time Redis re-sync)
* Owner: Nokius
* Area: `app/sync-country.js` (k8s write path), `app/merge.js`, CPO manifests

## Symptom

Found by the live-vs-dev UI comparison. On `hpcm.nokius.net` the CPO panel's
"Top 20" set is effectively empty: only 12 of the 22 largest CPOs have a
matching row (with logo and rank), and the "All" list reads like an
unsorted registry of ~600 near-duplicate operators ("Circle K", "Q8H",
"Mercedes-Benz High-Power Charging", "Vattenfall - Max - …", …). The same
panel on the local (Node) build shows the full curated Top 20, sorted, with
logos.

## Root cause

The front end matches charger `cpo` keys **exactly** against `CPO_TOP20` and
the logo manifest (both keyed on the normalized first-word brand). The two
data paths diverged on normalization:

- **Node (local/compose):** `merge.js` applies `normalizeCPO()` to every
  charger (lower-case, first-word chop, trailing country token dropped,
  diacritics stripped, brand aliases like `q8h→q8`, `power→powerdot`) — at
  **merge time**. `/api/chargers` therefore carries canonical keys.
- **k8s (live):** `sync-country.js` mirrors merge.js's dedupe + data rule
  but **skipped the normalization** and wrote the raw operator name into the
  Redis hashes; the Go API serves Redis verbatim. 80 % of the live fleet
  (9,487/11,863) sat under raw keys, and 10 of the 22 Top 20 entries
  (`enbw, power, bp, circle, e.on, ewe, mer, plenitude, charging, kople`)
  never matched. The logo manifest still lists 507 entries; most simply
  never resolve on live.

**Concrete example — Allego** (measured from the two payloads): all 580 Allego
chargers are present on both sides, but live splits them by each country
register's spelling — `allego` (FR 230, BE 64, DK 13), `allego gmbh`
(DE 265), `allego austria gmbh` (AT 6), `allego poland sp. z o. o.` (PL 2) —
four panel rows instead of one, and the DE/AT/PL rows have no logo match.
After the fix, `normalizeCPO` folds all four onto `allego`.

This is the *identity* merge (panel rows, logos, Top 20, CPO focus). The
*marker* merge was never affected: `dedupeChargers` keys on
country|lat|lon (~11 m) + max_kw — the CPO name does not enter that key —
and the live data shows 0 cross-border duplicate spots and 0 same-spot
cpo-name collisions. Same pins on both sides; only the identity view split.

Not a data problem, not a front-end bug: the same chargers are present, only
keyed differently. (The earlier "Top 20 checkbox state" explanation was
wrong — verified against the payloads.)

## Fix

1. `normalizeCPO` (and `CPO_ALIASES`) moved from inside `mergeAll` to
   **module scope** in `merge.js` and exported, so both merge paths share
   one implementation instead of each keeping a private copy (the original
   defect was a path that kept a copy *of the pipeline* but forgot this
   step).
2. `sync-country.js` now normalizes at **write time** (plus the
   `borenco→5sarj` fix-up), so the Redis hashes the Go API serves carry the
   same keys the Node merge produces. `normalizeCPO` is idempotent, so the
   merge-time pass over this data is a no-op — no drift between the two
   shapes.
3. **Powerdot key consistency (surfaced by the test):** the curated
   `tools/cpo-top20.json` carried `"power"` while normalization maps the
   raw spellings to `"powerdot"` — so even the Node build was missing the
   Powerdot row (21/22 visible). The curated list now carries `"powerdot"`;
   `gen-cpo-manifest.mjs`'s generated comment updated to match.
4. `test/cpo-normalize.test.mjs` (5 tests): the alias cases that broke
   live, the chop/country/diacritic behaviour, **idempotency**, the raw
   live spellings → Top 20 keys mapping, and a source-level guard that
   **both** merge paths import and apply the helper (the failure class
   being "a path that forgot").

## Impact after deploy + first sync

- Live: 22/22 Top 20 rows (logos + rank order), the "All" list collapses
  from ~600 raw names to the ~580 normalized keys the Node build already
  shows, and the logo manifest resolves for the keys that exist in it.
- The existing Redis data keeps raw keys until each country's next sync
  overwrites its `chargers:<CC>` hash — i.e. fully normalized within one
  refresh cycle. No manual migration needed.

## Also caught: a stale generated list (q8 was missing even in v0.7.3)

The test guards the **shipped** `public/js/cpo-top20.js`, not the curated
input — and in doing so found that v0.7.3 was already shipping without Q8
(the generator was last run against a cache that predated the DK NAP\u2019s
Q8H stations, and the generator drops curated keys with no data). Q8 is back
in the curated list and in the generated file; a future stale regeneration
will now fail the suite instead of silently leaving a hole in the Top 20.

## Verification

* `npm test` 72/72 incl. the new suite.
* Local (Node) build: Top 20 checked → 22/22 rows, all with logos, correct
  display names.
* After the next image deploy + sync: same on `hpcm.nokius.net`.

## Close conditions

* Next image deploy + one full sync cycle on the live cluster: the CPO
  Top 20 shows 22 ranked rows with logos, and the raw-key distinct count
  drops to the Node-shape level.

## Sibling

Same live-vs-dev comparison as issues 121 (badge), 122 (GB secret), 124
(footer). This is the data-keying half of what makes the live CPO panel
look unbranded.
