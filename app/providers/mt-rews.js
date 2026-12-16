/**
 * Malta provider — source: the official REWS "Charge My Ride" EV charging
 * pillar register, published as a Google My Maps KML:
 *   https://www.rews.org.mt/services/ev-charging-pillars-map/
 *   -> https://www.google.com/maps/d/kml?mid=19fW2…&forcekml=1
 *
 * One keyless KML GET per refresh (~240 placemarks, ~280 KB). No auth, no
 * key. The map is exported by the Climate Action Authority / ctCharge; it
 * is the only machine-readable national register in Malta.
 *
 * Record shape (verified 2026-12-16):
 *   <Placemark>
 *     <name>…</name>
 *     <ExtendedData>
 *       <Data name="Operator"><value>ctCharge Limited</value></Data>
 *       <Data name="Charging Connector Type"><value>CP1: Type 2 │ CP2: CCS</value></Data>
 *       <Data name="Maximum Power Output"><value>CP1: 22, CP2: 50</value></Data>
 *       <Data name="AC/DC"><value>DC</value></Data>
 *       <Data name="Geolocation"><value>35.89, 14.51</value></Data>  (lat, lon)
 *     </ExtendedData>
 *     <Point><coordinates>14.51,35.89,0</coordinates></Point>  (lon, lat)
 *   </Placemark>
 *
 * NETWORK FACT: Malta's network is small and slow — as of 2026-12-16 the 243
 * pillars include 35 DC ones whose strongest CCS pillar delivers 60 kW (one
 * contradictory row claims 250 kW over Type 2 plugs, which can't carry it and
 * is dropped). No pillar reaches the 300 kW dataset threshold, so this
 * provider is expected to keep 0 chargers on the map. It is wired anyway:
 * Malta is then a verified-live country (freshness + counts visible in
 * /api/status) and it will start contributing automatically the day a
 * 300 kW+ pillar is added.
 *
 * Country ownership: MT (see merge.js).
 */

import { fetchWithRetry } from "../httputil.js";

const KML_URL =
  process.env.MT_REWS_KML_URL ||
  "https://www.google.com/maps/d/kml?mid=19fW2XOy0HYzSXVLd7CsBkOZBtGb0Xkg&forcekml=1";
const FETCH_TIMEOUT_MS = 90_000;
// Above this (kW) a value is a data error. Real-world maximums are < 1 MW.
const MAX_PLAUSIBLE_KW = 3000;

// DC connector labels as they appear in the KML -> our plug vocabulary.
const DC_PLUGS = { CCS: "ccs2", CHADEMO: "chademo", CHAdeMO: "chademo" };

function dataValue(block, name) {
  const m = new RegExp(
    `<Data name="${name}[^"]*">\\s*<value>([^<]*)</value>`,
  ).exec(block);
  return m ? m[1].trim() : "";
}

/**
 * @param {Object} opts
 * @param {Object} opts.retained  unused; the snapshot is complete per fetch
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load() {
  const r = await fetchWithRetry(KML_URL, {
    headers: { accept: "application/xml,*/*", "user-agent": "charge-map/0.1" },
    timeoutMs: FETCH_TIMEOUT_MS,
    onRetry: (s, w) => console.log(`mt-rews: retry after ${s} in ${w} ms`),
  });
  if (!r.ok) throw new Error(`GET ${KML_URL} -> ${r.status}`);
  const xml = await r.text();

  const blocks = [...xml.matchAll(/<Placemark>[\s\S]*?<\/Placemark>/g)].map(
    (m) => m[0],
  );
  if (!blocks.length) throw new Error("REWS KML: no placemarks found");

  const chargers = [];
  for (const b of blocks) {
    // Power: "CP1: 22, CP2: 50" (kW per connector).
    const powerText = dataValue(b, "Maximum Power Output");
    const powers = [...powerText.matchAll(/(\d+(?:\.\d+)?)/g)].map((m) =>
      Number(m[1]),
    ).filter((n) => Number.isFinite(n) && n <= MAX_PLAUSIBLE_KW);
    const maxPw = powers.length ? Math.max(...powers) : 0;

    // A pillar qualifies only if it lists a DC connector of a known standard
    // (CCS / CHAdeMO). Type 2-only pillars are AC. (A couple of mislabelled
    // rows claim a high "DC" wattage over Type 2 plugs — those can't carry it
    // and are excluded by this check.)
    const connectorText = dataValue(b, "Charging Connector Type");
    const connectors = new Set();
    for (const [label, plug] of Object.entries(DC_PLUGS)) {
      if (new RegExp(`\\b${label}\\b`).test(connectorText)) connectors.add(plug);
    }
    if (!connectors.size) continue;

    // Coordinates: prefer the <Point> element (lon,lat,alt).
    const coords =
      /<coordinates>\s*([^<]+)<\/coordinates>/.exec(b)?.[1] || dataValue(b, "Geolocation");
    const [lon, lat] = coords.split(",").map((s) => Number(s.trim()));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const cpo = dataValue(b, "Operator") || "unknown";
    const name = (b.match(/<name>([^<]*)<\/name>/)?.[1] || cpo).trim();
    // The pillar lists a CCS/CHAdeMO plug, so its rated output is its DC max.
    chargers.push({
      id: `mt:rews:${name.slice(0, 40)}:${lat.toFixed(5)}:${lon.toFixed(5)}`,
      name,
      cpo,
      address: name,
      postal_code: "",
      city: "Malta",
      country: "MT",
      lat,
      lon,
      max_kw: maxPw,
      status: "unknown", // the register carries no live availability
      connectors: [...connectors],
      evse_ids: [],
      provider: "mt-rews",
      source: "REWS Charge My Ride register (Google My Maps KML)",
    });
  }

  // Malta currently has no 300 kW+ DC pillar (strongest ~60 kW); log it so a
  // kept=0 in the stats is explainable in the ops logs.
  const dcMax = chargers.reduce((m, c) => Math.max(m, c.max_kw), 0);
  console.log(`mt-rews: ${blocks.length} pillars, ${chargers.length} with CCS/CHAdeMO, strongest DC ${dcMax} kW`);

  // Return everything parsed (kept=0 is expected and fine); merge.js filters.
  return { chargers, retained: {} };
}
