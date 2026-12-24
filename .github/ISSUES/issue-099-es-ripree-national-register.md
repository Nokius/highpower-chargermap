# Issue 099 — Spain: run the MITECO RIPREE national register (datos.gob.es), keyless

> **GitHub:** #161 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) — provider wired, all 43,800 rows parse, 202
chargers ≥300 kW in the dataset, Spanish CPOs branded
**Source:** user request — "integrate Spain as a proper country, update all the
docs, make sure everything works."

## Problem

Spain was listed under "Not live yet" with a blocking note ("bulk lacks
power/connector; 9,800 detail calls needed"). That note came from an early
look at the **geoportalgasolineras.es fuel-station list**, which is a
different, thinner dataset. The real national register — **MITECO RIPREE**
(datos.gob.es dataset `e05068001`) — is keyless and complete: one export call
returns every charging point **with power and connector**, in a single bulk
file. So Spain had no machine-readable path only because the right endpoint
hadn't been found.

## Fix (done)

- **New provider** `app/providers/es-ripree.js`. One `POST` to
  `https://energia.serviciosmin.gob.es/Ripree/ExportarInstalaciones/GenerarExcel`
  with body `{"model":null,"soloConsolidado":true}` (no auth) returns the whole
  register as one **~46 MB UTF-16LE (BOM) semicolon-delimited CSV**, one row
  per charging point (43,824 rows / 12,239 sites). The provider groups rows by
  `COD.INSTALACION` into one charger per site (strongest DC kW), keeps the DC
  connector standards, and maps the register's `ESTATUS` (a static
  "OPERATIVO" flag — *not* live availability) to `unknown`, so the UI never
  shows a false green. It is a **daily-tier** source (the catalogue declares
  update frequency "IRREG").
- **A bespoke per-field CSV parser** was required. Three format quirks broke
  a naive parser:
  1. coordinates arrive Excel-formula-escaped — `LATITUD` = `="38.3466000"` —
     so the leading `=` and the quotes must be stripped before `Number()`;
  2. `POTENCIA MAXIMA` is `"350,00 kW"` — comma decimal plus a unit suffix;
  3. the file mixes **genuinely-quoted** fields (`"LECTOR RFID, …"`) with
     **unquoted fields that contain literal quotes** (the `="38.346"` escapes
     start with `=`, so they are unquoted). A whole-stream quote toggle
     misreads the `="…"` cases and swallows line breaks — it parsed only
     **7,961 of 43,824** rows. The fix follows RFC 4180 **field-start**
     semantics: a field is quoted only if its *first* character is `"`;
     otherwise it runs to the next `;`/line break with `"` treated as literal.
     After the fix all **43,824** rows parse (≈1.7 s).
- **Data rule + dedupe** applied by the existing merge/sync layer: 5,421 DC
  sites → **238 DC ≥300 kW** → **202** after the coordinate backstop, max
  **1.0 MW**, including **3 Canary sites**. The per-country plausibility box
  (`EUROPE_BOX.ES` = `[27.4, 43.9, -18.4, 4.6]`) spans mainland + Balearics +
  Canaries, holding the isles the way the PT box holds the Azores and Madeira.
- **Operator identity.** The register spells IBERDROLA's retail fleet
  "IBERDROLA CLIENTES" (first word → key `iberdrola`) and its BP-Pulse arm
  "CHARGING TOGETHER" (key `charging`) — one company. `iberdrola` is folded
  into the already-branded `charging` entry ("IBERDROLA | BP PULSE") via a new
  `iberdrola → charging` entry in `CPO_ALIASES` (merge.js), so the filter shows
  one row with one logo/site link. "(ZUNDER) Grupo Easychargar SA" is unwrapped
  in the provider (`stripParens`) so it lands on the existing `zunder` key
  instead of a stray `(zunder)`.
- **CPO branding** for the new Spanish operators (manifest + 32×32 logos):
  **Endesa** (site favicon), **Wenea** (its "W" mark, from wenea.com),
  **Repsol** (site favicon) and **Remo** (site favicon) get logos + their real
  domains (`endesa.com`, `wenea.com`, `repsol.com`, `me-remo.com`). The
  register's "CHARG-ELECTRA SPAIN SL" is the Electra brand, so a
  `charg-electra → electra` alias folds it onto the existing Electra row
  (logo + go-electra.com). "IBERDROLA | BP PULSE" is one CPO across ES
  (RIPREE) and PT (Mobi.e) — it carries a per-country `domains` map so the
  detail card links `iberdrola-bppulse.es` or `iberdrola-bppulse.pt` by the
  charger's country (the Eviny pattern). IONITY / Zunder / Fastned / Cepsa /
  Charging Together already had logos.
- **Docs + wiring:** `OWNERSHIP`/`PROVIDERS`/`EUROPE_BOX` in merge.js,
  `es-ripree` in source-meta.js (daily tier), ES in the Go API country set is
  automatic (built from `metadata:refresh`), `ES` added to the Helm
  `countries` list (daily cadence) and a `sync-es` service to docker-compose.
  Prose counts bumped for the new EU member: **15→16 EU, 19→20 countries**
  (tagline, /sources lead, app.js comment, README — guarded by the
  coverage-strings test), the "Not live yet" list drops 12→11, and the
  DATA_SOURCES.md country row + cadence doc flip ES to live.

## Verification

- `node --test test/` → **41/41 pass** (new alias test for `iberdrola →
  charging`).
- Full pull: 43,824 rows → 12,239 sites → 5,421 DC sites → **238 DC ≥300 kW**
  → **202** after dedupe. Top: CHARGING TOGETHER (IBERDROLA) 46, IONITY 43,
  IBERDROLA 22, ENDESA 22, Wenea 15, Zunder 12, Repsol 5. Connectors
  CCS2 + CHAdeMO. All status `unknown` (static register). Canary sites
  present. Dataset total 13,005 → ~13,207.
- Coverage-strings test green: tagline "16 EU + …", /sources lead "20
  countries: 16 EU member states …", 24 sources.

## Notes

- Keyless: **nothing to add to the deploy Secret** (contrast with the
  token-gated UK/NO/AT/BE sources).
- The map's default `fitBounds` view extends ~4° further south (Canaries,
  lat ~28) than before — a modest shift on an already 38°-tall view; it is
  clamped to the existing `EU_ZOOM = 5` start, so the initial framing is
  essentially unchanged.
