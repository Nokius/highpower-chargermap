/**
 * Failure-reason text for the per-country sync worker (issue-119).
 *
 * A provider that loads successfully but yields no chargers that pass the
 * dataset rule is NOT an error in the thrown-exception sense — but the worker
 * still reports the country as failed and must say *why*, not print an empty
 * string (the old behaviour: "Sync MT failed (all providers):" with nothing
 * after the colon). Kept in its own side-effect-free module so tests can
 * import it without dragging in the Redis client (sync-country.js connects
 * at import time).
 */

/**
 * @param {object} p
 * @param {string} p.name provider name (e.g. "mt-rews")
 * @param {string|null} p.error error message captured from a thrown load()
 * @param {number} p.chargers number of chargers load() returned
 * @param {number} p.final number of them that passed the dataset rule
 * @param {object} opts
 * @param {string} opts.country ISO-2 country code
 * @param {number} opts.minKw dataset rule threshold (merge.js MIN_KW)
 * @returns {string} non-empty human-readable reason
 */
export function failureReason(p, { country, minKw }) {
  if (p.error) {
    return `${p.name}: ${p.error}`;
  }
  if (p.chargers > 0) {
    return `${p.name}: loaded ${p.chargers} chargers, none above ${minKw} kW DC (the map's minimum)`;
  }
  return `${p.name}: loaded 0 chargers from the source`;
}
