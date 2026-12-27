/**
 * Per-country sync worker (micro-service mode).
 *
 * Runs in the "owner + optional secondaries" model: each worker loads the
 * provider that OWNS COUNTRY plus any secondary providers registered for
 * that country (GB has two — gb-eco-movement and gb-mfg, issue-067), writes
 * the combined, de-duplicated chargers to Redis (HSET chargers:<COUNTRY>),
 * then publishes a refresh message so the Go API drops its in-memory cache.
 *
 * Freshness metadata is written per provider: the owner under
 * `metadata:sources:<COUNTRY>` (as before, e.g. metadata:sources:GB) and
 * each secondary under `metadata:sources:<provider name>` (e.g.
 * metadata:sources:gb-mfg) so the /sources page shows one row per source.
 * The Go API's country list is built from `metadata:refresh` (one key per
 * country) and ignores the suffixed rows.
 *
 * The dataset rule is applied here, mirroring merge.js for the single-
 * container mode: DC-only and a known power of at least MIN_KW.
 *
 * Env:
 *   COUNTRY   ISO-2 country code (CH, FI, NL, …)
 *   REDIS_URL default redis://localhost:6379
 */
import "./env.js"; // local .env (git-ignored) — must precede provider imports
import { redis } from "./redis-client.js";
import { PROVIDERS, COUNTRY_TO_PROVIDER, providerForCountry, providersForCountry, passesDataRule, dedupeChargers, ensureUniqueIds, normalizeCPO, MIN_KW } from "./merge.js";
import { sourceForProvider, TIERS } from "./source-meta.js";
import { failureReason } from "./sync-reasons.js";
import { classifySyncRun } from "./sync-outcome.js";
import { appendHdvHistory } from "./hdv-history.js";
import { stampHdvCpoTiers } from "./hdv-cpos.mjs";

const COUNTRY = (process.env.COUNTRY || "").toUpperCase();
if (!COUNTRY) {
  console.error("COUNTRY env var required (ISO-2 code, e.g. CH)");
  process.exit(1);
}

const entry = providerForCountry(COUNTRY);
if (!entry) {
  console.error(`No owner registered for ${COUNTRY} (known countries: ${Object.keys(COUNTRY_TO_PROVIDER).sort().join(", ")})`);
  process.exit(1);
}
// Owner first, then any secondaries (e.g. gb-mfg for GB), in registration
// order. Each provider keeps its own load() (tokens, cadence, retained
// state) and its own failure path below.
const providers = providersForCountry(COUNTRY).map((name) => ({ name, provider: PROVIDERS[name] }));

// State carried across runs (in single-container mode this lives in
// cache.json; the worker persists the same thing in Redis): the previous
// chargers (so a decoupled-cadence source like FR can re-join a fresh
// status feed onto its retained structure instead of re-pulling the whole
// register — issue-016) and each provider's `retained` state.
let prevChargers = [];
try {
  const prev = await redis.hGetAll(`chargers:${COUNTRY}`);
  prevChargers = Object.values(prev).map((v) => {
    try {
      return JSON.parse(v);
    } catch {
      return null;
    }
  }).filter(Boolean);
} catch {
  prevChargers = [];
}
const retainedByProvider = {};
for (const { name } of providers) {
  try {
    const r = await redis.get(`retained:${COUNTRY}:${name}`);
    if (r) retainedByProvider[name] = JSON.parse(r);
  } catch {
    retainedByProvider[name] = {};
  }
}

// Load every provider for the country. One bad provider must not blank the
// whole country: the good ones still update the hash, and the bad one's
// previous chargers are re-served (they are part of prevChargers and its
// row is rewritten as a failure below).
const perProvider = [];
for (const { name, provider } of providers) {
  // Per-provider cadence (issue-149/#223): a country can mix tiers (GB: four
  // 30-min OCPI feeds + two daily rate-limited feeds). Each provider is pulled
  // only when its OWN tier says it is due; a provider whose window has not
  // elapsed is skipped — its last-good chargers are re-served (the same
  // re-serve path a failed provider uses) and its metadata row is left
  // untouched, so its real last-fetch time (and thus its tier's freshness) is
  // preserved. The single-container server makes the same per-source decision
  // in server.js (isDue), so both modes agree on which providers are fresh.
  // First-ever run has no fetchedAt → lastFetch is 0 → every provider pulls.
  const src = sourceForProvider(name) || {};
  const tier = TIERS[src.tier || "daily"] || TIERS.daily;
  const metaKey = name === entry.name ? COUNTRY : name;
  const meta = await redis.hGetAll(`metadata:sources:${metaKey}`);
  const lastFetch = meta.fetchedAt ? new Date(meta.fetchedAt).getTime() : 0;
  const reserved = prevChargers.filter((c) => c.provider === name);
  if (lastFetch > 0 && Date.now() - lastFetch < tier.intervalMs) {
    console.log(`Sync ${COUNTRY}: ${name} not due (tier ${src.tier || "daily"}, fetched ${Math.round((Date.now()-lastFetch)/60000)} min ago) — re-serving last-good`);
    perProvider.push({ name, chargers: reserved, final: [], publishedAt: null, newRetained: retainedByProvider[name] || {}, skipped: true, error: null });
    continue;
  }
  try {
    const { chargers, publishedAt, retained: newRetained } = await provider.load({
      retained: retainedByProvider[name] || {},
      prevChargers,
    });
    // Same dataset rule as merge.js (passesDataRule): DC-capable, power >=
    // MIN_KW, and a plausible coordinate for this country (issue-019).
    const final = chargers.filter((c) => c.country === COUNTRY && passesDataRule(c));
    perProvider.push({ name, chargers, final, publishedAt, newRetained, error: null });
  } catch (err) {
    console.error(`Sync ${COUNTRY}: provider ${name} failed: ${err.message}`);
    perProvider.push({ name, chargers: [], final: [], publishedAt: null, newRetained: null, error: err.message });
  }
}

const good = perProvider.filter((p) => !p.error && p.final.length);
// A failed provider re-serves its last good chargers (the same rule the
// single-container merge uses, so both modes behave alike: the map never
// loses a fleet while one source is down — its markers just keep their last
// fetched status until the provider recovers).
// Providers that did not pull fresh this run: a genuine error, or a tier
// skip (its window has not elapsed — issue-149/#223). Both re-serve their
// last-good chargers so a country's map is never missing a slower feed.
const notFresh = perProvider.filter((p) => p.error || p.skipped);
for (const p of notFresh) {
  p.reserved = p.reserved || prevChargers.filter((c) => c.provider === p.name);
}
// Same de-dupe as merge.js so both modes produce the same map (one marker
// per ~11 m point, strongest charger wins) across ALL of the country's
// providers — successful pulls plus the re-served chargers of failed ones —
// with the unique-id backstop (issue-064) so a colliding provider id can
// never overwrite a station inside the Redis hash (keyed by id). A fresh
// pull of a provider outranks its own re-served copy (dedupeChargers keeps
// the first occurrence; fresh chargers come first).
//
// CPO normalization is applied here — at WRITE time — because this is the
// path that feeds the Go API, and the Go API serves the Redis values
// verbatim. The single-container merge normalizes at merge time (merge.js);
// the k8s path must do the same, or the map served by the Go API carries raw
// operator names ("circle k") that never match the CPO_TOP20 / logo keys the
// front end filters on (issue-125). normalizeCPO is idempotent, so the
// merge-time pass over this data is a no-op.
const combined = [...good.flatMap((p) => p.final), ...notFresh.flatMap((p) => p.reserved || [])];
const final = ensureUniqueIds(dedupeChargers(combined)).map((c) => {
  c.cpo = normalizeCPO(c.cpo);
  if (c.cpo === "borenco") c.cpo = "5sarj";
  return c;
});
// F/E (issue-095): mark HDV sites in the exact set we are about to persist,
// so /api/chargers serves the flag and the history below counts what is live.
stampHdvCpoTiers(final);

// Per-provider freshness metadata for the data-sources page / /api/status:
// when we last fetched, when the publisher last published, the tier,
// counts and (on failure) the error. The owner keeps the plain country key
// (backwards compatible with the Go API and the status contract);
// secondaries use their provider name as the key so both appear as rows.
const srcOf = (name) => sourceForProvider(name) || {};
for (const p of perProvider) {
  // A tier-skipped provider was NOT fetched this run; overwriting its row
  // would stamp fetchedAt=now and make its own tier consider it always fresh
  // (it would never be re-pulled). Leave the row — and its real last-fetch
  // time and counts — exactly as the last provider that actually pulled it.
  if (p.skipped) {
    // Keep the row's real fetchedAt/counts/error; just sync the tier from
    // the registry so a cadence change (issue-149/#223) is visible now.
    const skSrc = srcOf(p.name);
    const skKey = p.name === entry.name ? COUNTRY : p.name;
    await redis.hSet(`metadata:sources:${skKey}`, { tier: skSrc.tier || "daily" });
    continue;
  }
  const src = srcOf(p.name);
  const metaKey = p.name === entry.name ? COUNTRY : p.name;
  await redis.del(`metadata:sources:${metaKey}`);
  await redis.hSet(`metadata:sources:${metaKey}`, {
    provider: p.name,
    country: COUNTRY,
    countryLabel: src.countryLabel || "",
    publisher: src.publisher || "",
    source: src.source || "",
    url: src.url || "",
    desc: src.desc || "",
    tier: src.tier || "daily",
    fetchedAt: p.error ? "" : new Date().toISOString(),
    publishedAt: p.error ? "" : p.publishedAt || "",
    fetched: String(p.chargers.length),
    kept: String(p.final.length),
    // Only genuine fetch failures land here; a provider that loaded fine
    // but kept nothing below the dataset rule is NOT an error (issue-119 —
    // the log line and the sources-page note explain that case instead, and
    // a red "outdated" badge for healthy MT would be a lie). Kept exactly
    // `p.error || ""` on purpose.
    error: p.error || "",
  });
}

// Outcome (issue-158/#237): a run with genuine provider failures exits 1
// (cron alerts, last-good data stays served); a run where every provider was
// correctly tier-skipped (or pulled-but-kept-nothing) is a healthy steady
// state, NOT a failure — before the fix, `!good.length` treated "all
// skipped" as "all failed" and crash-looped the kick jobs.
const outcome = classifySyncRun(perProvider);
if (!outcome.ok) {
  console.error(outcome.message);
  await redis.quit();
  process.exit(1);
}
// If nothing pulled fresh this run there is nothing new to write: the
// re-serve equals the existing hash. Skip the del+rewrite (and the HDV
// append) but still PUBLISH, so the Go API's in-memory cache — which only
// rebuilds on the `chargers:refresh` pub/sub signal — reflects the
// metadata rows written above.
if (outcome.nothingAdvanced) {
  await redis.publish("chargers:refresh", COUNTRY);
  console.log(
    `Sync ${COUNTRY}: nothing due (all providers within their tier windows) — last-good state kept, cache signalled`,
  );
  await redis.quit();
  process.exit(0);
}

// Write the combined set (fresh pulls + re-served chargers of failed
// providers), so a partial failure never blanks a fleet from the map.
const key = `chargers:${COUNTRY}`;
await redis.del(key);
for (const c of final) {
  await redis.hSet(key, c.id, JSON.stringify(c));
}
await redis.hSet("metadata:refresh", COUNTRY, new Date().toISOString());
// F (issue-095): one HDV sample per UTC day, from the exact set just written.
// A day with no successful sync writes nothing — an honest gap, not a zero.
await appendHdvHistory(redis, COUNTRY, final);
for (const p of perProvider) {
  if (p.newRetained && Object.keys(p.newRetained).length) {
    await redis.set(`retained:${COUNTRY}:${p.name}`, JSON.stringify(p.newRetained));
  }
}
await redis.publish("chargers:refresh", COUNTRY);
console.log(
  `Sync finished for ${COUNTRY}: ${final.length} chargers written` +
    (perProvider.some((p) => p.error) ? ` (failed: ${perProvider.filter((p) => p.error).map((p) => p.name).join(", ")})` : ""),
);
await redis.quit();
process.exit(0);
