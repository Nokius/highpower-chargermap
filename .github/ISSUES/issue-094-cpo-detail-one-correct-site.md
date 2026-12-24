# Issue 094 — CPO detail card: one correct website, not a list of all of them

> **GitHub:** #156 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23)
**Source:** user request (the Eviny card showed DE + NO + DK links stacked)

## Problem

The CPO detail card is an aggregate ("everything this operator contributes to
the dataset"). For a CPO that runs a different website per country (Eviny:
eviny.de / hurtiglading.eviny.no / eviny.dk), issue-075's per-country `domains`
made the card list **one link per country** — a flag row of every URL. The user
wants a single, correct URL, not the list.

## Fix

The card is now **country-aware**:

- **Opened from a charger's map popup** → we know that charger's country, so a
  per-country CPO links the one for *that* charger (a Danish Eviny charger →
  `eviny.dk`, a Norwegian one → `hurtiglading.eviny.no`).
- **Opened from the CPO filter list** (the whole operator, no single country)
  → the manifest's main `domain` is shown (Eviny → `eviny.de`).

`cpoSite(cpo, country)` already resolved per-country `domains` first and fell
back to `domain`, so `openCpoDetail(cpo, country)` now takes the country,
renders exactly one `.cpd-site` link, and the per-country `.cpd-sites` row (and
its CSS) is deleted. The popup's CPO name carries `data-country` so the
delegated click passes it; the filter-list button passes none.

Non-multi-country CPOs are unaffected (the `country` arg is ignored when there
is no `domains` map, so their single link is unchanged).

Verified in Chromium through the real delegated handler: filter-list →
`eviny.de`; DK/NO/DE charger popups → `eviny.dk` / `hurtiglading.eviny.no` /
`eviny.de`, each a single link, no flag row.
