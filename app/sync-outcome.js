/**
 * Outcome classification for the per-country sync worker (issue-158/#237).
 *
 * A run has three shapes once per-provider tiers (issue-149/#233) exist:
 *   - at least one provider PULLED fresh  -> success, data advanced
 *   - no provider pulled, NONE failed
 *     (every provider was tier-skipped — its window has not elapsed)
 *     -> success: nothing to do, the re-serve is the correct state
 *   - at least one provider FAILED        -> failure (exit 1, cron alerts);
 *     last-good data stays served
 *
 * The pre-S4 check was `!good.length` (no provider pulled a non-empty set),
 * which is right for "all providers really failed" but WRONG for "all
 * providers correctly skipped": a kick of a country whose providers are all
 * within their tier window then reported a total failure, exited 1, and the
 * Job retried into a crash loop (at/cy/de… in v0.7.11). Kept in its own
 * side-effect-free module so the decision is unit-testable without Redis.
 */
export function classifySyncRun(perProvider) {
  const failed = perProvider.filter((p) => p.error);
  if (failed.length) {
    return {
      ok: false,
      message: `Sync failed (all providers): ${failed
        .map((p) => `${p.name}: ${p.error}`)
        .join(" | ")}`,
    };
  }
  const good = perProvider.filter((p) => !p.skipped && p.final && p.final.length);
  if (good.length) {
    return { ok: true, nothingAdvanced: false, message: null };
  }
  // No failures, and nothing pulled fresh (all skipped, or pulled-but-kept-
  // nothing, e.g. a country under the dataset minimum). Both are a healthy
  // steady state, not a failure — but they also leave the data exactly as it
  // was, so the caller should skip the (redundant) write.
  return { ok: true, nothingAdvanced: true, message: null };
}
