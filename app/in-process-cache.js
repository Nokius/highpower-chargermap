/**
 * In-process LRU cache for hot data
 * 
 * Complements Redis by caching frequently accessed data in memory
 * to avoid unnecessary Redis roundtrips.
 * 
 * Use cases:
 * - API responses that are requested frequently
 * - Provider data that changes rarely
 * - Computed results that are expensive to recalculate
 */

import { LRUCache } from 'lru-cache';

// Configuration
const MAX_ITEMS = 1000;
const MAX_AGE_MS = 5 * 60 * 1000; // 5 minutes
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10MB

// Create the cache
export const cache = new LRUCache({
  max: MAX_ITEMS,
  ttl: MAX_AGE_MS,
  sizeCalculation: (value, key) => {
    // Estimate size as JSON string length
    return JSON.stringify(value).length;
  },
  maxSize: MAX_SIZE_BYTES,
  
  // Optional: log when items are evicted
  dispose: (value, key, reason) => {
    if (process.env.DEBUG === 'cache') {
      console.log(`🗑️  Cache evict: ${key} (reason: ${reason})`);
    }
  },
});

/**
 * Get a value from cache
 * @param {string} key - Cache key
 * @returns {any|undefined} Cached value or undefined
 */
export function get(key) {
  return cache.get(key);
}

/**
 * Set a value in cache
 * @param {string} key - Cache key
 * @param {any} value - Value to cache
 * @param {Object} options - Optional overrides
 */
export function set(key, value, options = {}) {
  const ttl = options.ttl || MAX_AGE_MS;
  cache.set(key, value, { ttl });
}

/**
 * Delete a value from cache
 * @param {string} key - Cache key
 */
export function del(key) {
  cache.delete(key);
}

/**
 * Clear entire cache
 */
export function clear() {
  cache.clear();
}

/**
 * Get cache statistics
 * @returns {Object} Cache stats
 */
export function stats() {
  return {
    size: cache.size,
    maxSize: cache.max,
    maxAge: MAX_AGE_MS,
    maxSizeBytes: MAX_SIZE_BYTES,
    currentSize: cache.calculatedSize,
  };
}

// Export for testing
export { cache as default };
