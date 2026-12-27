# Issue 157 — Upstream outages: GR sync failing (403), MFG TLS cert expired

**GitHub:** #236
**Status:** OPEN — both are upstream-side; our degradation worked as designed
**Found:** 2026-12-27 ~04:50 UTC, investigating "GR and MFG show outdated"
> **LOCAL ONLY** — the full forensics (probe results, endpoint behaviour,
> the WAF analysis) live in `~/.hpcm-issues/issue-157-…md`. This repo copy is
> the scrubbed version: unauthenticated probes against a third-party API are
> not committed to the public repo (sensitive-issue rule).

## GR (live tier, 6-hourly) — static register unreachable (403)
- The 03:00 UTC run failed: the data.gov.gr static-register endpoint
  returned 403. Earlier runs on the same days (15:00, 21:00 UTC) succeeded —
  the block is new, not a long-running condition.
- The live-status overlay (a different host of the same publisher) remained
  reachable; the static register (coordinates/operators/power) has no
  alternate host, so the whole country sync failed.
- A slower pull cadence would not have avoided the block — verified
  locally (see the LOCAL ONLY copy).

## MFG (daily tier) — upstream TLS certificate expired
- The feed's TLS certificate expired 2026-12-26 23:59 UTC (public X.509
  data) — ~3 h before the 03:00 UTC sync. Every fetch now fails TLS
  validation.
- node's fetch surfaces that as a generic "fetch failed", and the retry log
  labelled the attempts "rate limit" — actively misleading. Fixed in this
  release: the provider surfaces the TLS cause explicitly
  ("upstream TLS problem — the feed is down until it renews; no action on
  our side"), and the retry line only claims "rate limit" for real 429s.
- Recovery is on the feed's timeline. We must NOT work around it by skipping
  certificate validation.

## Data impact (graceful degradation, verified)
Both countries kept serving their last-good chargers; only the freshness
flag flipped (fetchedAt cleared, error set). The canary flags the GR
live-tier breach as a failure. No data was lost or blanked.

## Open
1. **09:00 UTC GR tick** — if it fails again, the block is durable, not a
   blip. Then: (a) a note to the publisher (the E-Control report pattern),
   (b) cadence split as damage limitation — structure (coordinates/power)
   48 h + retained, live overlay (on the working host) stays 6-hourly.
   Cadence change only after the block is confirmed durable.
2. **MFG** — watch for the cert renewal; the next 03:00 UTC run
   self-heals. If the lapse lasts days, it joins the publisher-note list.
