# Issue 157 — Upstream outages: GR behind a WAF 403, MFG TLS cert expired

**GitHub:** #236
**Status:** OPEN — both are upstream-side; our degradation worked as designed
**Found:** 2026-12-27 ~04:50 UTC, investigating "GR and MFG show outdated"

## GR (live tier, 6-hourly) — WAF 403 on data.gov.gr
- 03:00 UTC run failed: `GET data.gov.gr/…/gr.idro.static.data.latest.json → 403`.
- Probed from the cluster's own egress AND from a residential IP: the CKAN
  catalogue and the static register on data.gov.gr both 403 with an
  anti-bot interstitial; a browser user-agent is blocked too. So it is
  IP-reputation-based (datacenter clients), all-or-nothing, new in the last
  ~7 h (the 15:00 and 21:00 runs on the same days succeeded).
- The same publisher's other host (electrokinisi.yme.gov.gr, the live-status
  overlay) serves 200 OK from the same IPs. The static register (structure:
  coordinates/operators/power) exists ONLY on the blocked host — no alternate
  leg available.
- Slower cadence would not have avoided it: one request today also 403s.

## MFG (daily tier) — upstream TLS certificate expired
- The cert on opendata.motorfuelgroup.net (Sectigo DV) had
  notAfter 2026-12-26 23:59:59 UTC — expired ~3 h before the 03:00 UTC sync.
- node's fetch rejects it as a generic "fetch failed"; the sync log labelled
  the retries "rate limit" (wrong — it was never a 429). Fixed: the provider
  now surfaces `err.cause` (CERT_HAS_EXPIRED) with an explicit
  "upstream TLS problem — recovers when the feed renews" message, and the
  retry log only claims "rate limit" for actual 429s.
- Recovery is on MFG's timeline; we must NOT work around it by skipping
  certificate validation.

## Data impact (graceful degradation, verified)
Both countries kept serving their last-good chargers; only the freshness
flag flipped (fetchedAt cleared, error set). The canary flags the GR live-tier
breach as a failure. No data was lost or blanked.

## Open
1. **09:00 UTC GR tick** — if it 403s again, the WAF block is durable, not a
   blip. Then: (a) note to the publisher (the E-Control report pattern),
   (b) cadence split as damage limitation — structure (coordinates/power)
   48 h + retained, live overlay (10-min publication, on the working host)
   stays 6-hourly. Cadence change only after the block is confirmed durable.
2. **MFG** — watch for the cert renewal; the next 03:00 UTC run self-heals.
   If the lapse lasts days, it goes on the same publisher-note list.
