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
import { redis } from "./redis-client.js";
import { providerForCountry, COUNTRY_TO_PROVIDER, MIN_KW, isDCCapable, dedupeChargers } from "./merge.js";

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
  const { chargers } = await provider.load({});

  // Same dataset rule as merge.js: DC-capable and known power >= MIN_KW.
  const good = chargers.filter((c) => c.country === COUNTRY && c.max_kw >= MIN_KW && isDCCapable(c));
  // Same de-dupe as merge.js so both modes produce the same map (one marker
  // per ~11 m point, strongest charger wins).
  const final = dedupeChargers(good);

  const key = `chargers:${COUNTRY}`;
  await redis.del(key);
  for (const c of final) {
    await redis.hSet(key, c.id, JSON.stringify(c));
  }
  await redis.hSet("metadata:refresh", COUNTRY, new Date().toISOString());
  await redis.publish("chargers:refresh", COUNTRY);
  console.log(`Sync finished for ${COUNTRY}: ${final.length}/${chargers.length} chargers written`);
  await redis.quit();
  process.exit(0);
})().catch((err) => {
  console.error(`Sync ${COUNTRY} failed: ${err.message}`);
  process.exit(1);
});
