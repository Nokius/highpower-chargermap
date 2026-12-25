import { createClient } from "redis";
const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";
// commandTimeout is the tripwire for a silently-dead connection (issue-120):
// a dropped reply on an ESTABLISHED socket otherwise blocks a command
// forever — node-redis v4 has no default timeout — and the sync worker
// sits in ep_poll with 0 CPU (observed 63+ min on the NL sync; the job
// "Running", 0 restarts, un-diagnosable from the outside). 30 s is far
// above any normal RTT on this cluster and far below the cron cadence;
// on fire, the command rejects and the worker's normal failure/reconnect
// path takes over.
export const redis = createClient({
  url: REDIS_URL,
  commandTimeout: 30_000,
});
await redis.connect();
