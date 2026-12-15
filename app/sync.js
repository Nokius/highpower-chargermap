/**
 * Build the charger dataset from chargecloud Core API data.
 *
 * Pipeline:
 *   locations   -> candidate sites (geo, CPO, address)
 *   chargepoints-> status per point (linked by location_uuid)
 *   plugs       -> max_power per point (linked by chargepoint_uuid)
 *
 * One marker per location with at least one chargepoint, limited to the
 * configured countries (DACH by default). No kW filter here: the UI slider
 * (default 500 kW) handles that, so low-power chargers stay explorable.
 */
import { ChargeCloudClient } from "./chargecloud.js";

const DACH = ["DE", "AT", "CH"];

export function makeClientFromEnv(env = process.env) {
  return new ChargeCloudClient({
    baseUrl: env.CHARGECLOUD_BASE_URL || "https://demo.chargecloud.de",
    tenant: env.CHARGECLOUD_TENANT,
    publicKey: env.CHARGECLOUD_API_KEY_PUBLIC,
    privateKey: env.CHARGECLOUD_API_KEY_PRIVATE,
    context: env.CHARGECLOUD_CONTEXT || "apikey",
  });
}

export function isConfigured(env = process.env) {
  return Boolean(
    env.CHARGECLOUD_TENANT &&
      env.CHARGECLOUD_API_KEY_PUBLIC &&
      env.CHARGECLOUD_API_KEY_PRIVATE,
  );
}

/** Map raw chargecloud resources to the frontend charger model. */
export function buildChargers({ locations, chargepoints, plugs }, { countries = DACH } = {}) {
  const byLocation = new Map(); // location_uuid -> {location, points: []}
  for (const loc of locations) {
    byLocation.set(loc.uuid ?? loc.id, { location: loc, points: [] });
  }
  for (const cp of chargepoints) {
    const bucket = byLocation.get(cp.location_uuid);
    if (bucket) bucket.points.push(cp);
  }

  const chargers = [];
  for (const { location: loc, points } of byLocation.values()) {
    if (!points.length) continue;
    const country = String(loc.country_code ?? "").toUpperCase();
    if (countries.length && country && !countries.includes(country)) continue;

    // max power per chargepoint, from its plugs
    let best = 0;
    const connectors = new Set();
    for (const cp of points) {
      const cpPlugs = plugs.filter((p) => p.chargepoint_uuid === cp.uuid);
      for (const p of cpPlugs) {
        if (p.max_power > best) best = p.max_power;
        if (p.plug_type) connectors.add(p.plug_type);
      }
    }

    // location status: available wins, then charging, then faulted, else first
    const statuses = points.map((p) => String(p.status ?? "").toLowerCase());
    const status =
      statuses.includes("available") ? "available"
      : statuses.includes("charging") ? "charging"
      : statuses.includes("faulted") ? "faulted"
      : statuses.includes("unavailable") ? "unavailable"
      : statuses[0] || "unknown";

    chargers.push({
      id: String(loc.uuid ?? loc.id),
      name: loc.name ?? "unknown",
      cpo: loc.operator ?? "unknown",
      address: [loc.street, loc.house_number].filter(Boolean).join(" ") || loc.street || "",
      postal_code: loc.postal_code ?? "",
      city: loc.city ?? "",
      country: country || "?",
      lat: Number(loc.latitude),
      lon: Number(loc.longitude),
      max_kw: best,
      status,
      connectors: [...connectors],
      evse_ids: points.map((p) => p.evse_id).filter(Boolean),
      source: "chargecloud",
    });
  }

  return chargers
    .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon))
    .sort((a, b) => b.max_kw - a.max_kw);
}
