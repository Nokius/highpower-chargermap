#!/usr/bin/env node
/**
 * Canary freshness check — "is the live site serving data that is fresh
 * against each source's own refresh cadence?"
 *
 * The live canary (live-canary.yml) otherwise only proves the site is up
 * and has ≥1000 stations. Stale data still passes that check, so a live
 * feed that has silently stopped refreshing (or a sync job that keeps
 * failing) is invisible. This script closes that gap: it reads the live
 * /api/status and asserts, per source, that the last successful fetch is
 * no older than the data is ALLOWED to be right now, given the schedule.
 *
 * Schedule-aware by construction, so it does NOT false-alarm: the budget
 * for a source is (hours since the most recent scheduled slot for its
 * tier, UTC) + the per-attempt job cap + a drift margin. At 12:00 UTC
 * that is ~3.25h for the live tier (since the 09:00 slot) and ~10.75h for
 * the daily tier (since 03:00); the exact maximums are the value right
 * before a tier's next slot. These are exactly the windows the chart
 * schedules give (charge-map-chart/values.yaml: sync.schedule
 * "0 3 * * *", sync.liveSchedule "0 3/6 * * *"). The drift margin covers
 * the 15min per-attempt job cap (activeDeadlineSeconds: 900), the observed
 * one-hour offset of the IONOS control plane (it runs Europe/Berlin, so
 * the UTC-labeled slots fire ~1h early), and clock skew between the CI
 * runner and the cluster.
 *
 * A live-tier breach is a real problem (the incident this was built for):
 * the run goes red. A daily-tier breach is rarer and lower-impact (a
 * static register being a bit old is not wrong live status), so it only
 * warns. A currently-failing source (error set, no fetchedAt) is flagged
 * too — a dead live feed is the same bug class, and "stale but present"
 * would let it hide.
 *
 * Usage: HPCM_URL=https://hpcm.nokius.net node tools/canary-freshness.mjs
 * Exit 1 on any live-tier breach; exit 0 otherwise (daily-tier breaches
 * only warn).
 */
import { fileURLToPath } from "node:url";
import { SOURCES } from "../app/source-meta.js";
import { providerForCountry } from "../app/merge.js";

// Slots are UTC hours, mirroring the chart's cron expressions. Keep in
// sync with charge-map-chart/values.yaml if the schedules change.
export const SLOTS = { live: [3, 9, 15, 21], daily: [3] };
export const CAP_H = 0.75; // per-attempt job cap (activeDeadlineSeconds: 900)
// Absorbs the observed offset of the IONOS control plane (it runs
// Europe/Berlin, so the UTC-labeled slots fire ~1h early), plus real
// controller/clock skew. 1.5h is the tight value that keeps every healthy
// slot green while a genuinely missed slot still trips within ~4.5h.
export const DRIFT_H = 1.5;

// Worst-case healthy age right now, given a tier: hours since the latest
// slot that has already happened (today's, or — before today's first slot —
// yesterday's last one), plus the cap and drift. E.g. live at 04:00 UTC ->
// 1h since the 03:00 slot -> max 3.25h; live at 02:00 UTC -> 5h since
// yesterday's 21:00 slot -> max 7.25h; daily at 11:57 -> 8.95h since 03:00
// -> max 11.2h.
// Per-tier interval in hours (live = 6, daily = 24); used by the in-slot
// grace below. (frequent has no hour slots — it uses the flat budget.)
const INTERVAL_H = { live: 6, daily: 24 };
export const maxAgeAt = (hourNow, tier = "live") => {
  const slots = SLOTS[tier] || SLOTS.daily;
  const past = [...slots.filter((x) => x <= hourNow), ...slots.filter((x) => x > hourNow).map((x) => x - 24)];
  const since = hourNow - Math.max(...past);
  let budget = since + CAP_H + DRIFT_H;
  // In-slot grace: the latest slot's job may still be RUNNING (it starts at
  // the slot, runs at most CAP_H, plus drift). While it is, the data
  // legitimately still reflects the PREVIOUS slot — up to one full interval
  // old. Without this the canary false-breaches whenever it lands a few
  // minutes after a slot whose job is still running: the */30 cadence hit
  // exactly this in v0.7.11 (09:03 UTC check, budget 2.3 h, the 09:00 FI job
  // finished at 09:06 with data 6 h old → red run for a healthy feed).
  // A genuinely missed slot still trips: once since > CAP_H + DRIFT_H the
  // grace expires (a job can't outlive its deadline, and a failed one sets
  // the row's error, which is caught separately).
  if (since <= CAP_H + DRIFT_H) {
    budget = Math.max(budget, since + (INTERVAL_H[tier] ?? 24));
  }
  return budget;
};

const hourNow = new Date().getUTCHours() + new Date().getUTCMinutes() / 60;
// The 30-min tier runs on the :00/:30 minutes — no hour slots to compute
// against. Worst case is the interval itself plus job run/skew: a flat
// 45-min budget (a dead 30-min cron trips within ~45 min of the last tick).
const MAX_AGE_H = { frequent: 0.75, live: maxAgeAt(hourNow, "live"), daily: maxAgeAt(hourNow, "daily") };

const main = async () => {
  const base = (process.env.HPCM_URL || "https://hpcm.nokius.net").replace(/\/$/, "");

  let status;
  try {
    const r = await fetch(`${base}/api/status`, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    status = await r.json();
  } catch (e) {
    console.error(`✗ cannot read ${base}/api/status (${e.message}) — the site may be down; the liveness check reports that`);
    process.exit(1);
  }

  const sources = status.sources || {};
  if (Object.keys(sources).length === 0) {
    // No source metadata at all — a brand-new deploy with an empty Redis.
    // The canary's ≥1000 gate is already red in this case, so just note
    // and pass.
    console.log("::warning::/api/status has no sources yet (fresh deploy / empty Redis); freshness check skipped");
    process.exit(0);
  }

  const errors = [];
  const warns = [];

  for (const [key, row] of Object.entries(sources)) {
    const tier = row.tier || "daily";
    const max = MAX_AGE_H[tier] ?? MAX_AGE_H.daily;
    const label = `${key} (${row.provider || "?"}, ${tier})`;

    if (row.error) {
      // A source currently failing — exactly the "feed went dead" bug
      // class; it must be visible, not counted as "stale".
      const msg = `${label}: last fetch failed: ${String(row.error).slice(0, 80)}`;
      (tier === "live" || tier === "frequent" ? errors : warns).push(msg);
      continue;
    }
    const ts = row.fetchedAt ? Date.parse(row.fetchedAt) : NaN;
    if (Number.isNaN(ts)) {
      const msg = `${label}: no successful fetch on record`;
      (tier === "live" || tier === "frequent" ? errors : warns).push(msg);
      continue;
    }
    const ageH = (Date.now() - ts) / 3600000;
    if (ageH > max) {
      const msg = `${label}: data ${ageH.toFixed(1)}h old, over the ${tier} budget of ${max.toFixed(1)}h for this time of day`;
      (tier === "live" || tier === "frequent" ? errors : warns).push(msg);
    }
  }

  // Sources the check knows about (from the repo) but the live site no
  // longer reports — a metadata hash that vanished (never synced, or
  // wiped). The response alone cannot tell "never existed" from "still
  // fine". (Extra keys in the response that are not in the repo are
  // harmless leftovers and simply ignored.)
  for (const [provider, s] of Object.entries(SOURCES)) {
    const redisKey = providerForCountry(s.country)?.name === provider ? s.country : provider;
    if (!(redisKey in sources)) {
      const msg = `${redisKey} (${provider}): missing from /api/status — its metadata hash is absent (never synced or wiped)`;
      (s.tier === "live" || s.tier === "frequent" ? errors : warns).push(msg);
    }
  }

  for (const w of warns) console.log(`::warning::${w}`);
  if (errors.length) {
    for (const e of errors) console.log(`✗ ${e}`);
    console.error(`\n${errors.length} live-tier freshness breach(es) — run failing.`);
    process.exit(1);
  }
  console.log(`✓ freshness OK — ${Object.keys(sources).length} sources within their cadence budgets (frequent ≤${MAX_AGE_H.frequent.toFixed(2)}h, live ≤${MAX_AGE_H.live.toFixed(1)}h, daily ≤${MAX_AGE_H.daily.toFixed(1)}h now); ${warns.length} daily-tier warning${warns.length === 1 ? "" : "s"}.`);
};

// Run only when executed directly — importing the module (tests) must not
// hit the network.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await main();
}
