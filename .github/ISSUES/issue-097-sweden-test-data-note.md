# Issue 097 — Flag Sweden as test data on the sources page

**Status:** FIXED (2026-12-23)
**Source:** user request (2026-12-23): "add a note for Sweden similar to
Norway and UK that we only have currently only test data"

## Problem

The Sweden feed (TrafficData.SE → Eco-Movement DATEX II) is presented as a
normal live source, but Trafikverket's own catalogue labels the only resource
**"TEST – Eco-Movement Charging infrastructure data – Static"** — a snapshot
with no live status, not the published national register data.

## Fix

- **`/sources` page** (end-user, static hint below the live table, same style
  as the UK and Norway notes): "Sweden: what we currently have is **test
  data**. Trafikverket's own catalogue labels the feed 'TEST – Eco-Movement
  Charging infrastructure data – Static': a snapshot with no live status.
  Only the chargers ≥300 kW (~16) make it onto the map — the full Swedish
  picture will appear once the register's real data feed is published."
  (The hint sits after `<!-- end generated table -->`, so the table
  generator can't clobber it.)
- **`app/source-meta.js`**: the SE `desc` (API metadata, previously said
  "Live resource resolved via…") now states it is test data.
- **`DATA_SOURCES.md`**: the SE row status changed from "✅ live" to
  "⚠️ live (test data)" with the catalogue label quoted, and the counts
  refreshed (678 sites → 16 DC ≥300 kW).

Verified live in Chromium: the note renders under the Norway note on
/sources. All 39 tests pass.
