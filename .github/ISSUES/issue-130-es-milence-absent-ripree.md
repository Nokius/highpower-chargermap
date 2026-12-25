> **GitHub:** #201
* Status: open — coverage question, no code change identified
* Area: `app/providers/es-ripree.js` (ES data coverage), issue-095 (Milence = HDV-only CPO)

# Issue 130 — ES: Milence absent from the RIPREE national register

## Question

Milence is in the merged dataset (BE/NL/DK/FR/DE, 33 sites) but **not in ES**.
Is it missing from the Spanish data, or is it genuinely not there?

## Investigation (2026-12-25)

- Merged dataset: `milence` → 33 sites, by country `{BE:5, NL:5, DK:1, FR:12, DE:10}`.
  **0 in ES.** The ES slice (202 chargers, 29 CPOs) has no Milence entry.
- Pulled the **full consolidated RIPREE export** the same way the provider does
  (`POST /Ripree/ExportarInstalaciones/GenerarExcel`,
  `{model:null, soloConsolidado:true}`): **46 MB, 43,890 rows**.
- `milence` appears in **no** `NOMBRE OPERADOR` value (168 distinct operators:
  Iberdrola 10,861 points, Repsol 6,648, Endesa X 5,688, Wenea 1,352/570,
  IONITY 154, Allego 122, …) and in **no** `NOMBRE INSTALACION` value.

**Conclusion:** not a provider bug — the national register does not carry
Milence under any name. Two possibilities remain:

1. **Milence does not operate in Spain yet.** Nothing to fix; the entry would
   appear automatically on the next sync if they register (the provider keys
   by the register's operator name, no allowlist).
2. **Their Spanish sites are registered under another legal entity** (a local
   subsidiary or partner). Finding that would mean a research pass over the
   register's operator list — the long tail (sub-100-point entries) is where
   a new entrant would sit — and mapping the winner into the CPO research.

## Re-check recipe (no code change needed)

```bash
# same call as app/providers/es-ripree.js load()
curl -s -X POST 'https://energia.serviciosmin.gob.es/Ripree/ExportarInstalaciones/GenerarExcel' \
  -H 'content-type: application/json' -d '{"model":null,"soloConsolidado":true}' \
  | iconv -f UTF-16LE -t UTF-8 | grep -ci milence   # operator OR name column
```

Re-run this (or the same check inside the provider's `load()`) whenever the
question comes up again, or fold it into a periodic coverage audit. If a hit
appears, confirm it is the operator (not just a site named after someone) and
add the mapping to `tools/research/cpo-rest.json` if the register spelling
differs from the map key `milence`.

## Note for the HDV work

Milence is the map's only **HDV-only** CPO (issue-095 G). An absence from ES
is therefore not a data-loss concern (trucks don't need a map that omits a
country they can't charge in), but if the operator enters the Spanish market
it becomes a coverage story for the HDV-only fleet.
