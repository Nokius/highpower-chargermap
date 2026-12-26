# Issue 152 — TR: EPDK register renamed ZES to Electrip

> **GitHub:** #228

> Status: **FIXED** (2026-12-26, on `dev`) — upstream rebrand; alias + docs + test landed

## Symptom
The TR CPO list showed the former **ZES** network as **Electrip**. Reported by the
operator during a data review.

## Root cause
Upstream. The EPDK national register (`apigateway.epdk.gov.tr/sarjIstasyonlari/`)
changed the registered operator name (`sarjAgiIsletmecisiUnvan`) of the ~152
stations that were filed under ZES. The provider takes that field verbatim and
`normalizeCPO` chops the first word — so the map followed the register.
The `zes` key is now absent from the data; `electrip` carries the fleet.
(Research suggests a rebrand to electripglobal.com.)

## What the map does (and doesn't) about rebrands
- The operator name is **data, not config** — the map mirrors the register and
  does not second-guess the publisher. Rebranding is therefore a data change,
  not a bug.
- `CPO_ALIASES` (app/merge.js) is applied at **write time**, so an aliased key
  (`zes`) can never surface as a live key. The alias makes any pre-rebrand raw
  value from the feed land on the one current key.
- The generator (`gen-cpo-manifest.mjs`) builds `cpo-logos.js` from the keys in
  the current cache; once no data carries `zes`, its entry (and the logo file)
  are orphan-pruned. `electrip` already had a committed logo, so it renders.
- A **client** holding a pre-rebrand payload will show a letter badge (no logo)
  for those rows until it refetches — identical to every prior rebrand handled
  this way (q8h→q8, bilkraft→eviny, edri→e.on). No action needed; it clears on
  the next client data load.

## Fix (on dev)
- `app/merge.js`: `zes: "electrip"` in `CPO_ALIASES`
- `test/cpo-normalize.test.mjs`: a pre-rebrand TR spelling must normalize to
  `electrip` (plus the idempotency sample)
- generator run: `cpo-logos.js` regenerated — `zes` entry pruned,
  `logos/zes.png` orphan-removed; only that one logo file changed (verified
  against a backup; no other logo lost — the issue-129 regression is guarded
  by the diff review)
- docs: DATA_SOURCES.md (TR row), the `tr-epdk.js` header, the
  `future-sources.md` provenance note, and the research JSON (`zes` entry
  dropped; `electrip` note now mentions TR)

## Verification
- node suite 8/8 (incl. the new alias assertion); cache shows 0 `zes` / 152
  `electrip`
- the live site is unaffected (already showing Electrip); this commit keeps the
  dev→main delta honest for the rebrand
