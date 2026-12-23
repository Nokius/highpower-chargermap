/**
 * Per-country sync worker (micro-service mode).
 *
 * Runs inside the "one owner per country" model: each worker loads exactly
 * the provider that owns COUNTRY and writes that country's chargers to
 * Redis (HSET chargers:<COUNTRY>), then publishes a refresh message so the
 * Go API drops its in-memory cache.
 *
 * The dataset rule is applied here, mirroring merge.js for the single-
 * container mode: DC-only and a known power of at least MIN_KW.
 *
 * Env:
 *   COUNTRY   ISO-2 country code (CH, FI, NL, …) or a provider name
 *   REDIS_URL default redis://localhost:6379
 */
import "./env.js"; // local .env (git-ignored) — must precede provider imports
import { redis } from "./redis-client.js";
import { providerForCountry, COUNTRY_TO_PROVIDER, passesDataRule, dedupeChargers, ensureUniqueIds } from "./merge.js";
import { sourceForProvider } from "./source-meta.js";

const COUNTRY = (process.env.COUNTRY || "").toUpperCase();
if (!COUNTRY) {
  console.error("COUNTRY env var required (ISO-2 code, e.g. CH)");
  process.exit(1);
}

const entry = providerForCountry(COUNTRY);
const provider = entry?.provider;
if (!provider) {
  console.error(`No provider registered for ${COUNTRY} (known countries: ${Object.keys(COUNTRY_TO_PROVIDER).join(", ")})`);
  process.exit(1);
}

(async () => {
  console.log(`Sync started for ${COUNTRY} via ${entry.name}`);
  // State carried across runs (in single-container mode this lives in
  // cache.json; the worker persists the same thing in Redis): the previous
  // chargers (so a decoupled-cadence source like FR can re-join a fresh
  // status feed onto its retained structure instead of re-pulling the whole
  // register — issue-016) and the provider's `retained` state (e.g.
  // fr-irve.structureFetchedAt, the Swiss status map). Missing values just
  // mean the provider does a full pull.
  let prevChargers = [];
  let retained = {};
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
  try {
    const r = await redis.get(`retained:${COUNTRY}`);
    if (r) retained = JSON.parse(r);
  } catch {
    retained = {};
  }
  const { chargers, publishedAt, retained: newRetained } = await provider.load({ retained, prevChargers });

  // Same dataset rule as merge.js (passesDataRule): DC-capable, power >=
  // MIN_KW, and a plausible coordinate for this country (issue-019).
  const good = chargers.filter((c) => c.country === COUNTRY && passesDataRule(c));
  // Same de-dupe as merge.js so both modes produce the same map (one marker
  // per ~11 m point, strongest charger wins), plus the unique-id backstop
  // (issue-064) so a colliding provider id can never overwrite a station
  // inside the Redis hash (which is keyed by id).
  const final = ensureUniqueIds(dedupeChargers(good));

  const key = `chargers:${COUNTRY}`;
  await redis.del(key);
  for (const c of final) {
    await redis.hSet(key, c.id, JSON.stringify(c));
  }
  await redis.hSet("metadata:refresh", COUNTRY, new Date().toISOString());
  // Persist the provider's retained state so the next run can tell e.g.
  // "structure still fresh, re-join only" from "full pull" (small values;
  // overwrites the previous copy).
  if (newRetained && Object.keys(newRetained).length) {
    await redis.set(`retained:${COUNTRY}`, JSON.stringify(newRetained));
  }

  // Per-source freshness metadata for the data-sources page / /api/status:
  // when we last fetched, when the publisher last published, the tier,
  // counts and (on failure) the error.
  const src = sourceForProvider(entry.name) || {};
  await redis.del(`metadata:sources:${COUNTRY}`);
  await redis.hSet(`metadata:sources:${COUNTRY}`, {
    provider: entry.name,
    country: COUNTRY,
    publisher: src.publisher || "",
    source: src.source || "",
    url: src.url || "",
    desc: src.desc || "",
    tier: src.tier || "daily",
    fetchedAt: new Date().toISOString(),
    publishedAt: publishedAt || "",
    fetched: String(chargers.length),
    kept: String(final.length),
    error: "",
  });
  await redis.publish("chargers:refresh", COUNTRY);
  console.log(`Sync finished for ${COUNTRY}: ${final.length}/${chargers.length} chargers written`);
  await redis.quit();
  process.exit(0);
})().catch((err) => {
  console.error(`Sync ${COUNTRY} failed: ${err.message}`);
  // Record the failure so the data-sources page can surface it; keep the
  // last good chargers in Redis untouched (they stay served until the next
  // successful sync). Include the source's static fields so the row still
  // shows who/what it is and its refresh cadence even while failing.
  const src = sourceForProvider(entry.name) || {};
  redis
    .hSet(`metadata:sources:${COUNTRY}`, {
      provider: entry.name,
      country: COUNTRY,
      publisher: src.publisher || "",
      source: src.source || "",
      url: src.url || "",
      desc: src.desc || "",
      tier: src.tier || "daily",
      fetchedAt: "",
      publishedAt: "",
      fetched: "0",
      kept: "0",
      error: err.message,
    })
    .catch(() => {})
    .finally(async () => {
      try {
        await redis.quit();
      } catch {}
      process.exit(1);
    });
});
