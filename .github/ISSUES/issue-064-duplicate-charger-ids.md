# Issue 064 — Duplicate charger ids let one CPO's stations render as another's (IONITY filter shows Shell)

> **GitHub:** #123 — mirrors this file (imported 2026-12-24).

**Area:** Data layer (provider id generation) + dataset integrity
**Status:** FIXED
**Reported by:** user (2026-12-23)

## Bug

With the IONITY filter active in the Netherlands, two stations that are
**Shell Recharge** sites appeared as IONITY:

- `nl:ndw:19` — "Shell Recharge NL0023 - Shell De Slaag"
- `nl:ndw:50` — "Shell Recharge NL0032 - Shell Hank"

## Root cause

NDW's OCPI feed mints `loc.id` **per party (per operator), not globally**:
it re-uses small integers inside each operator's own sequence. In the raw
feed, **1,008 id values are shared by multiple locations** (2,219
locations), and every one of those collisions spans different operators —
loc id 19 alone belongs to IONITY (Apeldoorn-Zuid), Shell (De Slaag),
Ubitricity and Velian stations at four different places.

The client keeps its markers in a `Map` keyed by `charger.id`, and the Go
API keys the per-country Redis hash on `id` — so a shared id means
**last-write-wins**: the IONITY charger looked up `markers.get("nl:ndw:19")`
and got the Shell marker (wrong logo, wrong position). The IONITY stations
behind those ids (Apeldoorn-Zuid, Best) were silently missing from every
view. In the served dataset (DC ≥ 300 kW only) exactly two collision pairs
survived: `19` and `50`, both IONITY↔Shell.

## Fix

1. **`app/providers/ndw-ocpi.js`** — the charger id is now
   `nl:ndw:<party_id>:<loc.id>`. `party_id` is the OCPI party a location
   belongs to, is populated for all 82,277 records, and
   `(party_id, loc.id)` is unique across the whole feed (verified against
   the live feed). This fixes the root cause at the source.
2. **`app/merge.js` → `ensureUniqueIds()`** — a provider-agnostic
   backstop applied to the final merged list (and to `sync-country.js` for
   the Go/Redis path): if any provider ever ships colliding ids again, the
   duplicates are disambiguated (`-2`, `-3`, …) and a warning names the
   provider, instead of one station silently overwriting another. This is
   the "no more of this kind of case with other CPOs" guarantee.
3. **`test/unique-ids.test.mjs`** — CI test: `ensureUniqueIds` resolves
   collisions, `ndwChargerId` is stable+unique for colliding `loc.id`s
   from different parties, and (when the cache exists) every id in
   `data/cache.json` is unique.

## Verification

- Full raw feed: 82,277 locations → 82,277 unique `party_id:loc.id` keys
  (max multiplicity 1); `party_id` present on 100% of records.
- Re-merged dataset (10,690 chargers): **0 duplicate ids**; the former
  `nl:ndw:19`/`nl:ndw:50` pair is now `nl:ndw:IOY:19` (IONITY
  Apeldoorn-Zuid) vs `nl:ndw:TNM:19` (Shell De Slaag) etc. — four
  distinct markers at four locations.
- Playwright: IONITY focus in NL now renders IONITY markers only at the
  De Slaag / Hank area (Fastned + Shell neighbours are not IONITY and stay
  out of the filter); `nl:ndw:IOY:19` / `nl:ndw:IOY:50` resolve to
  IONITY discs.
- Full 041–058 regression re-run: zero FAILs.
