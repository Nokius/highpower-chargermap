/**
 * Poland provider — source: the UDT EIPA register (eipa.udt.gov.pl, the
 * official public register of charging/filling stations run by the
 * Technical Inspection Bureau).
 *
 * The index page embeds the full "pools" array in the HTML (≈6k sites:
 * coordinates, charging flag, power_range in kW, numeric connector codes,
 * suspended flag). Sites with a DC connector (T2-combo / T1-combo /
 * CHADEMO) and max power ≥300 kW are then enriched one by one via
 * /ajax/pool_html/{id} (per-point kW, operator name, title, address) —
 * a couple hundred small GETs per daily refresh. /ajax/status overlays
 * live point states (1 = free, 0 = occupied) where present.
 *
 * All ajax endpoints require the header `X-Requested-With: XMLHttpRequest`
 * (HTTP 400 without it). Enrichment degrades gracefully: a failed pool
 * still renders with the register data it has (name "EIPA {id}", the
 * pool-level power, unknown status).
 *
 * Country ownership: PL (see merge.js).
 */

const BASE = process.env.PL_EIPA_BASE_URL || "https://eipa.udt.gov.pl";
// When BASE is a local file (test mirror of the index page), the ajax
// calls must still go to the live host.
const LIVE_BASE = "https://eipa.udt.gov.pl";
import { fetchWithRetry } from "../httputil.js";
const FETCH_TIMEOUT_MS = 60_000;
const ENRICH_CONCURRENCY = 6;
const ENRICH_TIMEOUT_MS = 10 * 60_000; // budget for the whole enrichment pass

// Connector interface codes as printed in the register's own filter legend.
const PLUG_NAMES = {
  "11": "chademo",
  "30": "ccs1",
  "29": "ccs2",
  "17": "type2_cable",
  "10": "type2",
  "18": "type3",
};
const DC_CODES = new Set(["11", "30", "29"]);

// Standard names as they appear in the pool detail HTML (IEC-62196-T2-COMBO, …)
const STANDARD_PLUGS = {
  "T2COMBO": "ccs2",
  "T1COMBO": "ccs1",
  "T2FCABLE": "type2_cable",
  "T2F": "type2",
  "T3C": "type3",
  "CHADEMO": "chademo",
};

const HEADERS = {
  accept: "text/html,application/xhtml+xml",
  "user-agent": "charge-map/0.1",
  "x-requested-with": "XMLHttpRequest",
  referer: BASE + "/",
};

/** Extract the embedded `var pools = [ ... ];` JSON array from the page. */
function poolsFromHtml(html) {
  const m = html.match(/pools\s*=\s*\[/);
  if (!m) return null;
  const start = m.index + m[0].length - 1;
  let depth = 0;
  for (let i = start; i < html.length; i++) {
    if (html[i] === "[") depth++;
    else if (html[i] === "]") {
      depth--;
      if (depth === 0) return JSON.parse(html.slice(start, i + 1));
    }
  }
  return null;
}

function bestStatusFor(statuses) {
  if (statuses.includes("available")) return "available";
  if (statuses.includes("charging")) return "charging";
  if (statuses.includes("faulted")) return "faulted";
  if (statuses.includes("unavailable")) return "unavailable";
  return statuses[0] || "unknown";
}

function stripTags(html) {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Fetch one pool's detail HTML and extract operator / title / address /
 * per-point power and connector standard. Returns null on any failure.
 */
async function enrichPool(id) {
  let doc;
  try {
    const res = await fetchWithRetry(`${LIVE_BASE}/ajax/pool_html/${id}`, {
      headers: HEADERS,
      timeoutMs: FETCH_TIMEOUT_MS,
      tries: 3,
    });
    if (!res.ok) return null;
    doc = JSON.parse(await res.text());
  } catch {
    return null;
  }
  const html = doc.html || "";

  const opMatch = html.match(/Nazwa operatora[\s\S]{0,400}?&nbsp;\s*([^<\n]+?)\s*</);
  const addrMatch = html.match(/Nazwa i adres[\s\S]{0,600}?&nbsp;\s*([^<\n]+?)\s*</);
  let addressFull = addrMatch ? addrMatch[1].trim() : "";
  // the register often duplicates the address: "street, 00-000 City, street, 00-000 City"
  let address = "";
  let city = "";
  let postalCode = "";
  if (addressFull) {
    const parts = addressFull.split(", ");
    if (parts.length >= 4 && parts[0] === parts[2] && parts[1] === parts[3]) {
      parts.length = 2; // duplicated block -> keep one
    }
    if (parts.length >= 2) {
      // "street, 00-000 City" (sometimes just "street, City")
      const m = parts[parts.length - 1].match(/^(\d{2}-\d{3})\s+(.+)$/);
      if (m) {
        postalCode = m[1];
        city = m[2];
      } else {
        city = parts[parts.length - 1];
      }
      address = parts.slice(0, parts.length - 1).join(", ");
    } else {
      const m = parts[0].match(/^(\d{2}-\d{3})\s+(.+)$/);
      if (m) {
        postalCode = m[1];
        city = m[2];
      } else {
        address = parts[0];
      }
    }
  }
  // the register's "title" is "<address or site name> / <EIPA id>" — keep
  // the human-readable part only
  let title = (doc.title || "").trim();
  const idCut = title.search(/\s\/\s[A-Z0-9\-*]{6,}\s*$/);
  if (idCut > 0) title = title.slice(0, idCut).trim();

  const points = [];
  let maxKw = 0;
  // Per-point lines look like:
  //   PL-PKN-E82780201 … Mode4-DC (180 kW) … IEC-62196-T2-COMBO (180 kW) z przewodem
  // The register's own JS assigns each point a numeric id:
  //   PoolFormatter.pointsToRefresh.push(322105)  — that id keys /ajax/status
  const reIds = /&nbsp;\s*([A-Z][A-Z0-9\-*]{5,})\s*/g;
  let m;
  const ids = [];
  while ((m = reIds.exec(html))) ids.push({ id: m[1], pos: m.index });
  for (const { id, pos } of ids) {
    const window = html.slice(pos, pos + 1200);
    const dcKw = [...window.matchAll(/Mode\s*[1-4]\s*[-–]?\s*DC\s*\(\s*(\d+)\s*(?:&nbsp;| )kW\)/g)].map((x) => Number(x[1]));
    const stdMatch = window.match(/IEC[- ]62196[- ][A-Z0-9-]+|CHADEMO/);
    const std = stdMatch ? stdMatch[0].replace(/[- ]/g, "").toUpperCase().replace(/^(IEC)?62196/, "") : null;
    const numMatch = window.match(/pointsToRefresh\.push\((\d+)\)/);
    const kw = dcKw.length ? Math.max(...dcKw) : 0;
    if (kw > maxKw) maxKw = kw;
    points.push({ id, kw, dc: dcKw.length > 0, standard: std, numId: numMatch ? Number(numMatch[1]) : null });
  }
  if (!points.length) {
    for (const x of html.matchAll(/Mode\s*[1-4]\s*[-–]?\s*DC\s*\(\s*(\d+)\s*(?:&nbsp;| )kW\)/g)) {
      const k = Number(x[1]);
      if (k > maxKw) maxKw = k;
    }
  }

  return {
    operator: opMatch ? opMatch[1].trim() : undefined,
    title,
    address,
    city,
    postalCode,
    maxKw,
    points,
  };
}

/**
 * @param {Object} opts
 * @param {Object} opts.retained  { lastPoolHtml: { "<id>": "<json>" } } —
 *   enriched details are retained so a later refresh can reuse them.
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load({ retained = {} } = {}) {
  let html;
  if (BASE.startsWith("file://")) {
    const { readFile } = await import("node:fs/promises");
    html = await readFile(new URL(BASE), "utf8");
  } else {
    const res = await fetchWithRetry(BASE + "/", { headers: HEADERS, timeoutMs: FETCH_TIMEOUT_MS });
    if (!res.ok) throw new Error(`GET ${BASE}/ -> ${res.status}`);
    html = await res.text();
  }
  const pools = poolsFromHtml(html);
  if (!Array.isArray(pools)) throw new Error("pools array not found in EIPA page");

  // Live point states (1 = free / 0 = occupied) — covers a subset of ids,
  // but overlay it where present.
  let statusMap = {};
  try {
    const res = await fetchWithRetry(`${LIVE_BASE}/ajax/status`, { headers: HEADERS, timeoutMs: FETCH_TIMEOUT_MS });
    if (res.ok) statusMap = await res.json();
  } catch {
    /* no live states this round */
  }

  const targets = pools.filter((p) => {
    if (!p.charging) return false;
    const ci = p.connector_interfaces || "";
    const hasDc = [...DC_CODES].some((c) => ci.includes(";" + c + ";"));
    if (!hasDc) return false;
    return (p.power_range?.max || 0) >= 300;
  });

  // Enrich targets with bounded concurrency; per-pool failures degrade, not abort.
  const out = { ...(retained.lastPoolHtml || {}) };
  let next = 0;
  const deadline = Date.now() + ENRICH_TIMEOUT_MS;
  const workers = Array.from({ length: ENRICH_CONCURRENCY }, async () => {
    for (;;) {
      const idx = next++;
      if (idx >= targets.length) return;
      if (Date.now() > deadline) return;
      const t = targets[idx];
      const key = String(t.id);
      let info = null;
      if (out[key]) {
        try {
          info = JSON.parse(out[key]);
        } catch {
          info = null;
        }
      }
      if (!info) info = await enrichPool(t.id);
      if (info) out[key] = JSON.stringify(info);
    }
  });
  await Promise.all(workers);

  const chargers = [];
  for (const t of targets) {
    let info = null;
    try {
      info = JSON.parse(out[String(t.id)] || "null");
    } catch {
      info = null;
    }

    const connectors = new Set();
    const evses = [];
    let kw = Math.round(t.power_range?.max || 0);

    for (const c of (t.connector_interfaces || "").split(";")) {
      if (!c) continue;
      const pl = PLUG_NAMES[c];
      if (pl) connectors.add(pl);
    }
    if (info) {
      for (const p of info.points || []) {
        if (!p.dc) continue;
        const pl = p.standard ? (STANDARD_PLUGS[p.standard] || p.standard.toLowerCase()) : null;
        if (pl) connectors.add(pl);
        if (p.kw > kw) kw = p.kw;
        if (p.id) evses.push(p.id);
      }
      if (info.maxKw > kw) kw = info.maxKw;
    }
    if (!connectors.size) connectors.add("dc");

    // live point states for this pool's numeric point ids (the status file
    // is keyed by the register's internal ids, not the EIPA ones)
    const statuses = [];
    for (const p of info?.points || []) {
      const v = p.numId != null ? statusMap[String(p.numId)] : undefined;
      if (v === 1) statuses.push("available");
      else if (v === 0) statuses.push("charging");
    }
    if (!statuses.length) statuses.push(t.suspended ? "unavailable" : "unknown");

    const cpo = info?.operator || `EIPA ${t.id}`;
    chargers.push({
      id: `pl:eipa:${t.id}`,
      name: info?.title || `EIPA ${t.id}`,
      cpo,
      address: info?.address || "",
      postal_code: info?.postalCode || "",
      city: info?.city || "",
      country: "PL",
      lat: Number(t.latitude),
      lon: Number(t.longitude),
      max_kw: kw,
      status: bestStatusFor(statuses),
      connectors: [...connectors],
      evse_ids: evses,
      provider: "pl-eipa",
      source: "UDT EIPA register (eipa.udt.gov.pl)",
    });
  }

  return { chargers, retained: { lastPoolHtml: out } };
}
