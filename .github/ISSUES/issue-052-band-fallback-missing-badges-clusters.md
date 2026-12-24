# Issue 052 — CPO-focus band fallback missing from the badge and cluster stages

> **GitHub:** #111 — mirrors this file (imported 2026-12-24).

**Status:** FIXED
**Severity:** high (wrong count on the map; empty map for the common case)

## Problem

Issue-048 added the per-CPO band fallback (`cpoEffectiveBand` +
`viewEngine.passFor`) so a CPO focus never renders an empty map just
because the CPO has nothing in the selected band. Only `showDiscs` (the
zoom-7+ stage) uses `passFor`; **`showBadges` and `showClusters` still
filter with plain `passes`**. So under a CPO focus:

- A **single-CPO focus zoomed out to the badge tier shows 0** whenever
  the CPO has no charger in the selected band — exactly the empty-map
  case issue-048 was supposed to eliminate (it only worked at zoom 7+).
- A **multi-CPO focus** shows different counts per stage: IONITY+VARO at
  the 400 kW band reads 86 at discs (IONITY's 84 + VARO's 2 at its 350 kW
  fallback band) but 84 at badges/clusters — the same selection, three
  stages, two answers (the issue-051 rule: one selection, one number).

## Fix

`showBadges` and `showClusters` now filter with `passFor` instead of
`passes`. For non-CPO views (all operators, country focus) `passFor` is
identical to `passes`, so only CPO-focused views change — and they now
agree with the disc stage: same fallback band, same count at every zoom
level.

## Verification

- Single-CPO fallback at the badge tier: VARO (max 396 kW) focused at the
  400/450/500 band shows its 2 stations (350 kW fallback band) at zoom 3/4
  and 7, not 0.
- Multi-CPO IONITY+VARO at 400 kW: 86 at badges, clusters and discs.
- All-operators and country views: counts unchanged (no leakage).
