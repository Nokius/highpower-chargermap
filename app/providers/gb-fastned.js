/**
 * United Kingdom provider (tertiary) — Fastned UK's own OCPI 2.2 outbound
 * API (custom-header auth):
 *
 *   Base: https://uk-public.api.fastned.nl/uk-public/ocpi/cpo/2.2.1
 *   Auth: one custom header — Fastned issues a header NAME and its VALUE
 *        (AWS API Gateway custom-authorizer pattern, not a Bearer token):
 *          <GB_FASTNED_HEADER_KEY>: <GB_FASTNED_HEADER_VALUE>
 *   Endpoints: GET /locations (paginated), GET /tariffs
 *
 * Fastned UK is the same company as the Netherlands' Fastned fleet — one
 * CPO, "fastned", in the app. This provider feeds the UK half of it; the
 * NL half comes from the NDW register (ndw-ocpi). The first-word
 * normaliser already keys "Fastned UK" to `fastned`, so both fleets merge
 * into one operator automatically; if the live feed turns out to carry a
 * different operator string (e.g. a B2B brand), an alias in CPO_ALIASES
 * (merge.js) is added when the token is verified (issue-069).
 *
 * The mapping (OCPI 2.2 location → charger) is shared with the other two
 * GB providers via ../ocpi-map.js so the three UK feeds can't drift.
 * Charger ids: `gb:fastned:<location.id>` — location ids are unique within
 * a CPO's feed; the country prefix keeps them distinct from NL ids.
 *
 * Credentials (AGENTS.md: environment only, NEVER the repo):
 *   GB_FASTNED_HEADER_KEY    — the header name Fastned issued (e.g. "X-API-Key")
 *   GB_FASTNED_HEADER_VALUE  — its value (the secret)
 * Either missing → the provider fails cleanly (logged, the other UK sources
 * run, last good data re-served). A 401/403 on configured credentials
 * surfaces on the /sources page.
 *
 * Verified tokenless 2026-12-23: both paths answer 403
 * MissingAuthenticationTokenException (AWS API Gateway) — the endpoints
 * exist and expect an auth header (name + value supplied by Fastned).
 */

import { fetchWithRetry } from "../httputil.js";
import { toCharger as mapOcpiLocation } from "../ocpi-map.js";

const BASE =
  process.env.GB_FASTNED_BASE_URL ||
  "https://uk-public.api.fastned.nl/uk-public/ocpi/cpo/2.2.1";
const PAGE_SIZE = Number(process.env.GB_FASTNED_PAGE_SIZE || 1000);
const MAX_PAGES = 200;
const FETCH_TIMEOUT_MS = 90_000;

// Read the auth header pair from the environment: Fastned issues a header
// name + value, and the request must carry exactly that header.
export function readAuth() {
  return {
    key: (process.env.GB_FASTNED_HEADER_KEY || "").trim(),
    value: (process.env.GB_FASTNED_HEADER_VALUE || "").trim(),
  };
}

// Map one Fastned UK location to our charger schema. Exported so the mapping
// is pinned by a contract test (test/gb-mapping.test.mjs) without the token.
export function toCharger(loc) {
  return mapOcpiLocation(loc, {
    country: "GB",
    iso3: "GBR",
    idPrefix: "gb:fastned:",
    provider: "gb-fastned",
    source: "Fastned UK (uk-public.api.fastned.nl, OCPI 2.2)",
  });
}

/**
 * @returns {Promise<{chargers: Array, retained: Object, publishedAt?: string}>}
 */
export async function load() {
  // Local/test override: a file:// (or plain path) holds a raw location
  // array or the {data:[…]} envelope, so the pipeline can be exercised
  // without the (token-gated) live endpoint.
  if (BASE.startsWith("file://") || !BASE.startsWith("http")) {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(new URL(BASE));
    const parsed = JSON.parse(raw.toString("utf8"));
    const locations = Array.isArray(parsed) ? parsed : parsed.data || [];
    if (!Array.isArray(locations)) throw new Error("unexpected Fastned payload");
    const chargers = locations.map(toCharger).filter(Boolean);
    const publishedAt = locations
      .map((l) => l?.last_updated)
      .filter(Boolean)
      .sort()
      .pop() || null;
    return { chargers, retained: {}, publishedAt };
  }

  const { key: authHeaderKey, value: authHeaderValue } = readAuth();
  if (!authHeaderKey || !authHeaderValue) {
    throw new Error(
      "no Fastned UK credentials are configured — set GB_FASTNED_HEADER_KEY " +
        "(the header name Fastned issued) and GB_FASTNED_HEADER_VALUE (see API_KEYS.md). " +
        "Until then this source contributes no markers; the other UK sources run normally.",
    );
  }

  const headers = {
    accept: "application/json",
    "user-agent": "charge-map/0.1",
    [authHeaderKey]: authHeaderValue,
  };

  const locations = [];
  for (let offset = 0; offset < MAX_PAGES * PAGE_SIZE; offset += PAGE_SIZE) {
    const res = await fetchWithRetry(
      `${BASE}/locations?limit=${PAGE_SIZE}&offset=${offset}`,
      { headers, timeoutMs: FETCH_TIMEOUT_MS },
    );
    if (res.status === 401 || res.status === 403) {
      throw new Error(`Fastned UK rejected the credentials (HTTP ${res.status}) — check GB_FASTNED_HEADER_KEY / GB_FASTNED_HEADER_VALUE`);
    }
    if (!res.ok) throw new Error(`GET /locations -> ${res.status}`);
    const body = await res.json();
    const data = Array.isArray(body?.data) ? body.data : [];
    locations.push(...data);
    if (data.length < PAGE_SIZE) break; // last page
  }

  if (!locations.length) throw new Error("Fastned UK feed returned no usable locations");

  const publishedAt = locations
    .map((l) => l?.last_updated)
    .filter(Boolean)
    .sort()
    .pop() || null;

  return { chargers: locations.map(toCharger).filter(Boolean), retained: {}, publishedAt };
}
