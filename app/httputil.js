/**
 * Tiny fetch helper with retry + backoff for the big, rate-limit-prone
 * provider downloads (NDW 19 MB, FR 131 MB). Retries on 429/5xx and
 * transient network errors; gives up after `tries` and rethrows.
 * A fresh timeout is applied per attempt.
 */
export async function fetchWithRetry(
  url,
  { headers = {}, timeoutMs = 120_000, tries = 4, baseMs = 2000, onRetry } = {},
) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 || res.status >= 500) {
        last = new Error(`GET ${url} -> HTTP ${res.status}`);
        const wait = baseMs * 2 ** i + Math.floor(Math.random() * 500);
        onRetry?.(res.status, wait);
        await new Promise((r) => setTimeout(r, wait));
        continue;
      }
      return res; // 2xx/3xx/4xx (non-503) — caller checks res.ok
    } catch (e) {
      last = e;
      const wait = baseMs * 2 ** i;
      onRetry?.(e.message, wait);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  throw last ?? new Error(`GET ${url} failed after ${tries} tries`);
}
