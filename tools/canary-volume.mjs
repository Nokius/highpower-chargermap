#!/usr/bin/env node
/**
 * Canary volume check — "did the deploy change the data any of us will
 * notice?" (issue-143 follow-up: the v0.7.6 HDV gap showed that a deploy
 * can change what the map shows — markers, HDV marks, CPO keys — and the
 * freshness canary is blind to that class, because a *correctly refreshed*
 * dataset can still differ from the one users had.
 *
 * This script keeps a per-version record of what the live site serves
 * (per-country marker counts + per-country HDV counts) and compares each
 * run against the PREVIOUS recorded version:
 *
 *   - first sighting of a version  -> record the baseline, report it.
 *   - a later version              -> compare country by country. A country
 *                                      may grow (new data, new source) but a
 *                                      DROP is flagged: it means a country
 *                                      contributed fewer markers than the
 *                                      previous release did (a provider
 *                                      regression, a dropped filter, a
 *                                      dedupe that ate real sites). A country
 *                                      that disappears entirely is a gap and
 *                                      fails too. HDV counts get the same
 *                                      check (they can legitimately change —
 *                                      new signals — so HDV drops WARN rather
 *                                      than fail; marker drops FAIL).
 *
 * Exit 1 on a marker drop or a missing country (live-tier failure in the
 * canary); exit 0 otherwise (warnings included in the report).
 *
 * State: a small local JSON in /tmp is enough for a CI runner (the record
 * also lives in the run log), but CHARGEMAP_VOLUME_STATE can point it at a
 * durable path. The record is per version, so it stays small and is never
 * silently stale: an old baseline only compares against a newer version.
 *
 * Usage: HPCM_URL=https://hpcm.nokius.net node tools/canary-volume.mjs
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PROVIDERS, OWNERSHIP } from "../app/merge.js";

const URL = process.env.HPCM_URL || "https://hpcm.nokius.net";
const HERE = dirname(fileURLToPath(import.meta.url));
const STATE_FILE =
  process.env.CHARGEMAP_VOLUME_STATE ||
  join(HERE, ".canary-volume-state.json");

/** owner provider for each country (the per-country row in /api/status) */
function ownerFor(cc) {
  return Object.keys(PROVIDERS).find((name) =>
    (PROVIDERS[name]?.countries || []).includes(cc)
  );
}

/** per-country counts from a /api/status + /api/chargers pair */
async function sample() {
  // Two shapes coexist across the deploy boundary:
  //   Go API (v0.7.6, k8s): sources keyed by COUNTRY ("SE") + provider name
  //     for secondaries, top-level cacheBuiltAt, no version field.
  //   Node server (dev / single-container): sources keyed by provider name,
  //     top-level fetchedAt + version.
  // Both are handled: a source row is found under its country code OR its
  // provider name, whichever the build uses.
  const status = await (await fetch(`${URL}/api/status`)).json();
  const chargers = await (await fetch(`${URL}/api/chargers`)).json();
  const perCountry = {};
  for (const cc of Object.keys(OWNERSHIP)) {
    const owners = [ownerFor(cc), ...(cc === "GB" ? ["gb-mfg"] : [])];
    let kept = 0;
    for (const name of owners) {
      const row = status.sources?.[cc] || status.sources?.[name];
      kept += Number(row?.kept ?? 0);
    }
    perCountry[cc] = {
      kept,
      hdv: chargers.filter((c) => c.country === cc && c.hdv).length,
      total: chargers.filter((c) => c.country === cc).length,
    };
  }
  // Version identity: the Node build reports version/commit; the Go build
  // only reports cacheBuiltAt. Either is a stable per-deploy identity.
  const version =
    status.version?.version ||
    status.version?.commit ||
    status.cacheBuiltAt ||
    status.fetchedAt ||
    "unknown";
  return {
    version,
    fetchedAt: status.fetchedAt || status.cacheBuiltAt,
    count: status.count ?? chargers.length,
    perCountry,
  };
}

const fail = (msg) => {
  console.error(`volume: FAIL — ${msg}`);
  process.exit(1);
};
const warn = (msg) => console.warn(`volume: WARN — ${msg}`);

// Read prior state (may not exist on the first run for a version).
let state = {};
try {
  state = JSON.parse(await readFile(STATE_FILE, "utf8"));
} catch {
  /* first run */
}

const cur = await sample();
console.log(
  `volume: live ${URL} v${cur.version} — ${cur.count} markers, sampled ${new Date().toISOString()}`
);

const last = state.last;
if (last && last.version !== cur.version) {
  // Compare against the PREVIOUS version's record.
  let drops = 0;
  let gaps = 0;
  let hdvDrops = 0;
  const lines = [];
  for (const cc of Object.keys(OWNERSHIP)) {
    const a = last.perCountry?.[cc];
    const b = cur.perCountry?.[cc];
    if (!a) continue; // not recorded before — nothing to compare
    if (!b || b.total === 0) {
      gaps++;
      fail(`country ${cc} disappeared after the v${last.version} -> v${cur.version} deploy (had ${a.total} markers)`);
    }
    if (b.total < a.total) {
      drops++;
      lines.push(`${cc}: ${a.total} -> ${b.total} markers (-${a.total - b.total})`);
    } else if (b.total > a.total) {
      lines.push(`${cc}: ${a.total} -> ${b.total} (+${b.total - a.total}, growth)`);
    } else {
      lines.push(`${cc}: ${a.total} (unchanged)`);
    }
    if (a.hdv > 0 && b.hdv < a.hdv) {
      hdvDrops++;
      warn(`${cc}: HDV marks ${a.hdv} -> ${b.hdv} (expected only if a signal was deliberately removed)`);
    }
  }
  console.log(`volume: v${last.version} -> v${cur.version} comparison:`);
  for (const l of lines) console.log("  " + l);
  if (hdvDrops === 0 && drops === 0) console.log("  (HDV marks: no regressions)");
  if (drops > 0) {
    console.error(`volume: FAIL — ${drops} countr${drops === 1 ? "y" : "ies"} serve fewer markers than v${last.version}: ${lines.filter((l) => l.includes("->") && !l.includes("growth") && !l.includes("unchanged")).join("; ")}`);
    process.exit(1);
  }
} else if (!last) {
  console.log(`volume: first baseline for v${cur.version} — recorded`);
} else {
  console.log(`volume: v${cur.version} already recorded — no new version to compare`);
}

// Record this version's sample (the baseline for the next deploy).
state.last = {
  version: cur.version,
  fetchedAt: cur.fetchedAt,
  recordedAt: new Date().toISOString(),
  count: cur.count,
  perCountry: cur.perCountry,
};
await mkdir(dirname(STATE_FILE), { recursive: true });
await writeFile(STATE_FILE, JSON.stringify(state, null, 2));
console.log(`volume: state saved to ${STATE_FILE}`);
process.exit(0);
