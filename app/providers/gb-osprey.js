/**
 * United Kingdom provider (quaternary) — Osprey Charging's own OCPI 2.2.1
 * open-data API:
 *
 *   Base: https://apigw.ospreycharging.co.uk/portal/backend/opendata/ocpi221
 *
 *   Auth is TWO-TIERED (verified with real credentials, 2026-12-23):
 *     - The BASE URL (`…/ocpi221`) accepts the issued **username/password**
 *       as HTTP Basic (`Authorization: Basic base64(user:pass)`) and returns
 *       the whole dataset as a bulk dump `{ "tariffs": […], "locations": […] }`.
 *       This is exactly the CPO's documented curl (`…/ocpi221 -u user:pass`).
 *     - The sub-paths (`/locations`, `/versions`, `/credentials`) advertise
 *       `WWW-Authenticate: Bearer` and reject the Basic pair (they validate
 *       signed JWTs). So the bulk export at the base URL is the reliable
 *       data path for the username/password we were given.
 *
 *   Endpoints used: GET <base> (bulk) for the Basic path; GET /locations
 *     (paginated, OCPI 2.2.1 envelope) for the Bearer path.
 *
 * Credentials (AGENTS.md: environment only, NEVER the repo) — the user
 * supplied "a username and a password" from the API provider:
 *   GB_OSPREY_USERNAME / GB_OSPREY_PASSWORD — the issued credential pair;
 *       sent as Basic auth on the base URL (the path that works).
 *   GB_OSPREY_TOKEN      — a Bearer token (alternative): if their login/
 *                           portal issues one, the provider uses it on the
 *                           paginated /locations sub-path instead.
 *   GB_OSPREY_TOKEN_URL  — if their docs describe a login endpoint that
 *                           exchanges the username/password for a token, set
 *                           this to that URL and the provider will POST
 *                           {username, password} to it and read the token
 *                           from the JSON answer (access_token | token |
 *                           access, or a bare string body).
 *
 * Behaviour:
 *   - username+password set        -> Basic auth on the base URL (bulk dump).
 *   - GB_OSPREY_TOKEN set (no pair)-> Bearer auth on /locations (paginated).
 *   - pair + GB_OSPREY_TOKEN_URL   -> exchange the pair for a token, then
 *      Bearer on /locations.
 *   - nothing set                  -> clean "not configured" error, the other
 *      UK sources run, last good data is re-served.
 *
 * The mapping (OCPI 2.2 location -> charger) is shared via ../ocpi-map.js so
 * all GB feeds can't drift. Charger ids: `gb:osprey:<location.id>`.
 */

import { fetchWithRetry } from "../httputil.js";
import { toCharger as mapOcpiLocation } from "../ocpi-map.js";

const BASE =
  process.env.GB_OSPREY_BASE_URL ||
  "https://apigw.ospreycharging.co.uk/portal/backend/opendata/ocpi221";
const PAGE_SIZE = Number(process.env.GB_OSPREY_PAGE_SIZE || 1000);
const MAX_PAGES = 200;
const FETCH_TIMEOUT_MS = 90_000;

// The token can come from the environment directly, or be exchanged from
// the username/password via GB_OSPREY_TOKEN_URL. Returns the Bearer token
// or "" (with a reason on `why` when a credential is half-present).
export function readCredentials() {
  const username = (process.env.GB_OSPREY_USERNAME || "").trim();
  const password = (process.env.GB_OSPREY_PASSWORD || "").trim();
  const token = (process.env.GB_OSPREY_TOKEN || "").trim();
  const tokenUrl = (process.env.GB_OSPREY_TOKEN_URL || "").trim();
  return { username, password, token, tokenUrl };
}

// Exchange username/password for a Bearer token at the login endpoint.
// The JSON answer's token field name varies by implementation, so accept
// the common ones. Exported for the contract test.
export function extractToken(body) {
  if (typeof body === "string") return body.trim();
  if (body && typeof body === "object") {
    for (const key of ["access_token", "accessToken", "token", "access", "jwt"]) {
      const v = body[key];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
    // {"data": {"token": …}} style nesting
    if (body.data && typeof body.data === "object") {
      for (const key of ["access_token", "accessToken", "token"]) {
        const v = body.data[key];
        if (typeof v === "string" && v.trim()) return v.trim();
      }
    }
  }
  return "";
}

// Map one Osprey location to our charger schema. Exported so the mapping is
// pinned by a contract test (test/gb-mapping.test.mjs) without credentials.
export function toCharger(loc) {
  return mapOcpiLocation(loc, {
    country: "GB",
    iso3: "GBR",
    idPrefix: "gb:osprey:",
    provider: "gb-osprey",
    source: "Osprey Charging (apigw.ospreycharging.co.uk, OCPI 2.2.1)",
  });
}

/**
 * @returns {Promise<{chargers: Array, retained: Object, publishedAt?: string}>}
 */
export async function load() {
  // Local/test override: a file:// (or plain path) holds a raw location
  // array or the {data:[…]} envelope.
  if (BASE.startsWith("file://") || !BASE.startsWith("http")) {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(new URL(BASE));
    const parsed = JSON.parse(raw.toString("utf8"));
    const locations = Array.isArray(parsed) ? parsed : parsed.data || [];
    if (!Array.isArray(locations)) throw new Error("unexpected Osprey payload");
    const publishedAt = locations
      .map((l) => l?.last_updated)
      .filter(Boolean)
      .sort()
      .pop() || null;
    return { chargers: locations.map(toCharger).filter(Boolean), retained: {}, publishedAt };
  }

  const { username, password, token, tokenUrl } = readCredentials();
  let auth = token;
  let mode = "bearer";

  if (!auth && tokenUrl && username && password) {
    // Login step: exchange the credential pair for a Bearer token.
    const res = await fetch(
      tokenUrl,
      {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "charge-map/0.1" },
        body: JSON.stringify({ username, password }),
      },
    );
    const text = await res.text();
    let body = text;
    try {
      body = JSON.parse(text);
    } catch {
      /* bare-string body */
    }
    auth = extractToken(body);
    if (!res.ok || !auth) {
      throw new Error(
        `Osprey login at ${tokenUrl} failed (HTTP ${res.status}) — check GB_OSPREY_USERNAME / ` +
          `GB_OSPREY_PASSWORD / GB_OSPREY_TOKEN_URL, or paste the token directly into GB_OSPREY_TOKEN`,
      );
    }
  } else if (!auth && username && password) {
    // No token and no login URL: try the credential pair directly as
    // HTTP Basic. This gateway advertises Bearer (a signed JWT), so this
    // usually 401s — in which case the error below explains what is
    // actually needed.
    mode = "basic";
    auth = Buffer.from(`${username}:${password}`).toString("base64");
  }

  if (!auth) {
    throw new Error(
      "no Osprey Charging credentials are configured — set GB_OSPREY_USERNAME and " +
        "GB_OSPREY_PASSWORD (the pair the API provider issued). The gateway validates " +
        "Bearer tokens: if their login/portal hands you a token, put it in GB_OSPREY_TOKEN " +
        "(and/or point GB_OSPREY_TOKEN_URL at their token endpoint). Until then this source " +
        "contributes no markers; the other UK sources run normally. See API_KEYS.md.",
    );
  }

  const headers = {
    accept: "application/json",
    "user-agent": "charge-map/0.1",
    authorization: mode === "basic" ? `Basic ${auth}` : `Bearer ${auth}`,
  };

  // The basic-auth path reads the bulk export from the base URL itself
  // ({locations: […]}); the Bearer path pages through the /locations
  // sub-path ({data: […]}). extractLocations() accepts either shape.
  const extractLocations = (body) =>
    Array.isArray(body?.locations) ? body.locations
      : Array.isArray(body?.data) ? body.data
      : Array.isArray(body) ? body : [];

  const locations = [];
  if (mode === "basic") {
    // One request to the base URL returns the whole dataset (verified: 412
    // locations). No pagination on this path.
    const res = await fetchWithRetry(BASE, { headers, timeoutMs: FETCH_TIMEOUT_MS });
    if (res.status === 401 || res.status === 403) {
      throw new Error(
        `Osprey Charging rejected the credentials (HTTP ${res.status}) — check ` +
          `GB_OSPREY_USERNAME / GB_OSPREY_PASSWORD. See API_KEYS.md.`,
      );
    }
    if (!res.ok) throw new Error(`GET base -> ${res.status}`);
    locations.push(...extractLocations(await res.json()));
  } else {
    for (let offset = 0; offset < MAX_PAGES * PAGE_SIZE; offset += PAGE_SIZE) {
      const res = await fetchWithRetry(
        `${BASE}/locations?limit=${PAGE_SIZE}&offset=${offset}`,
        { headers, timeoutMs: FETCH_TIMEOUT_MS },
      );
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          `Osprey Charging rejected the credentials (HTTP ${res.status}) — check ` +
            `GB_OSPREY_TOKEN (the Bearer token for the /locations sub-path). See API_KEYS.md.`,
        );
      }
      if (!res.ok) throw new Error(`GET /locations -> ${res.status}`);
      const data = extractLocations(await res.json());
      locations.push(...data);
      if (data.length < PAGE_SIZE) break; // last page
    }
  }

  if (!locations.length) throw new Error("Osprey Charging feed returned no usable locations");

  const publishedAt = locations
    .map((l) => l?.last_updated)
    .filter(Boolean)
    .sort()
    .pop() || null;

  return { chargers: locations.map(toCharger).filter(Boolean), retained: {}, publishedAt };
}
