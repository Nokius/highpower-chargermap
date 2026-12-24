/**
 * United Kingdom provider (primary) — source: Eco-Movement Public Charge
 * Point Register (PCPR) feeds, OCPI 2.2 outbound.
 *
 *   Base: https://open-chargepoints.com/api/ocpi/cpo/2.2.1/
 *   Auth: Authorization: Token <…>   (issued via a handshake with
 *        Eco-Movement — the token printed in their docs is a placeholder).
 *   Endpoints used: GET /locations (bulk, limit/offset pagination).
 *
 * IMPORTANT — each token is CPO-scoped. The PCPR API serves the fleet of the
 * CPO the token was issued to (verified 2026-12-23: the IONITY token's
 * x-total-count is 94, every one IONITY). There is no known single token for
 * the whole national register. So the provider takes a SET of labeled tokens
 * (one per CPO) and merges their fleets into the GB slice. MFG EV Power is a
 * separate, keyless feed with its own provider (gb-mfg, issue-067) — it is
 * not one of these fleets.
 *
 * The mapping (OCPI 2.2 location → our charger shape) lives in ../ocpi-map.js
 * and is shared with the MFG provider so the two feeds can't drift apart.
 *
 * Cadence: the docs recommend one full pull per day → daily tier.
 *
 * Tokens (AGENTS.md: environment only, never the repo):
 *   - GB_ECO_MOVEMENT_TOKENS  — JSON list of {label, token}, one per CPO:
 *       [{"label":"IONITY","token":"…"},{"label":"Shell Recharge","token":"…"}]
 *   - GB_ECO_MOVEMENT_TOKEN   — a single token (label "pcpr"); accepted for
 *     backward compatibility and combined with the list if both are set.
 * A single bad token is logged and skipped (its CPO contributes nothing)
 * without failing the rest; only if EVERY token fails does the provider
 * throw, which surfaces on the /sources page.
 *
 * Charger ids are `gb:eco:<fleet-slug>:<location.id>` — the location id is
 * unique within a CPO's feed, so the fleet slug keeps ids unique even if two
 * CPOs share a location id.
 *
 * Country ownership: GB (see merge.js).
 */

import { fetchWithRetry } from "../httputil.js";
import { toCharger as mapOcpiLocation } from "../ocpi-map.js";

const BASE =
  process.env.GB_ECO_MOVEMENT_BASE_URL ||
  "https://open-chargepoints.com/api/ocpi/cpo/2.2.1";
// Page size the API allows on /locations.
const PAGE_SIZE = Number(process.env.GB_ECO_MOVEMENT_PAGE_SIZE || 1000);
const FETCH_TIMEOUT_MS = 120_000;
// Cap on total pages so a misbehaving feed can't loop forever.
const MAX_PAGES = 1000;

// A short stable slug for the charger id from the token's label ("Shell
// Recharge" -> "shell-recharge"). Keeps ids unique per CPO fleet.
export function fleetSlug(label) {
  const s = String(label || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return s || "fleet";
}

// Read the token set from the environment. The JSON list form is the primary
// one (one labeled token per CPO); a bare GB_ECO_MOVEMENT_TOKEN is accepted
// and treated as a single "pcpr" fleet (backward compatibility).
// Returns [{ label, slug, token }].
export function readTokens() {
  const out = [];
  const listRaw = process.env.GB_ECO_MOVEMENT_TOKENS || "";
  if (listRaw.trim()) {
    let parsed;
    try {
      parsed = JSON.parse(listRaw);
    } catch {
      throw new Error("GB_ECO_MOVEMENT_TOKENS is not valid JSON (expected [{\"label\":\"…\",\"token\":\"…\"}])");
    }
    if (!Array.isArray(parsed)) throw new Error("GB_ECO_MOVEMENT_TOKENS must be a JSON list");
    for (const entry of parsed) {
      const token = typeof entry?.token === "string" ? entry.token.trim() : "";
      if (!token) continue; // tolerate blank entries
      const label = typeof entry?.label === "string" && entry.label.trim() ? entry.label.trim() : "pcpr";
      out.push({ label, slug: fleetSlug(label), token });
    }
  }
  const single = (process.env.GB_ECO_MOVEMENT_TOKEN || "").trim();
  if (single) {
    // If the list already contains this exact token, don't fetch it twice.
    if (!out.some((t) => t.token === single)) {
      out.push({ label: "pcpr", slug: "pcpr", token: single });
    }
  }
  return out;
}

// Map one PCPR location object to our charger schema. `fleet` is {label,
// slug} and scopes the charger id. Exported so the mapping is pinned by a
// contract test (test/gb-mapping.test.mjs) without a live token.
export function toCharger(loc, fleet) {
  return mapOcpiLocation(loc, {
    country: "GB",
    iso3: "GBR",
    idPrefix: `gb:eco:${fleet.slug}:`,
    provider: "gb-eco-movement",
    source: `Eco-Movement PCPR, ${fleet.label} fleet (open-chargepoints.com)`,
  });
}

/**
 * @returns {Promise<{chargers: Array, retained: Object, publishedAt?: string}>}
 */
export async function load() {
  // Local/test override: a file:// (or plain path) holds either
  //   [ { "token": "…", "label": "…", "data": [ …locations… ] }, … ]   (multi-fleet form)
  // or a raw location array / {data:[…]} envelope (single-fleet form).
  // This exercises the mapping pipeline without a live token.
  if (BASE.startsWith("file://") || !BASE.startsWith("http")) {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(new URL(BASE));
    const parsed = JSON.parse(raw.toString("utf8"));
    const feeds = Array.isArray(parsed)
      ? parsed.every((p) => p && typeof p === "object" && Array.isArray(p.data) && p.token)
        ? parsed
        : [{ token: "file", label: "file", data: Array.isArray(parsed) ? parsed : parsed.data || [] }]
      : [{ token: "file", label: "file", data: parsed.data || [] }];
    const all = [];
    for (const feed of feeds) {
      const fleet = { label: feed.label || "file", slug: fleetSlug(feed.label || "file") };
      all.push(...(feed.data || []).map((loc) => toCharger(loc, fleet)).filter(Boolean));
    }
    return { chargers: all, retained: {} };
  }

  const tokens = readTokens();
  if (!tokens.length) {
    throw new Error(
      "no Eco-Movement PCPR token is configured — set GB_ECO_MOVEMENT_TOKENS " +
        '(a JSON list like [{"label":"IONITY","token":"…"}]) or GB_ECO_MOVEMENT_TOKEN. ' +
        "Tokens are issued per CPO via a handshake with Eco-Movement (see API_KEYS.md); " +
        "until then this source contributes no markers.",
    );
  }

  // Pull each token's fleet. A single bad token is logged and skipped so the
  // other CPOs still contribute; only a total failure throws (and that
  // surfaces on the /sources page).
  const locations = [];
  const failed = [];
  for (const fleet of tokens) {
    try {
      let offset = 0;
      for (let page = 0; page < MAX_PAGES; page++) {
        const url = `${BASE}/locations?limit=${PAGE_SIZE}&offset=${offset}`;
        const res = await fetchWithRetry(
          url,
          {
            headers: {
              accept: "application/json",
              "user-agent": "charge-map/0.1",
              authorization: `Token ${fleet.token}`,
            },
            timeoutMs: FETCH_TIMEOUT_MS,
            onRetry: (s, w) => console.log(`gb-eco-movement (${fleet.label}): retry after ${s} in ${w} ms`),
          },
        );
        if (!res.ok) throw new Error(`GET /locations -> ${res.status}`);
        const body = await res.json();
        const data = Array.isArray(body?.data) ? body.data : [];
        locations.push(...data.map((loc) => ({ loc, fleet })));
        if (data.length < PAGE_SIZE) break; // last page
        offset += PAGE_SIZE;
      }
    } catch (err) {
      console.error(`gb-eco-movement: token for ${fleet.label} failed: ${err.message} — skipping this fleet, the others still run`);
      failed.push(`${fleet.label}: ${err.message}`);
    }
  }

  if (!locations.length) {
    throw new Error(
      "every Eco-Movement PCPR token failed — " +
        failed.map((f) => f).join(" | ") +
        ". Check the tokens in GB_ECO_MOVEMENT_TOKENS (see API_KEYS.md).",
    );
  }

  return {
    chargers: locations.map(({ loc, fleet }) => toCharger(loc, fleet)).filter(Boolean),
    retained: {},
    publishedAt: null, // the PCPR bulk pull carries no per-record publication stamp
  };
}
