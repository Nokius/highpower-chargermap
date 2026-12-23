/**
 * United Kingdom provider — source: Eco-Movement Public Charge Point Register
 * (PCPR) feeds, OCPI 2.2 outbound.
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
 * (one per CPO) and merges their fleets into the GB slice.
 *
 * The PCPR feed is UK-only OCPI 2.2: locations[] each carry
 * operator/suboperator, coordinates (string lat/lon), country (ISO3 "GBR"),
 * and evses[] with status + connectors[] (standard, max_electric_power W,
 * max_voltage, max_amperage). The mapping mirrors app/providers/ndw-ocpi.js.
 *
 * Cadence: the docs recommend one full pull per day → daily tier.
 *
 * Tokens (AGENTS.md: environment only, never the repo):
 *   - GB_ECO_MOVEMENT_TOKENS  — JSON list of {label, token}, one per CPO:
 *       {"label":"IONITY","token":"…"}, {"label":"Shell Recharge","token":"…"}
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

const BASE =
  process.env.GB_ECO_MOVEMENT_BASE_URL ||
  "https://open-chargepoints.com/api/ocpi/cpo/2.2.1";
// Page size the API allows on /locations.
const PAGE_SIZE = Number(process.env.GB_ECO_MOVEMENT_PAGE_SIZE || 1000);
const FETCH_TIMEOUT_MS = 120_000;
// Cap on total pages so a misbehaving feed can't loop forever.
const MAX_PAGES = 1000;

// Above this a value is a data error, not real power. Real-world maximums are
// < 1 MW even for heavy trucks.
const MAX_PLAUSIBLE_KW = 3000;

const OCPI_TO_STATUS = {
  AVAILABLE: "available",
  INOPERATIVE: "unavailable",
  RESERVED: "reserved",
  UNAVAILABLE: "unavailable",
  OUTOFORDER: "faulted",
  PLANNED: "unknown",
  REMOVED: "unavailable",
  BLOCKED: "charging",
  CHARGING: "charging",
  UNKNOWN: "unknown",
};

const PLUG_NAMES = {
  "IEC_62196_T2": "type2",
  "IEC_62196_T2_COMBO": "ccs2",
  "IEC_62196_T1": "type1",
  "IEC_62196_T1_COMBO": "ccs1",
  "CHADEMO": "chademo",
  "TESLA_S": "tesla_s",
  "TESLA_R": "tesla_r",
  "GB_T1": "gb_t1",
  "GB_T2": "gb_t2",
  "GB_T3": "gb_t3",
  "GB_T4": "gb_t4",
  "GB_T5": "gb_t5",
  "GB_T6": "gb_t6",
  "GB_T7": "gb_t7",
  "GB_T8": "gb_t8",
  "GB_T9": "gb_t9",
  "GB_T10": "gb_t10",
};

function statusFromOcpi(s) {
  return OCPI_TO_STATUS[s] || "unknown";
}

function bestStatusFor(statuses) {
  if (statuses.includes("available")) return "available";
  if (statuses.includes("charging")) return "charging";
  if (statuses.includes("faulted")) return "faulted";
  if (statuses.includes("unavailable")) return "unavailable";
  return statuses[0] || "unknown";
}

// A location's connector power in kW. Prefer max_electric_power (W); if the
// feed omits it, derive from max_voltage * max_amperage. Corrupt (> 3000 kW)
// values read as 0 = unknown.
function connectorKw(c) {
  let w = c.max_electric_power ?? c.maxElectricPower;
  if (w == null && c.max_voltage && c.max_amperage) {
    w = c.max_voltage * c.max_amperage;
  }
  let kw = (w || 0) / 1000;
  if (kw > MAX_PLAUSIBLE_KW) kw = 0;
  return kw;
}

// A short stable slug for the charger id from the token's label ("Shell
// Recharge" -> "shell-recharge"). Keeps ids unique per CPO fleet.
function fleetSlug(label) {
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

// Map one PCPR location object to our charger schema (one per location, the
// strongest connector's kW). Mirrors ndw-ocpi.js. fleet is {label, slug} and
// scopes the id; exported so the mapping is pinned by a contract test
// (test/gb-mapping.test.mjs) without a live token.
export function toCharger(loc, fleet) {
  const coords = loc?.coordinates;
  if (!coords) return null;
  const lat = Number(coords.latitude);
  const lon = Number(coords.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  // The PCPR is UK-only, but keep the guard so a stray non-GB record can't
  // leak into the GB-owned slice (the merge layer enforces ownership anyway).
  if (loc.country && loc.country !== "GBR") return null;

  const evses = loc.evses || [];
  if (!evses.length) return null;

  const connectors = new Set();
  let best = 0;
  const statuses = [];
  for (const ev of evses) {
    statuses.push(statusFromOcpi(ev.status));
    for (const c of ev.connectors || []) {
      const kw = connectorKw(c);
      if (kw > best) best = kw;
      const pl = PLUG_NAMES[c.standard] || (c.standard ? String(c.standard).toLowerCase() : null);
      if (pl) connectors.add(pl);
    }
  }

  const operator =
    loc.operator?.name || loc.suboperator?.name || loc.operator?.party_id || "unknown";
  return {
    id: `gb:eco:${fleet.slug}:${loc.id}`,
    name: loc.name || String(operator),
    cpo: operator,
    address: loc.address || "",
    postal_code: loc.postal_code != null ? String(loc.postal_code) : "",
    city: loc.city || "",
    country: "GB",
    lat,
    lon,
    max_kw: best,
    status: bestStatusFor(statuses),
    connectors: [...connectors],
    evse_ids: evses.map((e) => e.uid).filter(Boolean),
    provider: "gb-eco-movement",
    source: `Eco-Movement PCPR, ${fleet.label} fleet (open-chargepoints.com)`,
  };
}

/**
 * @returns {Promise<{chargers: Array, retained: Object, publishedAt?: string}>}
 */
export async function load() {
  // Local/test override: a file:// (or plain path) holds either
  //   [ { "token": "…", "data": [ …locations… ] }, … ]   (multi-fleet form)
  // or a raw location array / {data:[…]} envelope (single-fleet form).
  // This exercises the mapping pipeline without a live token.
  if (BASE.startsWith("file://") || !BASE.startsWith("http")) {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile(new URL(BASE));
    const parsed = JSON.parse(raw.toString("utf8"));
    const feeds = Array.isArray(parsed)
      ? parsed.every((p) => p && typeof p === "object" && Array.isArray(p.data) && p.token)
        ? parsed
        : [{ token: "file", data: Array.isArray(parsed) ? parsed : parsed.data || [] }]
      : [{ token: "file", data: parsed.data || [] }];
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
        "until then the UK contributes no markers.",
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
