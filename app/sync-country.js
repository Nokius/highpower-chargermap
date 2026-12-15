import { redis } from "./redis-client.js";
import * as merge from "./merge.js";

const COUNTRY = process.env.COUNTRY;
if (!COUNTRY) {
  console.error("COUNTRY env var required");
  process.exit(1);
}

(async () => {
  const name = COUNTRY.toUpperCase();
  // Register provider if not already in OWNERSHIP – merge registers all in PROVIDERS map.
  const provider = merge.PROVIDERS[name] || merge.registerProvider(name);
  if (!provider) {
    console.error(`No provider registered for ${name}`);
    process.exit(1);
  }
  console.log(`Sync started for ${name}`);
  const { chargers } = await provider.load({});
  const key = `chargers:${name}`;
  await redis.del(key);
  for (const c of chargers) {
    await redis.hSet(key, c.id, JSON.stringify(c));
  }
  await redis.hSet("metadata:refresh", name, new Date().toISOString());
  await redis.publish("chargers:refresh", name);
  console.log(`Sync finished for ${name}, ${chargers.length} chargers written`);
  await redis.quit();
  process.exit(0);
})();
