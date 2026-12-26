// ChargeMap frontend — M1 skeleton.
// Fetches /api/chargers, renders Leaflet markers with popups,
// and wires the CPO checkboxes + min-kW slider.

const EU_CENTER = [50.5, 12.0];
const EU_ZOOM = 5;

const statusLabels = {
  available: "available",
  charging: "in use",
  faulted: "out of order",
  unavailable: "unavailable",
  reserved: "reserved",
  occupied: "occupied",
  finishing: "finishing",
  preparing: "preparing",
  suspendedev: "suspended",
  suspendedevse: "suspended",
  undefined: "unknown",
  unknown: "unknown",
};

/** @type {import('leaflet').Map} */
const map = L.map("map").setView(EU_CENTER, EU_ZOOM);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  // Spread tile requests across the OSM mirror pool (a/b/c + main host) —
  // the page already preconnects all four, but without this option Leaflet
  // hits only the main host and the preconnects are dead. OSM's tile usage
  // policy (tile usage policy → "load balancing") expects this.
  subdomains: "abc",
  attribution:
    "&copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a> contributors",
}).addTo(map);

const markers = new Map(); // charger id -> marker
let allChargers = [];
// Debug probe for automated QA (enabled by ?debug): counts exactly what the
// map would render under the current (selection, slider) state — passFor is
// the single source of truth for "what the user sees".
if (new URLSearchParams(location.search).has("debug")) {
  window.__hpcm = {
    cpo: () => [...activeCpos],
    count: () => allChargers.filter((c) => viewEngine.passFor(c)).length,
    countTruck: () => allChargers.filter((c) => viewEngine.passFor(c) && c.is_truck).length,
    // What the disc stage would actually render under the current focus — the
    // same predicate showDiscs() uses (passFor + the CPO/country scope), so
    // QA measures the user-visible number, not the global selection.
    focusCount: () => {
      let n = 0;
      for (const c of allChargers) {
        if (!viewEngine.passFor(c, viewEngine.active)) continue;
        if (viewEngine.activeType === "cpo") {
          const s = Array.isArray(viewEngine.active) ? viewEngine.active : [viewEngine.active];
          if (!s.includes(c.cpo)) continue;
        }
        if (viewEngine.activeType === "country" && viewEngine.active && c.country !== viewEngine.active) continue;
        n++;
      }
      return n;
    },
    focus: () => ({ type: viewEngine.activeType, active: viewEngine.active, truckFocus: viewEngine.truckFocus, topFocus: viewEngine.topFocus }),
    // Where the map currently points (for QA: verify a focus centred on the
    // chargers' real positions with no drift). null while the view is undefined.
    center: () => { const c = map.getCenter(); return { lat: c.lat, lng: c.lng, zoom: map.getZoom() }; },
    zoomTo: (z) => { map.setView(map.getCenter(), z); },
    traceOn: () => {
      window.__calls = window.__calls || [];
      if (window.__calls.wired) return;
      window.__calls.wired = true;
      for (const fn of ["focusCpos", "showAllCpos", "dismissCpoFocus", "restoreList"]) {
        const o = viewEngine[fn];
        viewEngine[fn] = function (...a) { window.__calls.push({ fn, args: a.slice(0, 4).map((x) => Array.isArray(x) ? `[${x.length}]` : x) }); return o.apply(this, a); };
      }
    },
    calls: () => window.__calls || [],
    truckCount: () => allChargers.filter((c) => c.is_truck).length,
    truckKeys: () => truckHdvKeys(),
    slider: () => Number(document.getElementById("kw-slider").value),
    setSlider: (i) => {
      const s = document.getElementById("kw-slider");
      s.value = i;
      s.dispatchEvent(new Event("input"));
      s.dispatchEvent(new Event("change"));
    },
  };
}
const activeCpos = new Set();

/* ------------------------------------------------------------------ *\\
 * Zoom-ladder view engine (issue-033): country badges (zoom 3–5) →
 * count-clusters (zoom 6) → individual discs (zoom 7+). The engine
 * owns marker placement and reacts to zoom, pan and filter changes:
 *  - badges show the per-country count and, when clicked, fly to that
 *    country's discs (a back chip restores the captured initial view);
 *  - clusters are computed over the *visible* area only (60 px screen
 *    grid), so every count is provably correct — the labels sum to
 *    exactly the stations in view, even with partial CPO selections;
 *  - with exactly ONE CPO selected the cluster stage shows its discs
 *    instead: a hand-picked operator's stations must stay visible.
 * All content is static markup + textContent (CSP-safe); sizes ride on
 * classes, never inline styles.
 * ------------------------------------------------------------------ */
const EV_ICON_SVG = `<svg class="ev-station-icon" viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" focusable="false"><path fill="currentColor" d="M19.77,7.23L19.78,7.22L16.06,3.5L15,4.56L17.11,6.67C16.17,7.03 15.5,7.93 15.5,9A2.5,2.5 0 0,0 18,11.5C18.36,11.5 18.69,11.42 19,11.29V18.5A1,1 0 0,1 18,19.5A1,1 0 0,1 17,18.5V14A2,2 0 0,0 15,12H14V5A2,2 0 0,0 12,3H6A2,2 0 0,0 4,5V21H14V13.5H15.5V18.5A2.5,2.5 0 0,0 18,21A2.5,2.5 0 0,0 20.5,18.5V9C20.5,8.31 20.22,7.68 19.77,7.23M18,10A1,1 0 0,1 17,9A1,1 0 0,1 18,8A1,1 0 0,1 19,9A1,1 0 0,1 18,10M8,18V13.5H6L10,6V11H12L8,18Z"/></svg>`;

// A truck pad (HPC at a motorway rest stop / parking garage serving trucks)
// is signalled by the sources in the site *name* — or, where the name is a bare
// operator label ("Milence", "Shell Deutschland GmbH"), in the *address*.
// Precision rule (issue-095, user 2026-12-25): a marked site must be CLEARLY
// for heavy-duty transport; capability ("trucks possible", plain CCS) never
// marks, and ambiguous words are excluded — "Transporter" is a VAN in German,
// "Nutzfahrzeug" any commercial vehicle. The name list therefore holds only
// unambiguous truck words (2026-12-25 audit: incl. plural "trucks", FR
// "camions", "poids lourd", NO "tungtransport"); word boundaries keep
// "transport" and street names like "Melkweg" (letters l-k-w) from
// false-matching. This string is the single source of truth —
// test/truck-detect.test.mjs reads it back from here, and app/hdv-history.js
// asserts the sync-side copy is byte-identical.
const TRUCK_NAME_RE = /\b(truck|trucks|lkw|lastbil\w*|lasten|lastwagen|camions|camion|poids[ -]lourds|tungtransport)\b/i;
// Address fallback: only DEDICATED truck-area wording marks a site (the name
// is a bare operator label but the registered address says "LKW Parkplatz").
// (a) unambiguous truck words, or (b) truck/camion + a parking/depot/stop
// word — and capability notes ("trucks possible" / "möglich") are rejected:
// "a truck could fit" is not "designed for trucks" (2 NL sites, 2026-12-25).
const TRUCK_ADDR_DEDICATED = /\b(lkw|lastwagen|lastbil\w*|poids[ -]lourds|tungtransport)\b/i;
const TRUCK_ADDR_AREA = /\b(truck|trucks|camion)\b/i;
const TRUCK_ADDR_ZONE = /\b(parking|parkplatz|stellplatz|depot|stop|zone|aire|hal|b[åa]sen)\b/i;
const TRUCK_ADDR_NOT = /\b(truck|trucks|lkw)\s*(possible|m\u00f6glich|mogelijk|mulig)\b/i;

// Re-derived after every /api/chargers load (initial + the 24 h silent
// refresh) so the truck pills/chips track the live dataset. Tags each charger
// c.is_truck and builds per-CPO {truck, total}; a CPO whose truck share is
// non-trivial carries .oriented so the filter row can chip it.
const truckStats = {};
const TRUCK_ORIENTED_MIN_SHARE = 0.25; // >=25% of a CPO's >=300 kW fleet is truck
const TRUCK_ORIENTED_MIN_COUNT = 2; // and at least two pads (a single 100% CPO is noise)
// Name is the primary signal; the address fallback catches sites whose name is
// a bare operator label but whose address is a dedicated truck area (6 DE
// "LKW Parkplatz" sites, 2026-12-25 audit). Capability notes never mark.
// The server stamps the full signal stack (operator field E, name/address A,
// 1 MW MCS cabling, mislabel power anomaly D, HDV-only CPO tier G) onto every
// charger as `hdv_source` (issue-095, app/hdv-cpos.mjs). The client trusts it
// and renders the matching reason line; hasTruckSignal() below is only the
// fallback for responses from a pre-stack sync (so an old API still shows the
// name-based marks instead of nothing). The tier table behind the reason text
// is public/js/hdv-cpos.js (generated from tools/research/hdv-cpos.json).
const HDV_REASON = {
  name: () => "site name or registered address says so",
  mcs: (c) => (c.max_kw >= 1000 ? "1 MW cabling — only heavy vehicles plug into MCS" : "MCS (1 MW class) cabling — heavy-vehicle design"),
  anomaly: (c) => `register lists ${(c.connectors || []).join(", ")}, but ${fmtPower(c.max_kw)} is only possible on a 1 MW (MCS) gun`,
  hdv_only: (c) => `${cpoDisplay(c.cpo)} operates a heavy-duty-only network — every site is a truck facility`,
  "no-nobil": (c) => `NOBIL register classifies the points for ${c.hdv_class === "bus" ? "buses" : "trucks"}`,
  "se-nobil": (c) => `NOBIL register classifies the points for ${c.hdv_class === "bus" ? "buses" : "trucks"}`,
};
function hdvReason(c) {
  const r = HDV_REASON[c.hdv_source];
  if (r) return r(c);
  // provider E without a recognised source name (future feeds)
  return "operator data marks this site for heavy vehicles";
}
function hasTruckSignal(c) {
  if (TRUCK_NAME_RE.test(c.name || "")) return true;
  const ad = (c.address || "") + " " + (c.city || "");
  if (TRUCK_ADDR_DEDICATED.test(ad)) return true;
  if (TRUCK_ADDR_AREA.test(ad) && TRUCK_ADDR_ZONE.test(ad) && !TRUCK_ADDR_NOT.test(ad)) return true;
  return false;
}
function refreshTruckStats() {
  for (const k of Object.keys(truckStats)) delete truckStats[k];
  for (const c of allChargers) {
    // Server flag first (full stack, incl. anomaly + HDV-only tier); the
    // client name/address rule is the fallback for pre-stack responses.
    c.is_truck = c.hdv_source ? true : hasTruckSignal(c);
    const s = (truckStats[c.cpo] = truckStats[c.cpo] || { truck: 0, total: 0 });
    s.total++;
    if (c.is_truck) s.truck++;
    // The committed HDV tier table (issue-095 G) states the operator identity:
    // "only" CPOs are 100 % truck by definition; "operator" CPOs carry a
    // verified badge. Both keep `oriented` so the per-row chip stays dense —
    // the master box no longer reads this flag (it selects every CPO with a
    // single HDV-marked site, truckHdvKeys, issue-132/#203 refinement).
    const t = hdvTier(c.cpo);
    if (t) s.hdvTier = t.hdv;
  }
  for (const k of Object.keys(truckStats)) {
    const s = truckStats[k];
    s.oriented = s.hdvTier === "only" || s.hdvTier === "operator"
      || (s.truck >= TRUCK_ORIENTED_MIN_COUNT
        && s.total > 0 && (s.truck / s.total) >= TRUCK_ORIENTED_MIN_SHARE);
  }
}
// Tier-table lookup mirroring the server resolver (app/hdv-cpos.mjs): raw
// key, first word (full operator names in c.cpo), then a normalised alias
// pass (g&v == g-v). The generated table is keyed by the research key.
function hdvTier(cpo) {
  const t = window.HDV_CPOS || {};
  if (t[cpo]) return t[cpo];
  const first = String(cpo ?? "").trim().split(/\s+/)[0];
  if (first && t[first]) return t[first];
  const n = (x) => String(x ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const nk = n(cpo);
  const nf = n(first);
  for (const k of Object.keys(t)) {
    const nk2 = n(k);
    if (nk2 === nk || nf && nk2 === nf) return t[k];
  }
  return null;
}
// Small inlined truck glyph for the CPO filter row (Font Awesome Free
// "truck", CC BY 4.0 — see README Attribution; the MDI truck we first tried
// is a stroke icon that fills in as a black blob at 13 px, so the FA variant,
// whose cab/wheels stay legible, is the one we ship). Same pattern as the
// ev-station icon: inlined, CSP-safe, sized by class. Issue-095.
// The CPOs with HDV-marked chargers (the "Heavy-duty CPO" master box selects
// exactly this set, via truckHdvKeys()). Derived from truckStats, which
// refreshTruckStats() keeps current after every /api/chargers load.
// The master box's selection set (issue-095, refined 2026-12-25 per #203):
// EVERY operator with at least one HDV-marked charger — the exact set whose
// rows wear the per-row truck icon. The box and the chips must agree, or the
// list advertises an operator the box refuses to select. `oriented` (the
// >=2-sites / >=25%-share rule) still steers the per-row chip, not the master
// box: a CPO with a single verified HDV hub is still an HDV CPO.
function truckHdvKeys() {
  return Object.keys(truckStats).filter((k) => truckStats[k].truck > 0);
}
const TRUCK_ICON_SVG = `<svg class="truck-icon" viewBox="0 0 640 512" width="15" height="12" aria-hidden="true" focusable="false"><path fill="currentColor" fill-rule="evenodd" d="M624 352h-16V243.9c0-12.7-5.1-24.9-14.1-33.9L494 110.1c-9-9-21.2-14.1-33.9-14.1H416V48c0-26.5-21.5-48-48-48H48C21.5 0 0 21.5 0 48v320c0 26.5 21.5 48 48 48h16c0 53 43 96 96 96s96-43 96-96h128c0 53 43 96 96 96s96-43 96-96h48c8.8 0 16-7.2 16-16v-32c0-8.8-7.2-16-16-16zM160 464c-26.5 0-48-21.5-48-48s21.5-48 48-48 48 21.5 48 48-21.5 48-48 48zm320 0c-26.5 0-48-21.5-48-48s21.5-48 48-48 48 21.5 48 48-21.5 48-48 48zm80-208H416V144h44.1l99.9 99.9V256z"/></svg>`;

// Human country names for the badge hover/accessible label and the #meta
// line (setMeta -> scopeLabel -> countryName). Only the live dataset
// countries are listed (16 EU + Switzerland, UK, Norway + Türkiye = 20);
// keep in sync when adding a country (issue-087). Any other code falls back
// to itself.
const COUNTRY_NAMES = {
  AT: "Austria", BE: "Belgium", CH: "Switzerland", CY: "Cyprus", DE: "Germany", ES: "Spain",
  DK: "Denmark",
  FI: "Finland", FR: "France", GB: "United Kingdom", GR: "Greece", IE: "Ireland",
  LT: "Lithuania", NL: "Netherlands", NO: "Norway", PL: "Poland", PT: "Portugal",
  SE: "Sweden", TR: "T\u00fcrkiye",
};

const viewEngine = {
  built: false,
  view: null, // "badges" | "clusters" | "discs"
  active: null, // focused country (badge click) or null
  destZoom: null, // destination zoom while a fly animation runs
  flight: false, // true only while a fly animation is in flight
  activeType: null, // "country" (badge click) | "cpo" (detail stat) | null
  listSnapshot: null, // pre-focus CPO-list state (rows + masters), for the back chip / take-over
  pendingPre: null, // selection BEFORE the list edit that is about to create a focus (issue-042)
  editRestored: false, // the capture phase already restored the pre-focus state for this box edit — the box's own handler must defer (issue-046)
  editHandled: false, // the capture phase fully handled this box edit (it already mutated the focus) — the box's own handler must defer (issue-046)
  fallbackEntryBand: null, // the slider band when the CPO focus was (re)created — the per-CPO band fallback (issue-048) is armed ONLY at this band (issue-057)
  topFocus: false, // the active CPO focus is the Top 20 view (issue-046); leaving it always returns to ALL CPOs
  truckFocus: false, // the active CPO focus is the "Heavy-duty CPO" (truck) view (issue-095); leaving it returns to ALL CPOs
  initView: null, // the app's fitBounds view, for the back chip
  clusterLayer: null,
  mapHooksBound: false,
  bubbles: new Map(), // cc -> { marker, pts, lat, lon }
  backChip: null,

  fmtN(n) {
    return n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, "") + "k" : String(n);
  },

  // ISO-3166 alpha-2 → emoji flag (regional indicator pair, U+1F1E6 for
  // "A" … U+1F1EB for "Z"). Null for anything that isn't exactly two A–Z
  // letters (malformed feed data) — the badge then shows the code text, and
  // the "??" placeholder can never break the badge. All 18 dataset countries
  // are valid. Emoji are plain text: the OS emoji font colors them, so there
  // is no image, no webfont and no CSP impact.
  flag(cc) {
    const s = String(cc || "").replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase();
    if (s.length !== 2) return null;
    let out = "";
    for (const ch of s) {
      const cp = ch.charCodeAt(0);
      if (cp < 65 || cp > 90) return null;
      out += String.fromCodePoint(0x1f1e6 + cp - 65);
    }
    return out;
  },

  passes(c) {
    return activeCpos.has(c.cpo) && c.max_kw >= KW_STEPS[Number(el("kw-slider").value)];
  },
  // passes() plus the per-CPO band fallback (issue-048). Only active while a
  // CPO focus is up; for everything else it is exactly passes(). The fallback
  // keeps a CPO focus from rendering an empty map when the CPO has no charger
  // in the selected band — it renders the CPO at the largest band ≤ selected
  // in which it has chargers.
  passFor(c, scope) {
    // Without a CPO focus this is exactly passes() — the fallback must not
    // touch the all-operators view. Exception (issue-132/#204): a COUNTRY
    // focus entered from the Heavy-duty CPO (truck) view composes with the
    // view's HDV gate — the gate is a property of the view, not of the CPO
    // focus, so clicking the Germany badge while the truck box is checked
    // must show Germany's HDV sites, not its whole ≥400 kW fleet (which
    // used to fly there: 373 instead of 20).
    if (this.activeType !== "cpo") {
      if (this.activeType === "country" && this.truckFocus) {
        return this.passes(c) && c.is_truck;
      }
      return this.passes(c);
    }
    if (!activeCpos.has(c.cpo)) return false;
    // The Top 20 view is a strict band filter ACROSS its operators — the
    // per-CPO fallback must not apply there (issue-053), or at the 1 MW
    // band it would widen every operator down to its own largest band and
    // show e.g. 607 sub-1 MW stations. The fallback only serves the
    // "focus one or a few CPOs" case, where an empty map is the problem.
    if (this.topFocus || this.truckFocus) {
      // The Heavy-duty CPO (truck) view shows only the HDV-marked sites of the
      // selected operators — a mixed CPO (Uno-X, Q8, St1…) must not dump its
      // whole car fleet into a truck view (issue-095 showstopper, 2026-12-25
      // live QA). HDV-only operators (Milence) pass this naturally: every
      // one of their >=300 kW sites is marked hdv by the sync. The power band
      // still applies, so the slider narrows within the HDV set.
      if (this.truckFocus) {
        // issue-131: a SINGLE-CPO truck focus (the per-row truck icon) needs
        // issue-048's band fallback — over the HDV histogram — so a CPO whose
        // HDV sites all sit below the selected band (EVN: 12 HDV sites at
        // 300–360 kW at the default 400 band) shows "the next lower value"
        // of its HDV sites instead of an empty map. The fallback follows the
        // CPO only at the band the focus was created at (fallbackEntryBand);
        // move the slider anywhere else and the filter is strict again.
        // The Heavy-duty CPO master view (a MULTI-operator focus) stays strict
        // — like Top 20 (issue-053): a cross-operator view must not widen
        // every operator down to its own largest band.
        if (!Array.isArray(this.active)) {
          if (this.fallbackEntryBand !== Number(el("kw-slider").value)) {
            return c.max_kw >= KW_STEPS[Number(el("kw-slider").value)] && c.is_truck;
          }
          return c.is_truck && c.max_kw >= cpoEffectiveBand.forCpo(c.cpo, Number(el("kw-slider").value), true);
        }
        return c.max_kw >= KW_STEPS[Number(el("kw-slider").value)] && c.is_truck;
      }
      return c.max_kw >= KW_STEPS[Number(el("kw-slider").value)];
    }
    // With a CPO focus: the charger's own CPO decides the band. If that CPO
    // has chargers in the selected band the band stays the selected one
    // (identical to passes); if not, it steps down to the highest lower band
    // the CPO has chargers in (issue-048) — a CPO focus is never an empty map
    // just because the CPO has nothing in the selected band. The fallback is
    // armed only while the slider sits at the band the focus was CREATED at
    // (fallbackEntryBand, set in focusCpos): move the slider to any other
    // band and the filter becomes strict again (c.max_kw >= that band) — a
    // 396 kW CPO focused at 400 shows nothing at 1200 instead of being
    // dragged back down to 350 (issue-057). The view is a pure function of
    // (selection, slider position): the band only "follows" the CPO at the
    // one position where an empty map was the problem.
    if (this.fallbackEntryBand !== Number(el("kw-slider").value)) {
      return c.max_kw >= KW_STEPS[Number(el("kw-slider").value)];
    }
    const band = cpoEffectiveBand.forCpo(c.cpo, Number(el("kw-slider").value));
    return c.max_kw >= band;
  },

  // zoom ladder: badges 3–5 → clusters 6 → discs 7+
  viewAt(z) {
    return z <= 5 ? "badges" : z === 6 ? "clusters" : "discs";
  },

  clusterIcon(n) {
    const size = n > 500 ? "cd-l" : n > 100 ? "cd-m" : "cd-s";
    const label = n >= 1000 ? Math.round(n / 100) + "00" : String(n);
    return L.divIcon({
      className: "hm-cluster-wrap",
      html: '<div class="hm-cluster-disc ' + size + '">' + escapeHtml(label) + "</div>",
      iconSize: [n > 500 ? 44 : n > 100 ? 38 : 32, n > 500 ? 44 : n > 100 ? 38 : 32],
    });
  },

  // Country names for the badge's accessible/hover label ("Germany
  // (1445 stations)"); falls back to the code itself.
  countryName(cc) {
    return COUNTRY_NAMES[cc] || cc;
  },

  bubbleIcon(cc, n, isActive) {
    const f = this.flag(cc);
    const lead = f
      ? '<i class="hm-fl">' + f + "</i>"
      : "<b>" + escapeHtml(cc) + "</b>";
    const title = escapeHtml(this.countryName(cc) + " (" + n + " stations)");
    return L.divIcon({
      className: "hm-bub-wrap",
      html: '<div class="hm-bub' + (isActive ? " active" : "") + '" title="' + title + '">' +
        lead + "<span>" + this.fmtN(n) + "</span></div>",
      // the flag glyph is a touch wider than the two-letter code
      iconSize: [f ? 90 : 84, 26],
      iconAnchor: [f ? 45 : 42, 13],
    });
  },

  build() {
    this.built = true;
    this.initView = { center: map.getCenter(), zoom: map.getZoom() };
    const by = {};
    for (const c of allChargers) (by[c.country] = by[c.country] || []).push(c);
    for (const [cc, pts] of Object.entries(by)) {
      // sanitize: the badge label is built from the feed's country field
      const safe = String(cc || "").replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase() || "??";
      const lat = pts.reduce((a, c) => a + c.lat, 0) / pts.length;
      const lon = pts.reduce((a, c) => a + c.lon, 0) / pts.length;
      const m = L.marker([lat, lon], { icon: this.bubbleIcon(safe, pts.length, false) });
      m.on("click", () => this.focusCountry(safe));
      this.bubbles.set(safe, { marker: m, pts, lat, lon });
    }
    const back = document.createElement("button");
    back.type = "button";
    back.id = "hm-back";
    back.style.display = "none"; // the only inline style: a display toggle
    back.textContent = "← All countries";
    back.addEventListener("click", () => {
      // issue-044: while a CPO focus was captured into "strongest" mode the
      // chip stays visible as the "back" to that focus. Clicking it exits the
      // strongest view and restores the focus (selection, mirrored list, chip,
      // and a fly back to the pre-strongest view) — the same restore
      // clearStrongestFocus performs on a slider/box/search exit, now reachable
      // straight from the chip. Without this, strongest hid the chip and the
      // user had no visible way back.
      if (strongestFocus) {
        document.querySelectorAll(".map-cpo-wrap.strongest-ring").forEach((w) =>
          w.classList.remove("strongest-ring"));
        clearStrongestFocus();
        return;
      }
      if (this.activeType === "cpo" && (this.topFocus || this.truckFocus)) {
        // The Top 20 / Heavy-duty CPO (truck) views return to the home view — ALL CPOs —
        // regardless of what was selected before they were checked (issue-046).
        this.showAllCpos();
      } else if (this.activeType === "country" && this.truckFocus) {
        // A country focus drilled in FROM the truck view: back goes up one
        // level — to the truck view (the box stays checked), not home
        // (issue-132/#204: the gate is a view property; the country drill is
        // a refinement inside it, like the slider is).
        const keys = truckHdvKeys();
        if (keys.length) {
          this.active = null;
          this.activeType = null;
          this.fallbackEntryBand = null;
          this.focusCpos(keys, true, false, false, true);
          return;
        }
        this.showAllCpos();
      } else {
        const wasCpo = this.activeType === "cpo";
        this.active = null;
        this.activeType = null;
        this.fallbackEntryBand = null;
        // A CPO focus left behind an EMPTY pre-state (the user selected a
        // single CPO after deselecting everything) must not "restore" into a
        // 0-of-N dead end: back goes to the home view — all CPOs selected,
        // chargers on the map (issue-058). Any non-empty pre-state is still
        // restored exactly (issue-042); country focus has no selection
        // pre-state to begin with.
        const snap = this.listSnapshot;
        const preEmpty = snap && Object.values(snap.rows).every((v) => !v);
        if (wasCpo && preEmpty) this.showAllCpos();
        else this.restoreList();
      }
      if (this.initView) {
        this.destZoom = this.initView.zoom; // the view decision follows the destination
        this.beginFlight();
        map.flyTo(this.initView.center, this.initView.zoom, { duration: 0.6 });
      }
      this.sync();
    });
    el("map").appendChild(back);
    this.backChip = back;
    if (!this.mapHooksBound) {
      this.mapHooksBound = true;
      map.on("zoomend", () => this.sync());
      // clusters AND discs follow pans: the disc stage is viewport-culled
      // (issue-153/#230), so a pan must bring the entered chargers in and
      // take the exited ones out — otherwise a panned view shows holes.
      map.on("moveend", () => { if (this.view === "clusters" || this.view === "discs") this.sync(); });
    }
    this.sync();
  },

  focusCountry(cc) {
    this.active = cc;
    this.activeType = "country"; // vs "cpo" — one focus at a time
    // passFor, not passes: under the truck view the fly-to bounds are the
    // country's HDV sites (issue-132/#204); otherwise passFor IS passes.
    const pts = this.bubbles.get(cc).pts.filter((c) => this.passFor(c));
    if (pts.length) {
      const bounds = L.latLngBounds(pts.map((c) => [c.lat, c.lon]));
      this.destZoom = Math.min(Math.max(map.getBoundsZoom(bounds, false, [30, 30]), 6), 8);
      this.beginFlight();
      map.flyToBounds(bounds, { padding: [30, 30], maxZoom: 8, duration: 0.6 });
    }
    this.sync();
  },

  // ---- CPO-list mirror (issue-041) ----------------------------------
  // Focusing a CPO from the detail card used to leave the CPO list showing
  // every operator checked while the map showed only one — a contradiction.
  // The focus now mirrors the list (only this CPO checked) and remembers the
  // previous selection so the back chip / any later filter edit can restore
  // it, keeping "back" a true restore.
  snapshotList() {
    const box = el("cpo-filter");
    const rows = {};
    box.querySelectorAll("label[data-cpo] input").forEach((cb) => { rows[cb.dataset.cpo] = cb.checked; });
    const allCb = box.querySelector(".cpo-all:not(.cpo-top-all):not(.cpo-truck-all) input");
    const topCb = box.querySelector(".cpo-top-all input");
    const truckCb = box.querySelector(".cpo-truck-all input");
    this.listSnapshot = { rows, all: allCb ? allCb.checked : false, top: topCb ? topCb.checked : false, truck: truckCb ? truckCb.checked : false };
    return this.listSnapshot; // so callers can use it as an inline fallback
  },
  // Show ALL CPOs and drop the map focus. This is the home view and the
  // restore target of the Top 20 focus: issue-046 — "back … I want all CPOs
  // shown, not to return to the previous state". The Top 20 box is a VIEW
  // toggle (show the top 20 / show everything), never a selection edit, so
  // it never snapshots or restores a pre-check selection.
  showAllCpos() {
    const box = el("cpo-filter");
    box.querySelectorAll("label[data-cpo] input").forEach((cb) => { cb.checked = true; });
    activeCpos.clear();
    for (const c of allChargers) activeCpos.add(c.cpo);
    const allCb = box.querySelector(".cpo-all:not(.cpo-top-all):not(.cpo-truck-all) input");
    const topCb = box.querySelector(".cpo-top-all input");
    const truckCb = box.querySelector(".cpo-truck-all input");
    if (allCb) allCb.checked = true;
    if (topCb) topCb.checked = false;
    if (truckCb) truckCb.checked = false;
    this.active = null;
    this.activeType = null;
    this.fallbackEntryBand = null;
    this.listSnapshot = null;
    this.topFocus = false;
    this.truckFocus = false;
  },
  // Snapshot from an explicit CPO key set (instead of the live boxes). The
  // list-driven focus path uses this: the user's click IS the mirror, so the
  // box state at focus time already contains the focused CPO — "back" must
  // restore the state from BEFORE the click (issue-042).
  snapshotFromCpos(keys) {
    const on = new Set(keys);
    const allKeys = [...new Set(allChargers.map((c) => c.cpo))];
    const topKeys = (window.CPO_TOP20 || []).filter((k) => allKeys.includes(k));
    const truckKeys = truckHdvKeys().filter((k) => allKeys.includes(k));
    const rows = {};
    for (const k of allKeys) rows[k] = on.has(k);
    this.listSnapshot = {
      rows,
      all: allKeys.length > 0 && on.size === allKeys.length,
      // Same "exactly the top 20" rule as syncMasters (issue-046): a full
      // pre-state must not snapshot the Top 20 box as checked.
      top: topKeys.length > 0 && on.size === topKeys.length && topKeys.every((k) => on.has(k)),
      truck: truckKeys.length > 0 && on.size === truckKeys.length && truckKeys.every((k) => on.has(k)),
    };
  },
  // Mirror a CPO selection (one or several) into the filter list: the
  // selected boxes on, everything else off, masters in the derived state,
  // and activeCpos := the selection. Runs when a CPO focus starts or a list
  // edit reshapes it (issue-041/042).
  mirrorList(cpos) {
    const box = el("cpo-filter");
    const on = new Set(cpos);
    box.querySelectorAll("label[data-cpo] input").forEach((cb) => { cb.checked = on.has(cb.dataset.cpo); });
    activeCpos.clear();
    for (const cpo of cpos) activeCpos.add(cpo);
    const allKeys = [...new Set(allChargers.map((c) => c.cpo))];
    const topKeys = (window.CPO_TOP20 || []).filter((k) => allKeys.includes(k));
    const truckKeys = truckHdvKeys().filter((k) => allKeys.includes(k));
    const allCb = box.querySelector(".cpo-all:not(.cpo-top-all):not(.cpo-truck-all) input");
    const topCb = box.querySelector(".cpo-top-all input");
    const truckCb = box.querySelector(".cpo-truck-all input");
    if (allCb) allCb.checked = allKeys.length > 0 && on.size === allKeys.length;
    if (topCb) topCb.checked = topKeys.length > 0 && on.size === topKeys.length
      && topKeys.every((k) => on.has(k));
    if (truckCb) truckCb.checked = truckKeys.length > 0 && on.size === truckKeys.length
      && truckKeys.every((k) => on.has(k));
  },
  restoreList() {
    if (!this.listSnapshot) return;
    const box = el("cpo-filter");
    const snap = this.listSnapshot;
    // A true restore: the boxes go back to exactly what they held before the
    // focus — including an empty pre-state (issue-042). The Top 20 view is
    // different: it is a view toggle that always returns to ALL CPOs (the
    // showAllCpos path, issue-046), which is why it never uses this.
    box.querySelectorAll("label[data-cpo] input").forEach((cb) => { cb.checked = !!snap.rows[cb.dataset.cpo]; });
    activeCpos.clear();
    for (const [cpo, on] of Object.entries(snap.rows)) if (on) activeCpos.add(cpo);
    const allCb = box.querySelector(".cpo-all:not(.cpo-top-all):not(.cpo-truck-all) input");
    const topCb = box.querySelector(".cpo-top-all input");
    const truckCb = box.querySelector(".cpo-truck-all input");
    if (allCb) allCb.checked = snap.all;
    if (topCb) topCb.checked = snap.top;
    if (truckCb) truckCb.checked = snap.truck;
    this.listSnapshot = null;
  },

  // Focus one or several CPOs on the map like a country badge: their discs
  // (the normal cluster stage for a wide multi-focus), a back chip to the
  // captured overview, and the CPO list mirroring the selection. The slider
  // is untouched. (Replaces the old isolateCpo, which mutated the filters.)
  // From the list (fromList) a focus is only created when the selection is a
  // MINORITY of the operators (n*2 < total): unchecking one box from "all"
  // is trimming, not a selection. The detail-card stat (focusCpo) always
  // focuses, no matter what.
  focusCpos(cpos, fly = true, fromList = false, topFocus = false, truckFocus = false) {
    // The back-button rule (issue-045): unless ALL operators are shown there
    // must be a back button — so any proper non-empty subset is a focus
    // (chip + mirror + snapshot), not just a minority one (issue-042's
    // n*2 < total gate hid the only way back after e.g. unchecking "Top 20").
    // n === total (all shown) or n === 0 (nothing selected) is not a focus.
    const total = new Set(allChargers.map((c) => c.cpo)).size;
    if (fromList && (cpos.length === 0 || cpos.length >= total)) {
      this.dismissCpoFocus();
      this.pendingPre = null;
      return;
    }
    if (!cpos.length) { this.dismissCpoFocus(); return; }
    if (this.activeType === "cpo" && (this.topFocus || this.truckFocus)) {
      // Re-shaping the Top 20 / Heavy-duty CPO (truck) focus (a row edit during it):
      // "leaving" it always returns to ALL CPOs (issue-046), so no pre-state
      // is recorded.
      this.pendingPre = null;
    } else if (this.activeType !== "cpo") {
      // The snapshot for "back" must be the state BEFORE this focus, never
      // the focus itself:
      // - from the list (fromList): the click that created the focus IS the
      //   mirror, so the live boxes already contain the focused CPO — use
      //   pendingPre, stashed by the click-capture listener before the flip.
      // - from the stat (focusCpo): the stat flips no box; the live list as
      //   of the click IS the pre-focus state (the mirror runs after this).
      // - focus switch (a CPO focus already active): keep the first snapshot
      //   (handled above — this block is skipped).
      // Recording the live boxes on the list path would make "back" restore
      // into the focus (issue-041/043); a stale pendingPre on the stat path
      // would record some earlier click's pre-state.
      if (fromList) this.snapshotFromCpos(this.pendingPre || []);
      else this.snapshotList();
      this.pendingPre = null;
    }
    this.active = cpos.length === 1 ? cpos[0] : [...cpos];
    const freshCpoFocus = this.activeType !== "cpo";
    this.activeType = "cpo";
    this.topFocus = topFocus === true;
    this.truckFocus = truckFocus === true;
    // Arm the band fallback (issue-048) at the slider's band when a focus is
    // FRESHLY created (issue-057): a CPO with nothing in that band shows its
    // highest lower band at that one position. Compositions (adding/removing
    // CPOs while a focus is up, the strongest-exit restore) do NOT re-arm it
    // — the armed band belongs to the focus, not to any later edit, so the
    // view stays a pure function of (selection, slider position): moving the
    // slider off that band makes the filter strict again, at every zoom.
    if (freshCpoFocus) this.fallbackEntryBand = Number(el("kw-slider").value);
    this.mirrorList(cpos);
    if (fly) {
      const pts = allChargers.filter((c) => cpos.includes(c.cpo));
      if (pts.length) {
        const bounds = L.latLngBounds(pts.map((c) => [c.lat, c.lon]));
        const natural = map.getBoundsZoom(bounds, false, [30, 30]);
        // Wide selections fit below the discs floor; the unclamped fit would
        // land at zoom 4 and the ladder would read that as "badges" —
        // dropping the focus the instant the flight starts. Clamp to the
        // discs floor, same as country focus.
        this.destZoom = Math.min(Math.max(natural, 6), 8);
        this.beginFlight();
        if (natural < 6) {
          map.flyTo(bounds.getCenter(), 6, { duration: 0.6 });
        } else {
          map.flyToBounds(bounds, { padding: [30, 30], maxZoom: 8, duration: 0.6 });
        }
      }
    }
    this.sync();
  },
  focusCpo(cpo) { this.focusCpos([cpo], true); },
  // Drop a CPO focus without touching the (already user-defined) selection:
  // a list edit that empties the selection or brings it back to the whole
  // dataset uses this — the boxes already show the right state.
  dismissCpoFocus() {
    this.active = null;
    this.activeType = null;
    this.fallbackEntryBand = null;
    this.listSnapshot = null;
    this.sync();
  },

  // The user's selected CPOs (all, or a subset)
  selection() {
    const all = new Set(allChargers.map((c) => c.cpo));
    return activeCpos.size === all.size ? null : allChargers.filter((c) => activeCpos.has(c.cpo));
  },

  // Mark the map as mid-flight; the flight flag is dropped when the fly
  // settles. A fly that lands on the SAME zoom fires only `moveend` (and a
  // same-position no-op might fire neither), so both plus a short timeout
  // clear it — a stale flag would otherwise pin the view decision to the
  // destination zoom forever.
  beginFlight() {
    this.flight = true;
    const end = () => { this.flight = false; };
    map.once("zoomend", end);
    map.once("moveend", end);
    setTimeout(end, 1200);
  },

  targetView() {
    // A stale destZoom would keep the "zoom out drops the focus" rule
    // dead forever; it only steers the decision while a fly is in flight.
    if (!this.flight) this.destZoom = null;
    // during fly animations the current zoom still reports the old level;
    // use the destination so the ladder decision can't race the flight
    const z = Math.max(map.getZoom(), this.destZoom || 0);
    if (this.active) {
      // A focus survives zooming out (issue-049): the old behaviour
      // DISCARDED it at z <= 4 (active = null), which hid the back chip while
      // the CPO list stayed narrowed — no way back, exactly what issue-045
      // forbids. At the badge tier the map shows the counts of the current
      // selection (passes() already filters it) and the chip stays; "back"
      // flies to the captured overview as before.
      if (z <= 4) return "badges";
      if (!Array.isArray(this.active)) {
        // Country focus, or a single-CPO focus: discs at any zoom ≥5 (a
        // single CPO's discs are sparse and meaningful; never swallow them
        // into clusters at zoom 6).
        return "discs";
      }
      // A multi-CPO focus follows the normal ladder (badges ≤5, clusters 6,
      // discs 7+) so a wide selection stays legible.
      return this.viewAt(z);
    } else {
      this.destZoom = null;
    }
    // exactly one selected CPO → its discs are sparse and meaningful;
    // never swallow them into clusters at zoom 6
    if (activeCpos.size === 1 && this.selection()) {
      return z <= 5 ? "badges" : "discs";
    }
    return this.viewAt(z);
  },

  clearAll() {
    // hasLayer is a Set lookup in Leaflet 1.9 (O(1)), so a full scan over
    // the registered markers is cheap AND authoritative: it also takes down
    // any marker a non-ladder code path (legacy strongest mode) put on the
    // map, which the disc-stage Set would miss.
    for (const c of allChargers) {
      const m = markers.get(c.id);
      if (m && map.hasLayer(m)) map.removeLayer(m);
    }
    if (this._discOn) this._discOn.clear(); // the disc Set is now stale
    for (const b of this.bubbles.values()) if (map.hasLayer(b.marker)) map.removeLayer(b.marker);
    if (this.clusterLayer) {
      map.removeLayer(this.clusterLayer);
      this.clusterLayer.clearLayers();
    }
  },

  // The focused scope as a human-readable label (meta line and chip):
  // CPO focus names the operator (display name, count for a multi-focus),
  // country focus the country NAME, not the ISO code (issue-045 — "← DE" read
  // as a code, "← Germany" is the operator you actually clicked).
  scopeLabel(scope) {
    if (!scope) return "";
    if (this.activeType === "cpo") {
      if (!Array.isArray(scope)) {
        // A single CPO: the display name, with a tier-aware qualifier when the
        // focus came from the truck icon (issue-129) — the chip must name what
        // the user got (only the truck sites), not the whole fleet. The phrase
        // is tier-aware (mirroring the detail-card badge) so "HDV-only" is
        // NEVER used for a mixed operator: Uno-X/Q8/St1 run truck facilities
        // among car chargers and must read as HDV *sites of* that operator,
        // not as an HDV-only network (that phrase is reserved for Milence/
        // ElectroFleet/nanuq, whose whole fleet is truck facilities).
        if (this.truckFocus) {
          const t = hdvTier(scope);
          const qual = t ? (t.hdv === "only" ? "HDV-only network" : "verified HDV sites") : "truck sites";
          return cpoDisplay(scope) + " · " + qual;
        }
        return cpoDisplay(scope);
      }
      // Exactly the top-20 set (and nothing else) reads "Top 20" — the
      // master box's own name — instead of the bare count (issue-046).
      // Compare against the FULL top-20 list, never the (mirrored)
      // selection — a small focus of top-20 members must not misread as
      // "Top 20".
      const allKeys = [...new Set(allChargers.map((c) => c.cpo))];
      const topKeys = (window.CPO_TOP20 || []).filter((k) => allKeys.includes(k));
      if (topKeys.length > 0 && scope.length === topKeys.length
          && topKeys.every((k) => scope.includes(k))) return "Top 20";
      // Exactly the HDV set (and nothing else) reads "Heavy-duty CPO" — the
      // master box's own name (issue-095), not the bare count.
      const truckKeys = truckHdvKeys().filter((k) => allKeys.includes(k));
      if (truckKeys.length > 0 && scope.length === truckKeys.length
          && truckKeys.every((k) => scope.includes(k))) return "Heavy-duty CPO";
      return scope.length + " operators";
    }
    if (this.activeType === "country") return this.countryName(scope);
    return scope;
  },
  setMeta(n, scope) {
    const scopeLabel = this.scopeLabel(scope);
    const detail = scopeLabel ? ` <span class="of">· ${escapeHtml(scopeLabel)}</span>` : "";
    el("meta").innerHTML = EV_ICON_SVG + '<span class="count">' + n + '</span><span class="of"> of ' +
      allChargers.length + " stations</span>" + detail;
    this.setChip();
  },
  // The back chip is shared by both focus kinds (and the "strongest" view);
  // its label says which one is active and what "back" restores. Hidden only
  // when nothing is focused — i.e. all operators are shown.
  setChip() {
    if (strongestFocus) {
      // "Strongest" narrows the map: the chip stays visible and names the
      // place "back" returns TO (043/044/045) — the captured focus when one
      // was taken into strongest (so a chained "strongest" still points at the
      // first capture), otherwise the strongest operator itself. Multi-focus
      // labels by count.
      this.backChip.style.display = "block";
      const cap = strongestFocus.cpoFocus;
      const label = cap
        ? (cap.cpos.length > 1 ? cap.cpos.length + " operators" : cpoDisplay(cap.cpos[0]))
        : cpoDisplay(strongestFocus.cpo);
      this.backChip.textContent = "← " + escapeHtml(label) + " · all operators";
      return;
    }
    this.backChip.style.display = this.active ? "block" : "none";
    const suffix = this.activeType === "cpo" ? "all operators"
      : this.truckFocus ? "Heavy-duty CPO" : "All countries";
    this.backChip.textContent = "← " + escapeHtml(this.active ? this.scopeLabel(this.active) : "All")
      + " · " + suffix;
  },

  showBadges() {
    this.clearAll();
    let total = 0;
    for (const [cc, b] of this.bubbles) {
      // passFor (not passes) so a CPO focus keeps its band fallback at the
      // badge tier too (issue-052): the badges count the same stations the
      // disc stage draws, one selection = one number at every zoom. (Arrow,
      // not a bare reference: passFor reads `this`, unlike the old passes.)
      const n = b.pts.filter((c) => this.passFor(c)).length;
      if (!n) continue;
      b.marker.setIcon(this.bubbleIcon(cc, n, this.active === cc));
      map.addLayer(b.marker);
      total += n;
    }
    this.setMeta(total, null);
  },

  // Discs (zoom 7+): individual CPO discs. VIEWPORT-CULLED — only chargers
  // inside the current view (padded 15% against pan jitter) live in the DOM.
  // Pre-v0.7.9 fix (issue-153/#230) this added EVERY charger matching the
  // filter at once: 14k divIcon markers with favicons, and on iPhone that
  // froze all of Safari at the zoom-6→7 transition. The delta below keeps
  // the existing marker DOM and only adds the newly-entered / removes the
  // newly-exited chargers, so a pan is a handful of DOM ops, never a
  // 14k-node rebuild. During a flyTo flight we are additive-only (no
  // removals): the in-flight view is a moving target and the destination's
  // zoomend/moveend sync reconciles for real — that costs one full pass at
  // the end, which is exactly when the user stops interacting. A changed
  // scope or dataset (filter, focus, refresh) still clears and rebuilds.
  showDiscs(scope) {
    const cpoScope = this.activeType === "cpo" ? scope : null;
    const sig = this.activeType + "|" + (scope ? JSON.stringify(scope) : "") + "|" + allChargers.length;
    if (this._discSig !== sig) {
      this.clearAll();
      this._discSig = sig;
      this._discOn = new Set();
    }
    if (!this._discOn) this._discOn = new Set();
    // additive-only while a flight is in progress (see above)
    const additive = !!this.flight;
    const b = map.getBounds().pad(0.15);
    const shouldHave = new Set();
    let n = 0;
    for (const c of allChargers) {
      if (!this.passFor(c, scope)) continue;
      if (cpoScope && !cpoScope.includes(c.cpo)) continue;
      if (this.activeType === "country" && scope && c.country !== scope) continue;
      n++;
      if (!b.contains([c.lat, c.lon])) continue;
      shouldHave.add(c.id);
    }
    // "what is missing from the DOM" (a Set lookup per candidate — O(on),
    // idempotent: independent of the bookkeeping Set, so a re-entrant sync
    // while a chunk stream is still landing never produces holes).
    const adds = [...shouldHave].filter((id) => {
      const m = markers.get(id);
      return m && !map.hasLayer(m);
    });
    const drops = [];
    if (!additive) {
      for (const id of this._discOn) {
        if (!shouldHave.has(id)) drops.push(id);
      }
    }
    // Chunked build (issue-155/#233): the disc stage at a wide low zoom
    // holds ~1k icons; building them in ONE synchronous pass blocked the
    // main thread for ~1 s right after zoomend — the map sat on its old
    // stage (badges/clusters) through the whole zoom and then went blank:
    // the "stuck" markers. The FIRST chunk lands synchronously, in the same
    // frame the old stage clears, so there is never a blank map; the rest
    // streams in over following animation frames. `adds` is computed from
    // the real layer state (idempotent), so a pan or the final zoomend
    // reconciliation that re-enters showDiscs mid-stream just bumps the
    // generation below and the stale stream stops on its next frame.
    const CHUNK = 150;
    const on = this._discOn;
    const first = adds.slice(0, CHUNK);
    const rest = adds.slice(CHUNK);
    for (const id of first) {
      const m = markers.get(id);
      if (m) map.addLayer(m);
      on.add(id);
    }
    for (const id of drops) {
      on.delete(id);
      const m = markers.get(id);
      if (m && map.hasLayer(m)) map.removeLayer(m);
    }
    if (rest.length) {
      const gen = (this._discGen = (this._discGen || 0) + 1);
      const pump = () => {
        if (gen !== this._discGen) return; // a newer sync owns the view now
        const next = rest.splice(0, CHUNK);
        for (const id of next) {
          const m = markers.get(id);
          if (m && !map.hasLayer(m)) map.addLayer(m);
          on.add(id); // keep the bookkeeping exact even if the stream stops
        }
        if (rest.length) requestAnimationFrame(pump);
      };
      requestAnimationFrame(pump);
    }
    this.setMeta(n, scope);
  },

  // Pixel-grid clustering over the visible area only, so every count is
  // provably correct: the labels cover exactly the stations on screen.
  showClusters() {
    this.clearAll();
    if (!this.clusterLayer) {
      this.clusterLayer = L.layerGroup();
    }
    this.clusterLayer.clearLayers();
    map.addLayer(this.clusterLayer); // clearAll detached it; re-attach (idempotent)
    const b = map.getBounds().pad(0.1); // margin against pan jitter
    const z = map.getZoom();
    const cellPx = 60;
    const origin = map.project([b.getNorth(), b.getEast()], z);
    const cells = new Map();
    let n = 0;
    const sel = this.selection();
    // The meta reports the FULL filtered selection (independent of the zoom
    // stage — issue-051); the cluster labels count only the in-viewport
    // chargers (they must cover exactly what is on screen).
    let total = 0;
    for (const c of allChargers) {
      // passFor (not passes): under a CPO focus the per-CPO band fallback
      // (issue-048) must apply here too, so the cluster stage counts the
      // same stations as the badge and disc stages (issue-052).
      if (!this.passFor(c)) continue;
      if (sel && !activeCpos.has(c.cpo)) continue;
      total++;
      if (!b.contains([c.lat, c.lon])) continue;
      n++;
      const p = map.project([c.lat, c.lon], z);
      const key = Math.floor((p.x - origin.x) / cellPx) + ":" + Math.floor((p.y - origin.y) / cellPx);
      const arr = cells.get(key);
      if (arr) arr.push(c);
      else cells.set(key, [c]);
    }
    for (const cell of cells.values()) {
      if (cell.length === 1) {
        // Through the layerGroup, not the map: a direct map.addLayer here
        // put lone-charge discs OUTSIDE the group, so the next stage change
        // (clearAll only detaches the group + the disc-stage Set) orphaned
        // them on the map — they stayed at the old zoom, the "stuck" marker
        // at the badge→cluster transition (issue-155/#233).
        this.clusterLayer.addLayer(markers.get(cell[0].id));
      } else {
        const lat = cell.reduce((a, c) => a + c.lat, 0) / cell.length;
        const lon = cell.reduce((a, c) => a + c.lon, 0) / cell.length;
        const m = L.marker([lat, lon], { icon: this.clusterIcon(cell.length) });
        m.on("click", () => map.setView([lat, lon], Math.min(z + 2, 8)));
        this.clusterLayer.addLayer(m);
      }
    }
    this.setMeta(total, null);
  },

  // Restore the captured overview (used by the "isolate" filter button);
  // the ladder then re-declares the view from the destination zoom.
  resetView() {
    if (!this.built || !this.initView) return;
    this.destZoom = this.initView.zoom;
    map.flyTo(this.initView.center, this.initView.zoom, { duration: 0.5 });
  },

  sync() {
    // "Strongest for this CPO" mode owns the map directly (legacy per-marker
    // view); the ladder must not redraw on top of it while it is active.
    if (strongestFocus) return;
    // A stale focus type must not outlive the focus itself.
    if (!this.active) { this.activeType = null; this.fallbackEntryBand = null; }
    const t = this.targetView();
    if (t !== this.view) this.view = t;
    if (this.view === "badges") this.showBadges();
    else if (this.view === "clusters") this.showClusters();
    else this.showDiscs(this.active);
  },
};


const el = (id) => document.getElementById(id);

// The slider is banded, not linear: one stop per real product threshold that
// actually exists in the data (300/350/400/450/500/600/700/800/1000/1200).
// A uniform 50 kW step would leave ~95% of the track above 450 kW empty —
// 98.6% of all chargers sit at 300–450 kW, and the 700–1200 range holds only
// ~12 stations (1.2% each). The index is the slider value; see index.html.
// Zone labels show the grouped kW ranges: 300-400, 450-600, 700-1000, 1 MW-1.2 MW.
const KW_STEPS = [300, 350, 400, 450, 500, 600, 700, 800, 1000, 1200];
// The band a charger of `kw` sits in: the highest band threshold ≤ kw
// (a 396 kW charger is in the 350 band; a 600 kW one in the 600 band).
// Used to point the slider thumb at the "strongest" threshold so the thumb
// and the kW readout agree (issue-050).
function bandIndexForKw(kw) {
  for (let i = KW_STEPS.length - 1; i >= 0; i--) {
    if (kw >= KW_STEPS[i]) return i;
  }
  return 0;
}
// Per-CPO effective band (issue-048): a CPO focus must never land on an
// empty map. If the CPO has no charger in the selected band, its effective
// band is the highest lower band in which it has chargers — "the next
// smaller available value". If even the highest lower band is empty (no
// chargers at all), the selected band is kept (the view is empty either
// way). Returns a band value usable as `c.max_kw >= band`.
const cpoEffectiveBand = (() => {
  // Two histograms: `by` counts every charger of the CPO (the issue-048
  // fallback for a normal CPO focus); `hdvBy` counts only the HDV-marked
  // ones. The truck focus (issue-129b) shows the HDV subset, so ITS fallback
  // must find the highest lower band with an HDV charger — the "next smaller
  // available value" of what the view actually shows (issue-131). Counting
  // the whole fleet there would fall back to a band where the truck view is
  // still empty (EVN: fleet to 500 kW, HDV sites only to 360 kW).
  const by = {};
  const hdvBy = {};
  // cpo -> band index -> count; `onlyTruck` restricts the count to is_truck
  // (is_truck is set by refreshTruckStats() before every rebuild).
  const rebuild = (onlyTruck) => {
    const table = onlyTruck ? hdvBy : by;
    for (const k in table) delete table[k];
    for (const c of allChargers) {
      if (onlyTruck && !c.is_truck) continue;
      const m = c.max_kw;
      if (!m || m <= 0) continue;
      let idx = -1;
      for (let i = 0; i < KW_STEPS.length; i++) {
        if (m >= KW_STEPS[i]) idx = i; else break;
      }
      if (idx < 0) continue;
      (table[c.cpo] = table[c.cpo] || new Array(KW_STEPS.length).fill(0))[idx]++;
    }
  };
  const forCpo = (cpo, selectedIdx, truckOnly = false) => {
    const counts = (truckOnly ? hdvBy : by)[cpo];
    const selectedBand = KW_STEPS[selectedIdx];
    if (!counts) return selectedBand; // no chargers at all — keep the band
    // The CPO has charger(s) in (or above) the selected band: no fallback.
    for (let i = selectedIdx; i < KW_STEPS.length; i++) {
      if (counts[i] > 0) return selectedBand;
    }
    // None in the selected band: fall back to the HIGHEST lower band in
    // which it has charger(s) ("the next smaller available value").
    for (let i = selectedIdx - 1; i >= 0; i--) {
      if (counts[i] > 0) return KW_STEPS[i];
    }
    return selectedBand; // nothing below either — the view is empty regardless
  };
  return { rebuild, forCpo };
})();

/**
 * Official brand spelling for a CPO key ("EnBW", "IONITY", "E.ON", …).
 * The dataset only carries the lowercased first word as the CPO key, so the
 * display name comes from the CPO_LOGOS manifest; unknown keys fall back to a
 * capitalised form of the key. Used in the filter list, the popups and the
 * marker titles — the underlying filter still matches on the raw key.
 * @param {string} cpo key from the dataset
 */
function cpoDisplay(cpo) {
  const raw = String(cpo ?? "").trim();
  if (!raw) return "Unknown";
  const key = raw.toLowerCase();
  // Normalize Turkish characters for lookup (e.g. "doğuş" -> "dogus")
  const normKey = key.normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || key;
  const entry = (window.CPO_LOGOS || {})[normKey] || (window.CPO_LOGOS || {})[normKey.split(/\s+/)[0]];
  if (entry && entry.display) return entry.display;
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

// 300..950 -> "kW", 1000+ -> "MW" (1 MW, 1.05 MW, 1.2 MW, …)
function fmtPower(kw) {
  const k = Number(kw);
  if (k >= 1000) {
    const mw = parseFloat((k / 1000).toFixed(2));
    return `${mw} MW`;
  }
  return `${k} kW`;
}


function fmtPowerNumber(kw) {
  const k = Number(kw);
  if (k >= 1000) {
    const mw = parseFloat((k / 1000).toFixed(2));
    return `${mw}`;
  }
  return `${k}`;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

/**
 * Small CPO logo for the filter list and popups. The manifest (cpo-logos.js)
 * maps a lowercased CPO name to a 64 px favicon; the same company often
 * appears under several spellings across feeds ("IONITY" vs
 * "IONITY GmbH Sp. z o.o."), so the exact key is tried first, then the
 * first word of the name. Anything unknown gets a colored initial-letter
 * badge instead.
 * @param {string} cpo operator name
 * @param {number} [size] px (default 20)
 */
function logoHtml(cpo, size = 20) {
  const name = cpoDisplay(cpo);
  const manifest = window.CPO_LOGOS || {};
  const key = String(cpo).toLowerCase();
  const firstWord = key.split(/\s+/)[0];
  const entry = manifest[key] || manifest[firstWord];
  if (entry && entry.file) {
    // data-cpo lets the delegated <img error> listener (CSP-safe: the
    // Content-Security-Policy blocks inline onerror handlers) rebuild the
    // letter badge when the logo 404s.
    return `<img class="cpo-logo" width="${size}" height="${size}" loading="lazy"
      alt="" src="/${entry.file}" data-cpo="${escapeHtml(cpo)}" />`;
  }
  return initialBadge(name, size);
}

function initialBadge(name, size) {
  const s = String(name).trim();
  const letter = (s[0] || "?").toUpperCase();
  // Hue badge (pluto v0.7.2 look) without inline styles: the per-operator
  // hue hsl(Σcharcode,45%,30%) is quantized to one of 36 10° buckets and
  // carried as a class (hb-0…hb-35, style.css), so the strict CSP stays.
  return `<span class="cpo-logo cpo-logo-fallback ${hueClass(s)}">${escapeHtml(letter)}</span>`;
}

// Operator hue, quantized to 10° buckets → class name for the CSS rules.
function hueClass(name) {
  const s = String(name).trim();
  const hue = (s.length ? [...s].reduce((a, c) => a + c.charCodeAt(0), 0) : 0) % 360;
  return "hb-" + (Math.round(hue / 10) % 36);
}

async function load() {
  const [chargersRes, statusRes] = await Promise.all([
    fetch("/api/chargers"),
    fetch("/api/status").catch(() => null),
  ]);
  if (!chargersRes.ok) throw new Error(`GET /api/chargers -> ${chargersRes.status}`);
  allChargers = await chargersRes.json();
  refreshTruckStats(); // per-charger truck flag + per-CPO truck share (issue-095)
  cpoEffectiveBand.rebuild(); // per-CPO band histogram for the fallback (issue-048)
  cpoEffectiveBand.rebuild(true); // HDV-only histogram: the truck focus's fallback (issue-131)
  
  // Validate that we have chargers with valid coordinates before fitting bounds
  const validChargers = allChargers.filter(c => c.lat && c.lon);
  for (const c of allChargers) addMarker(c);
  
  // Only fit bounds if we have valid chargers with coordinates
  if (validChargers.length) {
    const bounds = L.latLngBounds(validChargers.map((c) => [c.lat, c.lon]));
    map.fitBounds(bounds, { padding: [30, 30], maxZoom: 6, animate: false });
    // The whole-EU bounds fit below zoom 5 (and far below on phones); the
    // badge/cluster ladder expects the start at zoom 5, so clamp it up.
    // fitBounds is non-animated here so getZoom() is final when checked.
    if (map.getZoom() < EU_ZOOM) map.setZoom(EU_ZOOM, { animate: false });
  }
  
  buildCpoFilter();
  // M2-2: no more ticks
  updateActiveBars();
  // The zoom-ladder engine takes over the map (badges / clusters / discs)
  // now that allChargers + markers are populated; it captures the current
  // fit as its "overview" for the back chip, then draws the first stage.
  viewEngine.build();
  applyFilters();
  const status = await statusRes.json().catch(() => null);
  window.__status = status; // popups render the per-source freshness line from it
  setStatusBadge(status);
  // While the (at most) daily sync runs in the background, watch the tiny
  // /api/status and swap in the fresh dataset once it lands — never poll
  // the full charger list.
  if (status && status.refreshing) watchRefresh();
}

function watchRefresh() {
  if (window.__watching) return;
  window.__watching = true;
  const timer = setInterval(async () => {
    const res = await fetch("/api/status").catch(() => null);
    if (!res) return;
    const status = await res.json().catch(() => null);
    if (!status) return;
    setStatusBadge(status);
    if (status.refreshing) return; // still syncing
    clearInterval(timer);
    window.__watching = false;
    if (status.fetchedAt && status.count && status.count !== allChargers.length) {
      // fresh data is ready — one small load, then we're done
      const d = await (await fetch("/api/chargers")).json();
      for (const m of markers.values()) map.removeLayer(m);
      markers.clear();
      allChargers = d;
      refreshTruckStats(); // keep the truck pills/chips in sync (issue-095)
      cpoEffectiveBand.rebuild(); // refresh the per-CPO band histogram (issue-048)
      cpoEffectiveBand.rebuild(true); // HDV-only histogram: the truck focus's fallback (issue-131)
      for (const c of allChargers) addMarker(c);
      // Only fit bounds if we have valid chargers with coordinates
      const validChargers = allChargers.filter(c => c.lat && c.lon);
      if (validChargers.length) {
        const bounds = L.latLngBounds(validChargers.map((c) => [c.lat, c.lon]));
        map.fitBounds(bounds, { padding: [30, 30], maxZoom: 6, animate: false });
        if (map.getZoom() < EU_ZOOM) map.setZoom(EU_ZOOM, { animate: false });
      }
      // Rebuild the zoom-ladder engine on the fresh dataset (same overview
      // view — the data-derived fit center/zoom is captured at build).
      viewEngine.bubbles.clear();
      if (viewEngine.backChip) viewEngine.backChip.remove();
      viewEngine.clusterLayer = null;
      viewEngine.built = false;
      viewEngine.view = null;
      viewEngine.active = null;
      viewEngine.activeType = null;
      viewEngine.fallbackEntryBand = null;
      viewEngine.flight = false;
      viewEngine.destZoom = null;
      viewEngine.listSnapshot = null;
      viewEngine.build();
      buildCpoFilter();
      applyFilters();
      setStatusBadge(await (await fetch("/api/status")).json().catch(() => null));
    }
  }, 5000);
}

// Render a timestamp as "16 Dec 2026" (or with time) in the viewer's locale
// but in UTC, with the year always shown — "16/12" alone reads as "this
// year" and looks wrong whenever the data was fetched a different year, and
// the browser's regional format (12/16 vs 16/12) should not change the badge.
function setStatusBadge(status) {
  const badge = el("mode-badge");
  if (!status) return;
  // statusBadge derives the label + sample/normal class for BOTH API shapes
  // (issue-121): the Node shape carries `mode`; the Go shape does not, so the
  // old switch(status.mode) fell to its default and the live site permanently
  // read "sample data". Node-shape label strings are unchanged.
  const s = window.statusBadge ? window.statusBadge.state(status) : null;
  if (!s) return;
  badge.classList.toggle("badge-sample", s.sample);
  badge.textContent = s.label + (status.error ? ` (sync error: ${String(status.error).slice(0, 40)})` : "");
}

function buildCpoFilter() {
  const cposRaw = [...new Set(allChargers.map((c) => c.cpo))];
  cposRaw.forEach((cpo) => activeCpos.add(cpo));
  // Order: the largest fast-charging CPOs by EVSE count first (top20,
  // in rank order), then the rest alphabetically.
  const top = (window.CPO_TOP20 || []).filter((k) => cposRaw.includes(k));
  const restKeys = cposRaw.filter((k) => !top.includes(k)).sort();
  const cpos = [...top, ...restKeys];
  const box = el("cpo-filter");
  box.innerHTML = "";

  // Select-all / deselect-all control above the list, plus a "Top 20" group
  // box so the largest-by-EVSEs set can be toggled as one.
  const all = document.createElement("label");
  all.className = "cpo-all";
  const allCb = document.createElement("input");
  allCb.type = "checkbox";
  allCb.checked = true;
  allCb.title = "Toggle all CPOs";
  const topBox = document.createElement("label");
  topBox.className = "cpo-all cpo-top-all";
  const topCb = document.createElement("input");
  topCb.type = "checkbox";
  // Unchecked by default (issue-046): all 484 CPOs are on at load, so a
  // derived "all top-20 are on" state read as if a filter were active. The
  // box is a focus control — checking it is how you get "the top 20 shown".
  topCb.checked = false;
  topCb.title = "Show the top 20 CPOs";
  // The Heavy-duty CPO (truck) master box (issue-095): a view toggle exactly like Top
  // 20 — checking it shows only the truck-oriented operators (the ones
  // wearing the truck chip in the list). Created here (before syncMasters)
  // so the master-sync closure can reference it.
  const truckBox = document.createElement("label");
  truckBox.className = "cpo-all cpo-truck-all";
  const truckCb = document.createElement("input");
  truckCb.type = "checkbox";
  truckCb.checked = false;
  truckCb.title = "Show only the truck / heavy-duty transport operators";
  // Both master boxes mirror the state derived from the individual checks.
  const syncMasters = () => {
    const truckKeys = truckHdvKeys();
    allCb.checked = cpos.every((k) => activeCpos.has(k));
    // The Top 20 box reflects "this selection IS the top 20" (issue-046),
    // not "all top 20 happen to be on" — the latter is true whenever the
    // full list is on and reads as a phantom focus.
    topCb.checked = top.length > 0 && activeCpos.size === top.length
      && top.every((k) => activeCpos.has(k));
    // The Heavy-duty CPO (truck) box reflects "this selection IS the truck-oriented
    // operators" (issue-095) — same exact-set rule as Top 20.
    truckCb.checked = truckKeys.length > 0 && activeCpos.size === truckKeys.length
      && truckKeys.every((k) => activeCpos.has(k));
  };
  // A list selection that is a MINORITY of the operators (n*2 < total) is a
  // map focus: it gets the back chip, the mirrored list and the same
  // snapshot/restore as the detail card's "N chargers" stat (issue-041/042).
  // Unchecking one box from "all" is trimming, not a selection, so no chip.
  // It flies to the selection only when exactly one CPO is left — the
  // whittling-down case must not fly on every click. pendingPre carries the
  // pre-click selection so "back" restores the state before THIS click.
  // Returns true when a focus was created (the map is already in sync);
  // otherwise the caller still runs applyFilters().
  const autoFocusFromSelection = (flySingle) => {
    if (viewEngine.activeType === "cpo") return true; // edits composed by endMapFocus
    const n = activeCpos.size;
    const total = new Set(allChargers.map((c) => c.cpo)).size;
    // Back-button rule (issue-045): any non-empty PROPER subset is a focus
    // (chip + mirror), not just a minority (issue-042's n*2 < total gate hid
    // the only way back after unchecking e.g. "Top 20" or a single box).
    // n === total (all shown) or n === 0 (nothing) is not a focus.
    if (n > 0 && n < total) { viewEngine.focusCpos([...activeCpos], flySingle && n === 1, true); return true; }
    viewEngine.pendingPre = null; // no focus created — drop the pending state
    return false;
  };
  // A click on any CPO/master box (CAPTURE phase, i.e. before the box's own
  // handler runs and before it flips the state) stashes the pre-click
  // selection. The row/master handlers use this for their focus snapshot;
  // the detail card's "N chargers" stat uses it too — its click fires no
  // row `change`, so without this it would snapshot the live boxes, which
  // already reflect the focus (issue-041/043's restore-into-focus bug).
  box.addEventListener("click", (e) => {
    const t = e.target;
    if (t.matches && t.matches('input[type="checkbox"][data-cpo], .cpo-all input')) {
      viewEngine.pendingPre = [...activeCpos];
    }
  }, true);
  allCb.addEventListener("change", () => {
    clearStrongestFocus();
    if (viewEngine.editRestored || viewEngine.editHandled) {
      viewEngine.editRestored = false;
      viewEngine.editHandled = false;
      viewEngine.pendingPre = null;
      const wantAll = allCb.checked; // the user's click, before re-derivation
      syncMasters();
      // If the click asked for "all on" but the capture restored a partial
      // pre-state, respect the click (select everything) — the capture's
      // restore is only meaningful when leaving, which it already did.
      if (wantAll) { cpos.forEach((cpo) => activeCpos.add(cpo)); syncMasters(); }
      applyFilters();
      return; // endMapFocus already handled this edit (issue-046)
    }
    if (allCb.checked) cpos.forEach((cpo) => activeCpos.add(cpo));
    else cpos.forEach((cpo) => activeCpos.delete(cpo));
    box.querySelectorAll("label[data-cpo] input").forEach((cb) => {
      cb.checked = allCb.checked;
    });
    syncMasters();
    if (!autoFocusFromSelection(false)) applyFilters();
    viewEngine.pendingPre = null; // consumed (or unused) — never stale
  });
  topCb.addEventListener("change", () => {
    clearStrongestFocus();
    if (viewEngine.editRestored) {
      viewEngine.editRestored = false;
      viewEngine.pendingPre = null;
      syncMasters();
      viewEngine.sync();
      return; // the capture phase already restored the pre-focus state
    }
    if (viewEngine.editHandled) {
      // The capture phase already acted on this edit (entered/kept/entered-
      // no-op the Top 20 view, or left it to all CPOs). Either way the boxes
      // now hold the post-edit state, so re-derive the masters and redraw —
      // do NOT re-apply the toggle on top of it (that would undo it).
      viewEngine.editHandled = false;
      viewEngine.pendingPre = null;
      syncMasters();
      applyFilters();
      return;
    }
    // No focus is up (or a non-Top-20 one the capture left untouched): this
    // click is a pure TOGGLE (issue-046). Checking shows exactly the top 20
    // (a focus, with a back chip); unchecking shows all CPOs again.
    if (topCb.checked) {
      // Enter the Top 20 focus. Leaving it (back chip, unchecking, or any
      // box edit) returns to ALL CPOs — the box is a view toggle, not a
      // selection edit (issue-046).
      for (const k of cpos) {
        if (top.includes(k)) activeCpos.add(k); else activeCpos.delete(k);
      }
      box.querySelectorAll("label[data-cpo] input").forEach((cb) => {
        cb.checked = top.includes(cb.dataset.cpo);
      });
      syncMasters();
      viewEngine.focusCpos([...top], false, true, true);
    } else {
      // Leave it: show ALL CPOs (issue-046). If the capture phase already
      // left the view (focus dropped) showAllCpos is an idempotent no-op;
      // otherwise it leaves a focus the capture didn't touch.
      if (viewEngine.activeType === "cpo" && viewEngine.topFocus) {
        viewEngine.showAllCpos();
      }
      syncMasters();
      applyFilters();
    }
    // The capture click-listener stashes pendingPre on EVERY box click,
    // focus or not — clear it so a stale value can never be consumed by a
    // later focus creation (issue-042).
    viewEngine.pendingPre = null; // consumed (or unused) — never stale
  });
  // The Heavy-duty CPO (truck) master box (issue-095): a view toggle exactly like Top
  // 20 — checked shows only the truck-oriented operators (the ones wearing
  // the truck chip in the list), unchecked returns to ALL CPOs. Composes with
  // the focus engine through the same capture-phase path as topCb.
  truckCb.addEventListener("change", () => {
    clearStrongestFocus();
    if (viewEngine.editRestored) {
      viewEngine.editRestored = false;
      viewEngine.pendingPre = null;
      syncMasters();
      viewEngine.sync();
      return; // the capture phase already restored the pre-focus state
    }
    if (viewEngine.editHandled) {
      viewEngine.editHandled = false;
      viewEngine.pendingPre = null;
      syncMasters();
      applyFilters();
      return;
    }
    const truckKeys = truckHdvKeys();
    if (truckCb.checked) {
      if (!truckKeys.length) return; // no HDV sites anywhere — no truck view
      for (const k of cpos) {
        if (truckKeys.includes(k)) activeCpos.add(k); else activeCpos.delete(k);
      }
      box.querySelectorAll("label[data-cpo] input").forEach((cb) => {
        cb.checked = truckKeys.includes(cb.dataset.cpo);
      });
      syncMasters();
      viewEngine.focusCpos([...truckKeys], false, true, false, true);
    } else {
      if (viewEngine.activeType === "cpo" && viewEngine.truckFocus) {
        viewEngine.showAllCpos();
      }
      syncMasters();
      applyFilters();
    }
    viewEngine.pendingPre = null; // consumed (or unused) — never stale
  });
  all.append(allCb, " All");
  topBox.append(topCb, " Top 20");
  truckBox.append(truckCb, " ");
  const truckGlyph = document.createElement("span");
  truckGlyph.className = "cpo-truck-badge";
  truckGlyph.innerHTML = TRUCK_ICON_SVG;
  truckBox.append(truckGlyph, " (beta)");
  const masters = document.createElement("div");
  masters.className = "cpo-masters";
  masters.append(all, topBox, truckBox);
  box.append(masters);

  // Search field lives OUTSIDE the scrollable list (in its own #cpo-search
  // slot below the list) so it is always visible and usable, not scrolled
  // away with the rows. It filters the rows of both sections by name.
  const searchWrap = el("cpo-search");
  searchWrap.innerHTML = ""; // idempotent: this function re-runs on a background refresh
  const searchInput = document.createElement("input");
  searchInput.type = "text";
  searchInput.className = "cpo-search-input";
  searchInput.placeholder = "Search CPO…";
  searchInput.setAttribute("aria-label", "Search charge point operators");
  searchWrap.append(searchInput);

  const cpoRows = []; // { cpo, label, inTop }
  let topHead = null;
  let restHead = null;
  let topStarted = false;
  let restHeaderDone = false;
  for (const cpo of cpos) {
    if (cpo === top[0] && !topStarted) {
      topHead = document.createElement("div");
      topHead.className = "cpo-section-head";
      topHead.textContent = "Top 20 — largest by EVSE count (≥100 kW)";
      box.append(topHead);
      topStarted = true;
    }
    if (topStarted && !top.includes(cpo) && !restHeaderDone) {
      restHead = document.createElement("div");
      restHead.className = "cpo-section-head";
      restHead.textContent = "Other operators";
      box.append(restHead);
      restHeaderDone = true;
    }
    const label = document.createElement("label");
    label.dataset.cpo = cpo;
    if (top.includes(cpo)) label.classList.add("cpo-top");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = true;
    cb.dataset.cpo = cpo; // so the master "All"/"Top 20" boxes can sync this box
    cb.addEventListener("change", () => {
      clearStrongestFocus();
      if (viewEngine.editRestored || viewEngine.editHandled) {
        viewEngine.editRestored = false;
        viewEngine.editHandled = false;
        viewEngine.pendingPre = null;
        syncMasters();
        viewEngine.sync();
        return; // endMapFocus already restored the pre-focus state (issue-046)
      }
      if (cb.checked) activeCpos.add(cpo);
      else activeCpos.delete(cpo);
      syncMasters();
      // A selection made through the list gets the same focus treatment as
      // the detail card's "N chargers" stat — the map flies only when
      // exactly one CPO is left. The pre-click selection was stashed in
      // pendingPre by the click-capture listener BEFORE the flip, so the
      // new focus snapshots it ("back" restores the state before THIS
      // click, not the focus itself). Edits made while a focus is already
      // active are composed by endMapFocus (capture phase) instead and keep
      // the original snapshot.
      if (!autoFocusFromSelection(true)) applyFilters();
      viewEngine.pendingPre = null; // consumed (or unused) — never stale
    });
    label.append(cb);
    label.insertAdjacentHTML("beforeend", logoHtml(cpo, 14));
    // The CPO name is a button that opens the operator's in-app detail view
    // (brand, site, footprint). Clicking the checkbox toggles the filter;
    // clicking the name never does.
    const nameBtn = document.createElement("button");
    nameBtn.type = "button";
    nameBtn.className = "cpo-name-btn";
    nameBtn.dataset.cpo = cpo;
    nameBtn.textContent = cpoDisplay(cpo);
    nameBtn.title = "Show operator details";
    nameBtn.addEventListener("click", (e) => {
      e.preventDefault();
      openCpoDetail(cpo);
    });
    label.append(nameBtn);
    if (top.includes(cpo)) {
      const badge = document.createElement("span");
      badge.className = "cpo-top-badge";
      badge.textContent = "top";
      label.append(badge);
    }
    // Truck-oriented operator chip (issue-095): a truck glyph when a large
    // share of this CPO's >=300 kW chargers in the dataset are truck pads.
    // refreshTruckStats() ran before buildCpoFilter(), so the share is current.
    const tshare = truckStats[cpo];
  if (tshare && (tshare.oriented || tshare.truck > 0)) {
    const tb = document.createElement("button");
    tb.type = "button";
    tb.className = "cpo-truck-badge";
    tb.title = tshare.hdvTier === "only"
      ? `Heavy-duty-only operator — all ${tshare.total} chargers in this dataset are truck facilities`
      : tshare.hdvTier === "operator"
        ? `Verified HDV network — ${tshare.truck} of ${tshare.total} chargers in this dataset are marked for heavy vehicles`
        : `CPO for heavy-duty transport — ${tshare.truck} of ${tshare.total} chargers in this dataset are truck pads`;
    tb.title += " — show only this operator's HDV locations";
    tb.innerHTML = TRUCK_ICON_SVG;
    // The truck icon is a BUTTON, not a label decoration (issue-129): the
    // row's checkbox toggles the operator's WHOLE fleet into the filter, so
    // a click landing in this <label> used to select all its sites — exactly
    // what the truck icon promises NOT to do. stopPropagation keeps the
    // label's default checkbox toggle out of it; the click enters the
    // HDV-only focus for this one operator (the truck view's is_truck gate
    // in passFor shows only the HDV-marked sites, and back returns to the
    // pre-click selection). A CPO with no HDV-marked sites gets no badge —
    // a button that would fly to an empty map is worse than none.
    tb.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!truckStats[cpo] || truckStats[cpo].truck < 1) return;
      viewEngine.pendingPre = [...activeCpos];
      viewEngine.focusCpos([cpo], true, false, false, true);
      viewEngine.editRestored = true; // the label toggle must not also run
    });
    label.append(tb);
  }
    box.append(label);
    cpoRows.push({ cpo, label, inTop: top.includes(cpo) });
  }
  searchInput.addEventListener("input", () => applyCpoSearch(searchInput.value, cpoRows, topHead, restHead));

// Any CPO-filter interaction ends an active map focus (badge or detail-stat
// focus): the user's own filters then define the normal ladder view. The
// slider's "input" fires before "change"/"change"-driven applyFilters, so
// the focus drops in the same tick as the new filter takes effect.
// The box the user just toggled, and its value BEFORE this click. A real
// user click sets `checked` but leaves `defaultChecked` at the pre-click
// value, and the row/master `change` handler fires (bubbling) BEFORE our
// capture-phase handler below — so at the moment we read `defaultChecked`
// it is the pre-toggle value, and `defaultChecked !== snapshot` tells us the
// user genuinely flipped the box (rather than re-affirming its old value).
const endMapFocus = (e) => {
  const t = e.target;
  const input = (t.matches ? t : (t.closest ? t.closest('input[type="checkbox"]') : null)) || null;
  const isBox = !!(input && input.matches('input[type="checkbox"][data-cpo], .cpo-all input'));
  // Tapping ONE CPO from the no-focus view spotlights it (issue-055): with
  // every box on by default, clicking a CPO used to UN-check it and focus the
  // other operators — "I picked IONITY, why do I see Shell?" Now the tap
  // shows exactly the CPO the user pointed at, like the detail card's "N
  // chargers" stat; the chip / tapping it again returns to the pre-tap view.
  // pendingPre (stashed by the click-capture listener before the flip) holds
  // the pre-click selection; only the two "from a clean slate" row toggles
  // qualify — unchecking one CPO from all-on, or checking one from all-off.
  // Any other state keeps the plain filter behaviour (issue-045's subset
  // rule). The All/Top-20 boxes carry no data-cpo, so they fall through to
  // the normal path.
  if (!viewEngine.active && isBox && input.hasAttribute("data-cpo") && viewEngine.pendingPre != null) {
    const total = new Set(allChargers.map((c) => c.cpo)).size;
    const preAll = viewEngine.pendingPre.length === total;
    const preNone = viewEngine.pendingPre.length === 0;
    if ((preAll && !input.checked) || (preNone && input.checked)) {
      viewEngine.focusCpos([input.dataset.cpo], true, true);
      viewEngine.editRestored = true; // the row handler defers to the focus
      return;
    }
  }
  if (!viewEngine.active) return;
  const wasCpoFocus = viewEngine.activeType === "cpo";
  // A CPO focus is a SELECTION: edits made while it is active compose it
  // (issue-042) instead of discarding it. We run in the capture phase, BEFORE
  // the box's own `change` handler; by now the box already holds the user's
  // post-toggle value, so compute the resulting selection from it and hand
  // the focus over to that selection. The box handler then finalizes the row
  // checkboxes and the redraw with the same values — one pass, no fights.
  if (wasCpoFocus) {
    if (isBox) {
      const allKeys = [...new Set(allChargers.map((c) => c.cpo))];
      const topKeys = (window.CPO_TOP20 || []).filter((k) => allKeys.includes(k));
      let next;
      if (input.hasAttribute("data-cpo")) {
        next = [...activeCpos];
        if (input.checked) next.push(input.dataset.cpo); else next = next.filter((k) => k !== input.dataset.cpo);
        if (viewEngine.topFocus && !next.length) {
          // Removing the last CPO of the Top 20 focus is "leaving" it:
          // return to ALL CPOs (issue-046). The box handler runs next and
          // would re-apply the edit, so mark it handled.
          viewEngine.showAllCpos();
          viewEngine.editHandled = true;
          viewEngine.sync();
          return;
        }
      } else if (input.classList.contains("cpo-top-all") || (input.closest && input.closest(".cpo-top-all"))) {
        // The Top 20 box is a VIEW TOGGLE (issue-046): checked = show the
        // top 20 (a focus); unchecked = show ALL CPOs. It never snapshots or
        // restores a selection — leaving the Top 20 view returns to the home
        // view, whatever was selected before the check. (The class is on the
        // label; the input is detected via closest().)
        if (input.checked) {
          if (viewEngine.topFocus) {
            // Re-checking while the Top 20 view is up: no-op.
            next = [...topKeys];
            viewEngine.editHandled = true; // finalize in the box handler
          } else {
            next = [...topKeys];
            viewEngine.editHandled = true; // the box handler enters the focus
          }
        } else {
          // Leaving: back to ALL CPOs (the user's report, issue-046).
          viewEngine.showAllCpos();
          viewEngine.editHandled = true;
          viewEngine.sync();
          return;
        }
      } else if ((input.closest && input.closest(".cpo-truck-all"))) {
        // The Heavy-duty CPO (truck) box is a VIEW TOGGLE (issue-095), handled here in
        // the capture phase so it is never misread as the "All" master (the
        // input carries no class; the label does). Checked shows exactly the
        // truck-oriented operators; unchecked returns to ALL CPOs. The box's
        // own handler then finalizes the masters/redraw and defers to this.
        const truckKeys = truckHdvKeys().filter((k) => allKeys.includes(k));
        if (input.checked) {
          if (viewEngine.truckFocus) {
            // Re-checking while the truck view is up: no-op.
            viewEngine.editHandled = true;
            viewEngine.sync();
            return;
          }
          if (!truckKeys.length) {
            // Nothing is oriented — no truck view to enter.
            viewEngine.editHandled = true;
            viewEngine.sync();
            return;
          }
          const growsToMulti = !Array.isArray(viewEngine.active) && truckKeys.length > 1;
          viewEngine.focusCpos([...truckKeys], growsToMulti, false, false, true);
          viewEngine.editHandled = true;
          viewEngine.sync();
          return;
        }
        // Leaving: back to ALL CPOs.
        viewEngine.showAllCpos();
        viewEngine.editHandled = true;
        viewEngine.sync();
        return;
      } else { // the "All" master
        if (input.checked) {
          next = [...allKeys];
        } else if (viewEngine.topFocus || viewEngine.truckFocus) {
          // Deselecting everything while the Top 20 / Heavy-duty CPO (truck) view is up
          // is "leaving" it: the box handler shows ALL CPOs (issue-046/095).
          viewEngine.showAllCpos();
          viewEngine.editHandled = true;
          viewEngine.sync();
          return;
        } else {
          next = [];
        }
      }
      if (next.length === allKeys.length) {
        viewEngine.dismissCpoFocus();
      } else if (next.length === 0) {
        // Editing down to empty is the user pressing "back": restore the
        // pre-focus state (all CPOs when it was empty — issue-046) instead of
        // dropping to a blank map with no way back (issue-045's rule). The
        // box's own handler fires after us (bubble phase) and would otherwise
        // re-apply this toggle on top of the restore — the flag makes it
        // defer to our decision.
        // A pre-state with NO operators selected would restore into an empty
        // map (issue-058): "back" then goes to the home view — all CPOs —
        // instead.
        const snap = viewEngine.listSnapshot;
        const preEmpty = snap && Object.values(snap.rows).every((v) => !v);
        if (preEmpty) {
          viewEngine.showAllCpos();
          viewEngine.editRestored = true;
          viewEngine.sync();
          return;
        }
        viewEngine.restoreList();
        viewEngine.active = null;
        viewEngine.activeType = null;
        viewEngine.fallbackEntryBand = null;
        viewEngine.editRestored = true;
        viewEngine.sync();
      } else {
        // Fly to the union only when a single-CPO focus grows into a multi;
        // shrinking or re-mirroring an already-multi focus stays in place.
        // The minority gate (fromList) never applies here: a focus is active,
        // so the user's edits keep it (it is dropped only at empty/full).
        const growsToMulti = !Array.isArray(viewEngine.active) && next.length > 1;
        viewEngine.focusCpos(next, growsToMulti, false, viewEngine.topFocus, viewEngine.truckFocus);
      }
    } else {
      // Slider/search input while a CPO focus is active: keep the focus and
      // its chip (issue-043) — the slider changes the power band, not the
      // selection (and can be moved back); the user is still working within
      // the selection. (A slider move during a COUNTRY focus still ends it,
      // as issue-039 requires — and "All"/"Top 20"/row edits are handled
      // above, where they compose the selection.)
      if (e.type === "input") return;
      // Other non-box filter input: drop the focus, keep the selection.
      viewEngine.dismissCpoFocus();
    }
    return;
  }
  // Country focus: CPO box edits end it (the user's own filters define
  // the normal ladder view from now on) — EXCEPT the slider: moving the
  // band is a refinement WITHIN the country (issue-063), the same way it
  // refines a CPO focus (issue-043). Only "back", a badge re-click or
  // another country ends the scope.
  if (viewEngine.activeType === "country" && e.type === "input") return;
  // #204: a box edit while the truck view is composed into a country focus
  // LEAVES the truck view — a plain drop below would null the focus but keep
  // truckFocus armed and let the re-derived box re-check itself (contradiction).
  // Re-checking the truck box re-enters the truck view; anything else goes home
  // (issue-046's leave-to-home rule).
  if (viewEngine.activeType === "country" && viewEngine.truckFocus) {
    const isTruck = input && (input.classList.contains("cpo-truck-all")
      || (input.closest && input.closest(".cpo-truck-all")));
    if (isTruck && input.checked) {
      viewEngine.active = null;
      viewEngine.activeType = null;
      viewEngine.fallbackEntryBand = null;
      viewEngine.focusCpos(truckHdvKeys(), true, false, false, true);
      viewEngine.editHandled = true;
      viewEngine.sync();
      return;
    }
    viewEngine.showAllCpos();
    viewEngine.editHandled = true;
    viewEngine.sync();
    return;
  }
  viewEngine.active = null;
  viewEngine.activeType = null;
  viewEngine.fallbackEntryBand = null;
  viewEngine.sync();
};
if (!endMapFocus._bound) {
  endMapFocus._bound = true; // buildCpoFilter re-runs on a data refresh
  el("cpo-filter").addEventListener("change", endMapFocus, true);
  el("kw-slider").addEventListener("input", endMapFocus);
}
}

// Hide the CPO rows that don't match the query (checked against both the
// data key and the official display name); a section header disappears when
// all of its rows are hidden. An empty query shows everything again.
function applyCpoSearch(query, rows, topHead, restHead) {
  clearStrongestFocus();
  applyFilters();
  const q = String(query || "").trim().toLowerCase();
  let topHits = 0;
  let restHits = 0;
  for (const { cpo, label, inTop } of rows) {
    const hit = !q || cpo.toLowerCase().includes(q) || cpoDisplay(cpo).toLowerCase().includes(q);
    label.style.display = hit ? "" : "none";
    if (hit) { if (inTop) topHits++; else restHits++; }
  }
  if (topHead) topHead.style.display = topHits ? "" : "none";
  if (restHead) restHead.style.display = restHits ? "" : "none";
}

function applyFilters() {
  const inStrongest = !!strongestFocus;
  // In "strongest" mode the threshold is the CPO's own max power (and only
  // that CPO counts), ignoring the slider. Otherwise the slider's band rules.
  const minKw = inStrongest
    ? strongestFocus.kw
    : KW_STEPS[Number(el("kw-slider").value)];
  el("kw-value").textContent = fmtPowerNumber(minKw);
  // Keep the slider's accessible value in kW (its raw value is a 0-9 index).
  // In strongest mode the thumb itself was moved to the strongest's band
  // (issue-050), so value, thumb, aria and bars all read the same number.
  el("kw-slider").setAttribute("aria-valuetext", fmtPower(minKw));

  if (inStrongest) {
    // "Strongest for this CPO": the legacy per-marker view, unchanged.
    let visibleCount = 0;
    for (const c of allChargers) {
      const marker = markers.get(c.id);
      const visible = c.cpo === strongestFocus.cpo && c.max_kw >= minKw;
      if (visible) {
        if (!map.hasLayer(marker)) marker.addTo(map);
        visibleCount++;
      } else if (map.hasLayer(marker)) {
        map.removeLayer(marker);
      }
    }
    const detail = ` <span class="of">· ${cpoDisplay(strongestFocus.cpo)} @ ${fmtPower(strongestFocus.kw)}</span>`;
    el("meta").innerHTML = EV_ICON_SVG + '<span class="count">' + visibleCount + '</span><span class="of"> of ' + allChargers.length + " stations</span>" + detail;
    return;
  }
  // Normal mode: the zoom-ladder engine owns the map (badges / clusters /
  // discs) and the meta line; it re-reads activeCpos + the slider itself.
  viewEngine.sync();
}

// "Strongest" focus: after clicking the strongest-power card in a CPO detail
// panel, the map shows ONLY that CPO's chargers at its max power and rings
// them. cleared on any manual filter interaction (slider, CPO boxes, search).
let strongestFocus = null;

// The operator's website (from the CPO_LOGOS manifest), https-qualified.
// `country` selects a per-country site when the manifest carries a `domains`
// map (Eviny: eviny.de / hurtiglading.eviny.no, issue-075); the plain `domain`
// is the fallback. A detail dialog opened from a specific charger passes that
// charger's country, so one CPO can link to a different site per country.
function cpoSite(cpo, country) {
  const key = String(cpo ?? "").toLowerCase();
  const entry = (window.CPO_LOGOS || {})[key] || (window.CPO_LOGOS || {})[key.split(/\s+/)[0]] || {};
  const d = (country && entry.domains && entry.domains[country]) || entry.domain || "";
  return d ? "https://" + d : "";
}

// In-app CPO detail view: clicking a CPO name (filter list or map popup)
// shows the operator's brand info and its footprint in the dataset.
let detailOpen = false;
// Element that was focused before the CPO detail dialog opened, so focus can
// be returned to it on close (aria-modal focus-management requirement).
let lastFocusedBeforeDetail = null;
// A two-letter ISO-2 code as a flag emoji ("FI" -> 🇫🇮); anything else passes
// through escaped.
function flagOf(cc) {
  if (typeof cc !== "string" || !/^[A-Z]{2}$/.test(cc)) return escapeHtml(cc);
  return cc.split("").map((c) => String.fromCodePoint(127397 + c.charCodeAt(0))).join("");
}

function openCpoDetail(cpo, country) {
  const key = String(cpo ?? "").toLowerCase();
  const entry = (window.CPO_LOGOS || {})[key] || (window.CPO_LOGOS || {})[key.split(/\s+/)[0]] || {};
  const display = cpoDisplay(cpo);
  const isTop = (window.CPO_TOP20 || []).includes(key);
  // Footprint: everything this operator contributes to the current dataset.
  const mine = allChargers.filter((c) => c.cpo === cpo);
  const countBy = {};
  for (const c of mine) countBy[c.country] = (countBy[c.country] || 0) + 1;
  const countries = Object.keys(countBy).sort();
  const maxKw = mine.reduce((m, c) => Math.max(m, c.max_kw || 0), 0);
  // ONE website link, never a list (issue-094). Opened from a charger's
  // map popup we know that charger's country, so a CPO that runs different
  // sites per country (Eviny: eviny.de / hurtiglading.eviny.no / eviny.dk)
  // links the one the user is looking at; opened from the filter list there
  // is no single country, so the manifest's main `domain` is shown.
  // cpoSite resolves per-country `domains` first, then falls back to `domain`.
  const site = cpoSite(cpo, country);
  const sitesHtml = site
    ? `<a class="cpd-site" href="${site}" target="_blank" rel="noopener">${escapeHtml(site.replace(/^https:\/\//, ""))} &nearr;</a>`
    : "";
  const body = el("cpo-detail-body");
  // The top-20 row only appears for the top-20 operators (showing "no" is noise);
  // countries appear once — as flags in the stats grid, codes in the tooltip.
  const stats = [
    [mine.length + " charger" + (mine.length === 1 ? "" : "s"), "in this dataset"],
    [countries.length ? countries.map(flagOf).join(" ") : "—", "countries"],
    [maxKw ? fmtPower(maxKw) : "—", "strongest"],
  ];
  if (isTop) stats.push(["yes", "top 20 by EVSE count"]);
  // HDV profile (issue-095 G): the committed tier table states the operator
  // identity — "only" = 100 % truck network (every site is a truck facility,
  // whatever its name), "operator" = verified HDV network (a truck division
  // alongside car charging). The block below the stats grid makes that
  // visible with a share bar, the truck MW a driver plans with, the 1 MW
  // (MCS) gun count, and — for mixed networks — the per-signal breakdown,
  // which doubles as the audit surface for the 98 % precision rule. CPOs
  // outside the table keep the old count row ("18 truck pads / of 120").
  const tshare = truckStats[cpo];
  const tier = hdvTier(cpo);
  let hdvBlock = "";
  // The HDV block is shown for ANY operator with HDV-marked sites (matching
  // the truck icon's contract in the list — issue-129): tiered operators get
  // the identity badge (HDV-only / verified HDV network), non-tiered ones get
  // the same share bar + breakdown without a badge, so the card never hides
  // the HDV story behind the tier table. Zero-HDV operators keep the plain
  // stats grid (no "0 truck pads" row either — absence is the answer).
  if (tshare && tshare.truck > 0) {
    const share = tshare.total ? Math.round((100 * tshare.truck) / tshare.total) : 0;
    const badge = tier ? (tier.hdv === "only" ? "HDV-only" : "verified HDV network") : "";
    const mw = (tshare.total ? mine.filter((c) => c.is_truck).reduce((s, c) => s + (c.max_kw || 0), 0) / 1000 : 0).toFixed(1);
    const mcs = mine.filter((c) => c.is_truck && (c.connectors || []).some((cn) => cn === "mcs" || cn === "type3")).length;
    // Per-signal breakdown (the "why" behind each marked site).
    const by = {};
    for (const c of mine) if (c.is_truck) { const s = c.hdv_source || "name"; by[s] = (by[s] || 0) + 1; }
    const labels = { name: "site name", mcs: "1 MW cabling", anomaly: "1 MW power", hdv_only: "HDV-only operator", "no-nobil": "operator data", "se-nobil": "operator data" };
    const breakdown = Object.entries(by).map(([s, n]) => `${labels[s] || s} ×${n}`).join(" · ");
    const note = tier && tier.hdv === "only"
      ? "Operator serves heavy vehicles only — every site is a truck facility."
      : tier
        ? `${tier.display || cpoDisplay(cpo)} runs truck facilities among its car chargers (checked ${tier.verified}).`
        : `Marked by the map's HDV signals (site name / 1 MW cabling / 1 MW power) — tap the truck icon in the list to see exactly these sites.`;
    hdvBlock = `
      <div class="cpd-hdv" data-share="${share}"${tier && tier.url ? ` data-basis="${escapeHtml(tier.basis || "")}"` : ""}>
        <div class="cpd-hdv-top"><span class="cpd-hdv-title">${TRUCK_ICON_SVG} ${tshare.truck} of ${tshare.total} sites for trucks${badge ? ` <span class="cpd-hdv-badge">${badge}</span>` : ""}</span></div>
        <div class="cpd-hdv-bar" role="img" aria-label="${share} % of this operator's sites are for trucks"><i class="cpd-hdv-barfill"></i></div>
        <div class="cpd-hdv-nums"><span><b>${mw} MW</b> truck power</span><span><b>${mcs}</b> × 1 MW (MCS) guns</span></div>
        ${breakdown ? `<div class="cpd-hdv-break">marked because: ${breakdown}</div>` : ""}
        <div class="cpd-hdv-note">${note}</div>
      </div>`;
  }
  const flagsTitle = countries.join(", ");
  body.innerHTML = `
    <div class="cpd-head">
      ${logoHtml(cpo, 44)}
      <div class="cpd-title">
        <span class="cpd-name">${escapeHtml(display)}</span>
        <span class="cpd-sub">Charge Point Operator</span>
      </div>
      <button class="cpd-close" type="button" aria-label="Close">&times;</button>
    </div>
    ${sitesHtml}
    <div class="cpd-stats">
      ${stats.map(([v, l]) => {
  // The "strongest" card is a second action: jump to this operator's most
  // powerful charger(s) and ring them. The third card (top-20) is plain info.
  const cls = l === "countries" ? " cpd-stat-flags"
    : l === "in this dataset" ? " cpd-stat-click cpd-stat-count"
    : l === "strongest" ? " cpd-stat-click cpd-stat-strongest"
    : l.startsWith("of ") && isTop ? " cpd-stat-wide" : "";
  const attr = cls.includes("cpd-stat-click")
    ? ` data-cpo="${escapeHtml(cpo)}" data-action="${l === "strongest" ? "strongest" : "isolate"}"`
    : "";
  return `<div class="cpd-stat${cls}"${attr}><span class="v" title="${escapeHtml(flagsTitle)}">${v}</span>${l ? `<span class="l">${escapeHtml(l)}</span>` : ""}</div>`;
      }).join("")}
    </div>
    ${hdvBlock}
  `;
  if (hdvBlock) {
    // Share-bar width via CSSOM (el.style.width), not an HTML style attribute:
    // the CSP (style-src without unsafe-inline, issue-037) blocks style
    // attributes in innerHTML but not DOM style writes.
    const barEl = body.querySelector(".cpd-hdv");
    if (barEl) {
      const f = barEl.querySelector(".cpd-hdv-barfill");
      if (f) f.style.width = barEl.dataset.share + "%";
    }
  }
  body.querySelector(".cpd-close").addEventListener("click", closeCpoDetail);
  // Remember the trigger so we can return focus on close (aria-modal contract).
  lastFocusedBeforeDetail = document.activeElement;
  el("cpo-detail").hidden = false;
  detailOpen = true;
  // Move focus into the dialog so keyboard/screen-reader users land on it.
  const closeBtn = body.querySelector(".cpd-close");
  if (closeBtn) closeBtn.focus();
}
function closeCpoDetail() {
  el("cpo-detail").hidden = true;
  detailOpen = false;
  // Return focus to whatever opened the dialog, if it is still in the DOM.
  if (lastFocusedBeforeDetail && document.contains(lastFocusedBeforeDetail)) {
    lastFocusedBeforeDetail.focus();
  }
  lastFocusedBeforeDetail = null;
}

function clearStrongestFocus() {
  // Only runs when a strongest mode is actually active (early return), so
  // typing in the search field or other no-op calls can't reset the filter
  // list and clobber a CPO focus. It is deliberately NOT called by the
  // "strongest" stat path (which tears down any CPO focus itself and mirrors
  // its own one-CPO list — that reset would clobber the mirror).
  if (!strongestFocus) return;
  const captured = strongestFocus.cpoFocus;
  const preView = strongestFocus.view;
  const preSlider = strongestFocus.preSlider;
  const viaSlider = strongestFocus.viaSlider;
  strongestFocus = null;
  document.querySelectorAll(".map-cpo-wrap.strongest-ring").forEach((w) =>
    w.classList.remove("strongest-ring"));
  // Put the thumb back where it was before the strongest view — unless the
  // user left BY MOVING THE SLIDER (their new position wins, issue-050).
  if (!viaSlider && preSlider != null) {
    el("kw-slider").value = preSlider;
    updateActiveBars();
  }
  if (captured) {
    // Strongest was entered from a CPO focus (issue-043): restore it now —
    // selection, mirrored list, snapshot and the chip (its label comes from
    // setMeta during the re-sync). Fly back to the pre-strongest view (the
    // strongest jump had zoomed in hard). The slider stays where the user
    // put it — the ladder redraws at the restored view (no re-fly otherwise).
    viewEngine.active = captured.cpos.length === 1 ? captured.cpos[0] : [...captured.cpos];
    viewEngine.activeType = "cpo";
    // fallbackEntryBand is intentionally NOT touched: the focus it restores
    // was armed at its original entry band, and strongest-exit is a restore,
    // not a fresh creation (issue-057).
    viewEngine.listSnapshot = captured.list;
    viewEngine.mirrorList(captured.cpos);
    if (captured.view) {
      viewEngine.destZoom = captured.view.zoom; // steer the ladder decision during the fly
      viewEngine.beginFlight();
      map.flyTo(captured.view.center, captured.view.zoom, { duration: 0.6 });
    }
    viewEngine.sync();
    resyncPowerReadouts();
    return;
  }
  // No focus was captured (strongest entered from a plain selection): reset
  // the filter to "all" on the way out (pre-existing behavior).
  activeCpos.clear();
  const allCpos = [...new Set(allChargers.map((c) => c.cpo))];
  allCpos.forEach((cpo) => activeCpos.add(cpo));
  const box = el("cpo-filter");
  if (box) {
    box.querySelectorAll("label[data-cpo] input").forEach((cb) => {
      cb.checked = true;
    });
    const allMaster = box.querySelector(".cpo-all:not(.cpo-top-all):not(.cpo-truck-all) input");
    if (allMaster) allMaster.checked = true;
    const topMaster = box.querySelector(".cpo-all.cpo-top-all input");
    if (topMaster) topMaster.checked = true;
    const truckMaster = box.querySelector(".cpo-all.cpo-truck-all input");
    if (truckMaster) truckMaster.checked = true;
  }
  // No focus was captured: "back" returns to the full view. Fly back to the
  // pre-strongest view and re-render so the chip re-hides via setChip
  // (issue-045) rather than lingering over the all-operators view.
  if (preView) {
    viewEngine.destZoom = preView.zoom;
    viewEngine.beginFlight();
    map.flyTo(preView.center, preView.zoom, { duration: 0.6 });
  }
  viewEngine.sync();
  resyncPowerReadouts();
}
// The power card's readouts (#kw-value, aria-valuetext, bars) are derived
// from the slider ONLY in applyFilters' normal branch; strongest mode points
// them at the operator's max power. Leaving strongest any other way (back
// chip, box/master, search, a chained strongest) re-renders the map via
// sync() and would strand the readouts on the strongest kW — re-derive them
// from the slider so the card matches the band actually in use (issue-047).
function resyncPowerReadouts() {
  const slider = el("kw-slider");
  const minKw = KW_STEPS[Number(slider.value)];
  el("kw-value").textContent = fmtPowerNumber(minKw);
  slider.setAttribute("aria-valuetext", fmtPower(minKw));
  updateActiveBars();
}
// Clicking the "strongest" card shows this CPO's most powerful charger(s)
// only, zooms to them, rings them in gold and opens the popup of the first
// ONLY if there's exactly one strongest charger.
function showStrongest(cpo) {
  const mine = allChargers.filter((c) => c.cpo === cpo && c.max_kw > 0);
  if (!mine.length) return;
  // "Strongest" mode owns the map directly: an active badge/CPO focus must
  // step back — its chip hidden while the strongest view is up. A CPO focus
  // is NOT discarded but captured (selection + list + snapshot) so that
  // leaving strongest mode (slider move, box/master, search, another
  // "strongest") restores it — otherwise the chip and the restore point
  // vanish while the list stays narrowed (issue-043). A chained "strongest"
  // (B clicked while A's strongest is up) keeps the first capture.
  let capturedFocus = strongestFocus ? strongestFocus.cpoFocus : null;
  if (viewEngine.activeType === "cpo") {
    // Also capture the current map view: the strongest jump zooms in hard,
    // so leaving strongest flies back here (a true undo of the jump).
    capturedFocus = { cpos: Array.isArray(viewEngine.active) ? viewEngine.active : [viewEngine.active], list: viewEngine.listSnapshot, view: { center: map.getCenter(), zoom: map.getZoom() } };
    viewEngine.active = null;
    viewEngine.activeType = null;
    // The list keeps showing the focus's mirror — what will be restored.
  } else if (viewEngine.active) {
    viewEngine.active = null;
    viewEngine.activeType = null;
  }
  // Remember the pre-strongest view so "back" (chip click or any exit) can
  // fly the user back to it (issue-045: strongest always shows the chip).
  const preView = { center: map.getCenter(), zoom: map.getZoom() };
  const maxKw = mine.reduce((m, c) => Math.max(m, c.max_kw), 0);
  const top = mine.filter((c) => c.max_kw === maxKw && c.lat && c.lon);
  // Remember the slider's position so leaving strongest can put the thumb
  // back (issue-050): while the strongest view is up the thumb shows the
  // CPO's max-kW band, and the readout/aria/bars must follow it.
  const slider = el("kw-slider");
  const preSlider = Number(slider.value);
  strongestFocus = { cpo, kw: maxKw, cpoFocus: capturedFocus, view: preView, preSlider,
    viaSlider: false };
  slider.value = bandIndexForKw(maxKw);
  updateActiveBars();
  // The chip stays visible for the whole strongest view — it names the
  // operator and is the way back out (043/044/045): with a captured focus it
  // returns to that focus, without one it returns to the full view.
  viewEngine.setChip();
  // Mirror the isolation UI state so the filter list matches the map: only
  // this CPO on, masters off. The slider is left untouched (the meta line
  // carries the real threshold).
  const box = el("cpo-filter");
  activeCpos.clear();
  activeCpos.add(cpo);
  box.querySelectorAll("label[data-cpo] input").forEach((cb) => {
    cb.checked = cb.dataset.cpo === cpo;
  });
  const allMaster = box.querySelector(".cpo-all:not(.cpo-top-all):not(.cpo-truck-all) input");
  if (allMaster) allMaster.checked = false;
  const topMaster = box.querySelector(".cpo-top-all input");
  if (topMaster) topMaster.checked = false;
  const truckMaster = box.querySelector(".cpo-truck-all input");
  if (truckMaster) truckMaster.checked = false;
  applyFilters();
  if (top.length === 1) {
    map.setView([top[0].lat, top[0].lon], 13);
  } else {
    map.fitBounds(L.latLngBounds(top.map((c) => [c.lat, c.lon])), { padding: [40, 40], maxZoom: 10 });
  }
  // Gold ring on the strongest marker(s) + a badge in the first popup
  // (only if there's exactly one strongest charger).
  for (const c of top) {
    const m = markers.get(c.id);
    const el0 = m && m.getElement();
    if (el0) el0.classList.add("strongest-ring");
  }
  // Only open popup if there's exactly one strongest charger.
  if (top.length === 1) {
    const first = top[0];
    const m = markers.get(first.id);
    if (m) {
      m.openPopup();
      let popupEl = null;
      try { popupEl = m.getPopup && m.getPopup() && m.getPopup().getElement(); } catch { /* stub */ }
      if (!popupEl) popupEl = document.querySelector(".leaflet-popup");
      if (popupEl) {
        // The white box is the inner .popup div; the outer .leaflet-popup is a
        // transparent shell — the badge must go inside, not above, the box.
        const inner = popupEl.querySelector(".popup") || popupEl;
        const badge = document.createElement("div");
        badge.className = "popup-strongest";
        badge.textContent = "\u2605 strongest for " + cpoDisplay(cpo);
        inner.insertBefore(badge, inner.firstChild);
      }
    }
  }
  closeCpoDetail();
}

// Delegated click for the CPO name inside map popups (Leaflet renders them
// outside the app's static tree). The filter list uses direct buttons.
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-cpo].cpo-name");
  if (t) openCpoDetail(t.dataset.cpo, t.dataset.country);
  // Stat cards in the CPO detail panel: "N chargers" focuses the CPO (the
  // slider keeps its current band), "strongest" jumps to the CPO's most
  // powerful charger(s) and points the slider at that kW.
  const s = e.target.closest(".cpd-stat-click[data-cpo]");
  if (s) {
    // The "strongest" path tears down any active focus itself (restoring the
    // mirrored list and hiding the chip) and mirrors its own one-CPO state,
    // so it does NOT call clearStrongestFocus() here — that would reset the
    // filter to everything and clobber the mirror.
    if (s.dataset.action === "strongest") showStrongest(s.dataset.cpo);
    else { clearStrongestFocus(); isolateCpo(s.dataset.cpo); }
  }
});
// Clicking the "N charger(s) in this dataset" stat isolates that CPO: every
// other operator is switched off so the map shows ONLY this operator's chargers
// (and zooms to them). The slider's band is left as the user set it (the
// focus only changes which operators are shown, never the power band);
// "strongest" is the one path that moves the slider, to the CPO's max kW.
// The "N chargers in this dataset" stat now FOCUSES this CPO on the map
// (only its discs, a back chip to the overview) instead of mutating the CPO
// filter list — same behavior as clicking a country badge, so "back" is a
// true restore of whatever the user had (issue-039). The detail card closes
// first so its backdrop doesn't dim the focused map.
// The "N charger(s) in this dataset" stat now FOCUSES this CPO on the map
// (only its discs, a back chip to the overview) instead of mutating the CPO
// filter list — same behavior as clicking a country badge (issue-039),
// mirroring the CPO list (issue-041). The pre-click selection was stashed in
// pendingPre by the click-capture listener at the moment of the CLICK that
// caused this (a row/master box). A click-capture value is only trusted when
// it does NOT contain the focused CPO — the pre-click state of a click that
// flipped this CPO never contains it, while a stale value from an earlier
// interaction (e.g. a row edit while a focus was active) may — using a stale
// value would overwrite the original snapshot on a focus switch. With no
// usable pendingPre (pure stat click, e.g. detail opened via a name button),
// the pre-state is the live boxes minus this CPO: at rest its box is checked,
// so "live minus it" is exactly the state the focus is replacing.
function isolateCpo(cpo) {
  if (detailOpen) closeCpoDetail();
  viewEngine.focusCpo(cpo);
}
// Close the detail view: backdrop click or Escape.
el("cpo-detail-backdrop").addEventListener("click", closeCpoDetail);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && detailOpen) closeCpoDetail();
});

// ---- S2 connector rows (issue 144/#221) — approved "dots only" layout ----
// Pictograms (14 px silhouettes; currentColor so light/dark inherit).
// CCS2, Type 2, Type 1, Unknown: redrawn in-house (original work).
// CHAdeMO: SVG Repo #503305 (MIT). MCS: Wikimedia Commons (CC0).
const PLUG_ICONS = {
  "ccs2": `<svg viewBox="0 0 15 20" fill="currentColor"><path d="M5.02643 3.15789C5.02643 3.00175 5.07353 2.84912 5.16178 2.71929C5.25002 2.58946 5.37545 2.48827 5.5222 2.42852C5.66895 2.36876 5.83043 2.35313 5.98622 2.38359C6.142 2.41405 6.2851 2.48924 6.39742 2.59965C6.50974 2.71006 6.58622 2.85073 6.61721 3.00388C6.6482 3.15702 6.6323 3.31576 6.57151 3.46001C6.51073 3.60427 6.40779 3.72757 6.27572 3.81432C6.14365 3.90107 5.98838 3.94737 5.82954 3.94737C5.6174 3.94464 5.41474 3.86059 5.26472 3.71312C5.11471 3.56565 5.0292 3.36643 5.02643 3.15789ZM9.12763 3.94737C9.28647 3.94737 9.44174 3.90107 9.57381 3.81432C9.70588 3.72757 9.80882 3.60427 9.86961 3.46001C9.93039 3.31576 9.94629 3.15702 9.91531 3.00388C9.88432 2.85017 9.80783 2.71006 9.69551 2.59965C9.58319 2.48924 9.4401 2.41405 9.28431 2.38359C9.12852 2.35313 8.96704 2.36876 8.82029 2.42852C8.67355 2.48827 8.54812 2.58946 8.45987 2.71929C8.37162 2.84912 8.32452 3.00175 8.32452 3.15789C8.3273 3.36643 8.4128 3.56565 8.56281 3.71312C8.71283 3.86059 8.9155 3.94464 9.12763 3.94737ZM7.5 7.06316C7.71179 7.06316 7.91882 7.00142 8.09491 6.88576C8.271 6.77009 8.40825 6.60569 8.4893 6.41335C8.57035 6.22101 8.59155 6.00936 8.55023 5.80517C8.50892 5.60098 8.40693 5.41342 8.25718 5.2662C8.10742 5.11899 7.91662 5.01874 7.7089 4.97812C7.50119 4.9375 7.28588 4.95835 7.09022 5.03802C6.89455 5.11769 6.72732 5.25261 6.60965 5.42571C6.49199 5.59882 6.42919 5.80234 6.42919 6.01053C6.42919 6.2897 6.54201 6.55744 6.74282 6.75485C6.94364 6.95226 7.216 7.06316 7.5 7.06316ZM4.12695 7.06316C4.33874 7.06316 4.54577 7.00142 4.72186 6.88576C4.89795 6.77009 5.0352 6.60569 5.11625 6.41335C5.1973 6.22101 5.2185 6.00936 5.17718 5.80517C5.13587 5.60098 5.03388 5.41342 4.88413 5.2662C4.73437 5.11899 4.54357 5.01874 4.33585 4.97812C4.12814 4.9375 3.91283 4.95835 3.71717 5.03802C3.5215 5.11769 3.35427 5.25261 3.2366 5.42571C3.11894 5.59882 3.05614 5.80234 3.05614 6.01053C3.05614 6.2897 3.16896 6.55744 3.36977 6.75485C3.57059 6.95226 3.84295 7.06316 4.12695 7.06316ZM10.8731 7.06316C11.0848 7.06316 11.2919 7.00142 11.468 6.88576C11.6441 6.77009 11.7813 6.60569 11.8623 6.41335C11.9434 6.22101 11.9646 6.00936 11.9233 5.80517C11.882 5.60098 11.78 5.41342 11.6302 5.2662C11.4805 5.11899 11.2897 5.01874 11.082 4.97812C10.8742 4.9375 10.6589 4.95835 10.4633 5.03802C10.2676 5.11769 10.1004 5.25261 9.9827 5.42571C9.86504 5.59882 9.80224 5.80234 9.80224 6.01053C9.80224 6.14876 9.82994 6.28564 9.88375 6.41335C9.93756 6.54106 10.0164 6.6571 10.1159 6.75485C10.2153 6.85259 10.3334 6.93013 10.4633 6.98303C10.5932 7.03593 10.7324 7.06316 10.8731 7.06316ZM5.80812 7.87368C5.59633 7.87368 5.3893 7.93542 5.21321 8.05108C5.03712 8.16675 4.89987 8.33115 4.81882 8.52349C4.73777 8.71583 4.71657 8.92748 4.75789 9.13167C4.7992 9.33586 4.90119 9.52343 5.05094 9.67064C5.2007 9.81785 5.3915 9.91811 5.59922 9.95872C5.80693 9.99934 6.02224 9.97849 6.2179 9.89882C6.41357 9.81915 6.5808 9.68423 6.69847 9.51113C6.81613 9.33802 6.87893 9.13451 6.87893 8.92631C6.87893 8.64714 6.76611 8.3794 6.5653 8.18199C6.36448 7.98459 6.09212 7.87368 5.80812 7.87368ZM9.19188 7.87368C8.98009 7.87368 8.77306 7.93542 8.59697 8.05108C8.42087 8.16675 8.28363 8.33115 8.20258 8.52349C8.12153 8.71583 8.10033 8.92748 8.14164 9.13167C8.18296 9.33586 8.28495 9.52343 8.4347 9.67064C8.58446 9.81785 8.77526 9.91811 8.98298 9.95872C9.19069 9.99934 9.406 9.97849 9.60166 9.89882C9.79733 9.81915 9.96456 9.68423 10.0822 9.51113C10.1999 9.33802 10.2627 9.13451 10.2627 8.92631C10.2627 8.64714 10.1499 8.3794 9.94906 8.18199C9.74824 7.98459 9.47587 7.87368 9.19188 7.87368ZM6.42919 15.7895C6.42919 16.1018 6.33499 16.407 6.15849 16.6667C5.982 16.9263 5.73114 17.1287 5.43765 17.2482C5.14415 17.3677 4.82119 17.399 4.50962 17.3381C4.19804 17.2772 3.91184 17.1268 3.68721 16.906C3.46258 16.6851 3.3096 16.4038 3.24762 16.0975C3.18565 15.7912 3.21746 15.4738 3.33903 15.1852C3.4606 14.8967 3.66647 14.6501 3.93061 14.4766C4.19475 14.3031 4.5053 14.2105 4.82298 14.2105C5.24897 14.2105 5.65752 14.3769 5.95874 14.673C6.25996 14.9691 6.42919 15.3707 6.42919 15.7895ZM5.35838 15.7895C5.35838 15.6854 5.32698 15.5836 5.26815 15.4971C5.20932 15.4105 5.1257 15.3431 5.02787 15.3032C4.93003 15.2634 4.82238 15.253 4.71852 15.2733C4.61466 15.2936 4.51926 15.3437 4.44439 15.4173C4.36951 15.4909 4.31852 15.5847 4.29786 15.6868C4.2772 15.7889 4.2878 15.8947 4.32833 15.9909C4.36885 16.0871 4.43747 16.1693 4.52552 16.2271C4.61357 16.2849 4.71708 16.3158 4.82298 16.3158C4.96497 16.3158 5.10116 16.2603 5.20156 16.1616C5.30197 16.0629 5.35838 15.9291 5.35838 15.7895ZM11.7832 15.7895C11.7832 16.1018 11.689 16.407 11.5125 16.6667C11.3361 16.9263 11.0852 17.1287 10.7917 17.2482C10.4982 17.3677 10.1752 17.399 9.86367 17.3381C9.55209 17.2772 9.26589 17.1268 9.04126 16.906C8.81663 16.6851 8.66365 16.4038 8.60167 16.0975C8.5397 15.7912 8.5715 15.4738 8.69308 15.1852C8.81465 14.8967 9.02052 14.6501 9.28466 14.4766C9.5488 14.3031 9.8595 14.2105 10.177 14.2105C10.603 14.2105 11.0116 14.3769 11.3128 14.673C11.614 14.9691 11.7832 15.3707 11.7832 15.7895ZM10.7124 15.7895C10.7124 15.6854 10.681 15.5836 10.6222 15.4971C10.5634 15.4105 10.4797 15.3431 10.3819 15.3032C10.2841 15.2634 10.1764 15.253 10.0726 15.2733C9.96871 15.2936 9.87331 15.3437 9.79844 15.4173C9.72356 15.4909 9.67257 15.5847 9.65191 15.6868C9.63125 15.7889 9.64185 15.8947 9.68237 15.9909C9.7229 16.0871 9.7915 16.1693 9.87957 16.2271C9.96762 16.2849 10.0711 16.3158 10.177 16.3158C10.319 16.3158 10.4556 16.2603 10.5556 16.1616C10.656 16.0629 10.7124 15.9291 10.7124 15.7895ZM14.9957 15.7895C14.9957 16.9062 14.5444 17.9771 13.7411 18.7668C12.9379 19.5564 11.8484 20 10.7124 20H4.28757C3.25653 20 2.26009 19.6344 1.48118 18.9703C0.702281 18.3063 0.193192 17.3883 0.0473807 16.3849C-0.0984304 15.3816 0.128823 14.3602 0.68742 13.5083C1.24602 12.6564 2.09847 12.0312 3.08826 11.7474C1.50199 10.6138 0.430813 8.91428 0.104512 7.01332C-0.221788 5.11237 0.222777 3.16141 1.34284 1.57895C1.77009 0.983713 2.28218 0.451957 2.86339 0H12.1366C12.7178 0.451957 13.2299 0.983713 13.6572 1.57895C14.7772 3.16141 15.2218 5.11237 14.8955 7.01332C14.5692 8.91428 13.498 10.6138 11.9117 11.7474C12.8014 12.0025 13.583 12.5343 14.139 13.2632C14.6951 13.992 14.9957 14.8784 14.9957 15.7895ZM7.5 11.5789C9.06198 11.5789 10.56 10.969 11.6645 9.88325C12.769 8.79751 13.3895 7.32494 13.3895 5.78947C13.3916 4.60495 13.0172 3.44937 12.3186 2.48421C12.0903 2.15388 11.8245 1.85017 11.5262 1.57895H3.46305C3.16452 1.85288 2.89541 2.15622 2.65994 2.48421C2.04553 3.35278 1.68497 4.37024 1.61742 5.42608C1.54987 6.48192 1.77791 7.53577 2.27678 8.47317C2.77564 9.41057 3.52626 10.1957 4.4471 10.7432C5.36795 11.2908 6.42381 11.5798 7.5 11.5789ZM13.3895 15.7895C13.3895 15.0915 13.1074 14.4222 12.6054 13.9287C12.1033 13.4351 11.4224 13.1579 10.7124 13.1579H4.28757C3.57758 13.1579 2.89667 13.4351 2.39463 13.9287C1.89259 14.4222 1.61055 15.0915 1.61055 15.7895C1.61055 16.4874 1.89259 17.1568 2.39463 17.6503C2.89667 18.1438 3.57758 18.4211 4.28757 18.4211H10.7124C11.064 18.4211 11.4121 18.353 11.7369 18.2207C12.0617 18.0885 12.3568 17.8946 12.6054 17.6503C12.854 17.4059 13.0511 17.1158 13.1857 16.7965C13.3202 16.4773 13.3895 16.1351 13.3895 15.7895Z"/></svg>`,
  "chademo": `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12,2A10,10,0,1,0,22,12,10,10,0,0,0,12,2Zm0,18a8,8,0,1,1,8-8A8,8,0,0,1,12,20Zm3.5-10a2,2,0,1,0,2,2A2,2,0,0,0,15.5,10Zm0,3a1,1,0,1,1,1-1A1,1,0,0,1,15.5,13Zm-7-3a2,2,0,1,0,2,2A2,2,0,0,0,8.5,10Zm0,3a1,1,0,1,1,1-1A1,1,0,0,1,8.5,13Zm1.75-4.17,1.06-1.06L10.25,6.71,11,6,12,7.06,13.08,6l.71.71L12.72,7.77l1.07,1.06-.71.71L12,8.47,11,9.54Zm3.54,6.34-1.07,1.06,1.07,1.06-.71.71L12,16.93,11,18l-.71-.71,1.06-1.06-1.06-1.06.71-.71L12,15.52l1.06-1.06Z"/></svg>`,
  "type2": `<svg viewBox="0 0 16 16" fill="currentColor" fill-rule="evenodd"><path d="M1.2 8a6.8 6.8 0 1 0 13.6 0 6.8 6.8 0 0 0-13.6 0Z M7 5a1 1 0 1 0 2 0 1 1 0 0 0-2 0Z M9.85 7.07a1 1 0 1 0 2 0 1 1 0 0 0-2 0Z M8.76 10.43a1 1 0 1 0 2 0 1 1 0 0 0-2 0Z M5.24 10.43a1 1 0 1 0 2 0 1 1 0 0 0-2 0Z M4.15 7.07a1 1 0 1 0 2 0 1 1 0 0 0-2 0Z"/></svg>`,
  "mcs": `<svg viewBox="0 0 1300 1150" fill="currentColor"><path d="M 350 0.2890625 A 350 350 0 0 0 0 350.28906 A 350 350 0 0 0 74.255859 565.64844 L 74.195312 565.77539 L 457.16602 1055.9551 L 457.27344 1055.9551 A 244.71 244.71 0 0 0 650.00195 1150.0078 A 244.71 244.71 0 0 0 842.48242 1055.9531 L 842.83984 1055.9531 L 1225.8105 565.77344 L 1225.6113 565.36328 A 350 350 0 0 0 1300.0059 350.29297 A 350 350 0 0 0 950.00586 0.29296875 L 350 0.2890625 z M 350 125.28906 A 225 225 0 0 1 575 350.28906 A 225 225 0 0 1 350 575.28906 A 225 225 0 0 1 125 350.28906 A 225 225 0 0 1 350 125.28906 z M 950 125.28906 A 225 225 0 0 1 1175 350.28906 A 225 225 0 0 1 950 575.28906 A 225 225 0 0 1 725 350.28906 A 225 225 0 0 1 950 125.28906 z M 350 255.28906 A 95 95 0 0 0 255 350.28906 A 95 95 0 0 0 350 445.28906 A 95 95 0 0 0 445 350.28906 A 95 95 0 0 0 350 255.28906 z M 950 255.28906 A 95 95 0 0 0 855 350.28906 A 95 95 0 0 0 950 445.28906 A 95 95 0 0 0 1045 350.28906 A 95 95 0 0 0 950 255.28906 z M 610 550.28906 L 690 550.28906 A 80 80 0 0 1 770 630.28906 A 80 80 0 0 1 690 710.28906 L 610 710.28906 A 80 80 0 0 1 530 630.28906 A 80 80 0 0 1 610 550.28906 z M 610 615.28906 A 15 15 0 0 0 595 630.28906 A 15 15 0 0 0 610 645.28906 A 15 15 0 0 0 625 630.28906 A 15 15 0 0 0 610 615.28906 z M 690 615.28906 A 15 15 0 0 0 675 630.28906 A 15 15 0 0 0 690 645.28906 A 15 15 0 0 0 705 630.28906 A 15 15 0 0 0 690 615.28906 z M 430 652.78906 A 80 80 0 0 0 510 732.78906 A 80 80 0 0 0 430 812.78906 A 80 80 0 0 0 350 732.78906 A 80 80 0 0 0 430 652.78906 z M 870 652.78906 A 80 80 0 0 0 950 732.78906 A 80 80 0 0 0 870 812.78906 A 80 80 0 0 0 790 732.78906 A 80 80 0 0 0 870 652.78906 z M 430 717.78906 A 15 15 0 0 0 415 732.78906 A 15 15 0 0 0 430 747.78906 A 15 15 0 0 0 445 732.78906 A 15 15 0 0 0 430 717.78906 z M 870 717.78906 A 15 15 0 0 0 855 732.78906 A 15 15 0 0 0 870 747.78906 A 15 15 0 0 0 885 732.78906 A 15 15 0 0 0 870 717.78906 z M 650 755.28906 A 150 150 0 0 0 800 905.28906 A 150 150 0 0 0 650 1055.2891 A 150 150 0 0 0 500 905.28906 A 150 150 0 0 0 650 755.28906 z M 650.09961 845.28906 A 60 60 0 0 0 590.09961 905.28906 A 60 60 0 0 0 650.09961 965.28906 A 60 60 0 0 0 710.09961 905.28906 A 60 60 0 0 0 650.09961 845.28906 z "/></svg>`,
  "type1": `<svg viewBox="0 0 16 16" fill="currentColor"><rect x="2.6" y="2.6" width="10.8" height="10.8" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="5.9" cy="5.9" r="1.3"/><circle cx="10.1" cy="5.9" r="1.3"/><circle cx="5.9" cy="10.1" r="1.3"/><circle cx="10.1" cy="10.1" r="1.3"/></svg>`,
  "_fallback": `<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="2.6 2.2"/></svg>`,
};
const PLUG_LABEL = { ccs2: "CCS2", chademo: "CHAdeMO", mcs: "MCS 1 MW", type2: "Type 2", type1: "Type 1", domestic_f: "Dom. F" };
const plugIcon = (t) => (PLUG_ICONS[String(t || "").trim()] || PLUG_ICONS._fallback).replace("<svg ", '<svg class="plug-ico" ');

// ---- S2 availability glyphs (issue 144/#221, design E) ------------------
// The STATE IS THE SHAPE, colour is a bonus: full dot = free, half-moon =
// in use, cross = broken/offline, ring = no live state from the source.
// Distinct in pure grayscale and for red-green colour-blind users; the +N
// overflow chip carries the same glyph so the state survives past the cap.
const DOT_GLYPHS = {
  f: `<svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4.4" fill="#40c057"/></svg>`,
  b: `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 0.6 A 4.4 4.4 0 0 0 5 9.4 Z" fill="#4d96e8"/></svg>`,
  r: `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2 L8 8 M8 2 L2 8" stroke="#c92a2a" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  u: `<svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="3.5" fill="none" stroke="#9aa4b0" stroke-width="1.6"/></svg>`,
};
const DOT_NAMES = { f: "free", b: "in use", r: "broken or offline", u: "no live state from this source" };
const DOT_CAP = 6; // one glyph per socket, up to this many, then a +N chip
// Rollout gate: the new dot display is OPT IN per provider. Today it is on
// for the GB OCPI feeds only, because they carry true per-socket live state
// (free/in use/broken). NOBIL (NO/SE) reports state sparsely and the DE
// register never does (all rows would be hollow rings) — they keep the old
// "N free" display until proven in the field. Add a provider here to switch
// it over; sites without the enrichment are unaffected either way.
const S2_PROVIDERS = new Set([
  "gb-eco-movement", // Shell Recharge, evyve, IONITY… (per-CPO tokens)
  "gb-fastned",
  "gb-gridserve",
  "gb-mfg",
  "gb-osprey",
  "gb-be-ev",
]);
const DOT_LEGEND = [["f", "free"], ["b", "in use"], ["r", "broken"], ["u", "no data"]]
  .map(([k, w]) => `<span class="lg"><span class="dg ${k}">${DOT_GLYPHS[k]}</span>${w}</span>`).join("");

// Greedy in state order (free, busy, broken, unknown — the sockets the
// feeds report first); dots + chips always sum to d.n.
function dotsFor(d) {
  const a = d.available || 0, b = d.in_use || 0, r = d.faulted || 0;
  const u = (d.n || 0) - a - b - r;
  let out = "", pos = 0;
  const chips = [];
  for (const [c, n] of [["f", a], ["b", b], ["r", r], ["u", u]]) {
    const taken = Math.max(0, Math.min(n, DOT_CAP - pos));
    for (let i = 0; i < taken; i++) out += `<span class="dg ${c}" title="${DOT_NAMES[c]}">${DOT_GLYPHS[c]}</span>`;
    const left = n - taken;
    if (left > 0) chips.push(`<span class="oc ${c}" title="${DOT_NAMES[c]}: ${left} more"><span class="dg ${c}">${DOT_GLYPHS[c]}</span>+${left}</span>`);
    pos += n;
  }
  return `<span class="dots">${out}</span>` + (chips.length ? `<span class="ovf">${chips.join("")}</span>` : "");
}
// The freshness line: when WE last pulled this source, plus (when the
// publisher stamps it) when the publisher last updated — both, so a fresh
// pull of a stale feed reads honestly. Rendered at popup-open time, because
// the /api/status snapshot can land after the popups were built.
const rowAgo = (iso) => {
  if (!iso) return null;
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return Math.round(s / 60) + " min ago";
  if (s < 86400) return Math.round(s / 3600) + " h ago";
  return Math.round(s / 86400) + " d ago";
};
function renderFreshLine(row) {
  if (!row) return;
  const src = (window.__status?.sources || {})[row.dataset.fresh];
  if (!src || !src.fetchedAt) { row.remove(); return; }
  const pub = src.publishedAt ? ` · publisher ${new Date(src.publishedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "";
  row.textContent = `Data: fetched ${rowAgo(src.fetchedAt)}${pub}`;
}

function popupHtml(c) {
  const status = statusLabels[String(c.status ?? "").toLowerCase()] ?? c.status;
  const statusClass = "status-" + (c.status ?? "UNKNOWN").toLowerCase();
  const kw = c.max_kw ? fmtPower(c.max_kw) : "power unknown";
  const conn = c.connectors?.length ? ` · ${c.connectors.map(prettyPlug).join(" + ")}` : "";
  // HDV mark (issue-095): headline says what it means for the driver; the
  // reason line names the signal (server-stamped c.hdv_source) so the mark
  // is always explainable; for a mislabelled 1 MW gun it also explains the
  // feeds wrong connector label. No source = pre-stack fallback (name rule).
  const truckPill = c.is_truck
    ? `<div class="popup-hdv"><span class="popup-hdv-h">${TRUCK_ICON_SVG} For heavy trucks</span><span class="popup-hdv-r">${escapeHtml(c.hdv_source ? hdvReason(c) : "named as a truck site")}</span></div>`
    : "";
  // S2 (issue 144/#221): per-connector rows with the dots as the sole
  // availability display (approved layout — dots only). With rows present the
  // site-level "N free now" line and the Available/Charging chip are dropped:
  // the dots already carry that, per plug type and per socket. Two gates:
  // the provider must be in the S2 rollout allowlist (it is an OPT-IN —
  // NOBIL/DE carry the data but keep the old display for now) AND the site
  // must actually have the enrichment. Everything else keeps the old display.
  const hasRows = S2_PROVIDERS.has(c.provider) && c.connectors_detail?.length > 0;
  const rows = hasRows
    ? `<div class="conn-rows">${c.connectors_detail.map((d) =>
        `<div class="crow">${plugIcon(d.type)}<span class="ct">${PLUG_LABEL[String(d.type || "").trim()] || escapeHtml(String(d.type).trim())}</span><span class="ckw">${d.kw ? d.kw + " kW" : ""}</span>${dotsFor(d)}</div>`
      ).join("")}</div>
       <div class="popup-legend" role="note">${DOT_LEGEND}</div>
       <div class="popup-fresh" data-fresh="${escapeHtml(String(c.provider || ""))}"></div>`
    : "";
  const kwLine = hasRows ? "" : `<div class="popup-kw">${kw}${conn}</div>`;
  const chip = hasRows ? "" : `<div class="popup-status ${statusClass}">${status}</div>`;
  return `
    <div class="popup">
      <div class="popup-name">${escapeHtml(c.name)}</div>
      <div class="popup-cpo">${logoHtml(c.cpo, 22)} <span class="cpo-name" data-cpo="${escapeHtml(c.cpo)}" data-country="${escapeHtml(c.country)}" title="Show operator details">${escapeHtml(cpoDisplay(c.cpo))}</span></div>
      ${kwLine}
      ${truckPill}
      ${chip}
      ${rows}
      ${
        c.access && c.access.public === false
          ? `<div class="popup-access" title="Not open to the general public (publisher's availability data)">Access: ${escapeHtml(c.access.note || "restricted")}</div>`
          : ""
      }
      <div class="popup-addr">${escapeHtml([c.address, c.postal_code, c.city, c.country].filter(Boolean).join(", "))}</div>
      ${c.source && !c.is_sample ? `<div class="popup-src">source: ${escapeHtml(c.source)}</div>` : ""}
    </div>`;
}

function addMarker(charger) {
  // Registers the marker (icon + popup) in the markers map; it is NOT added
  // to the map here — the zoom-ladder engine (viewEngine) places it in the
  // right stage (badges / clusters / discs) as the user zooms or filters.
  // The popup content is a FUNCTION: built on first open, not at marker
  // creation. With 14k chargers, pre-building every popup's HTML (and its
  // closure) at boot doubled startup cost for the ~0.1% that get opened;
  // on iPhone that boot cost was part of the main-thread freeze reported
  // post-v0.7.9 (issue-153/#230). Leaflet 1.9.4 evaluates function content
  // in Popup._updateContent; openPopup() → getPopup() still returns the
  // popup after first open, so the strongest-marker badge code is untouched.
  const icon = cpoIcon(charger.cpo);
  const marker = L.marker([charger.lat, charger.lon], { icon }).bindPopup(() => popupHtml(charger));
  // S2: the freshness line reads the /api/status snapshot at OPEN time, so a
  // sync that lands while the page is open (watchRefresh) shows the new
  // "fetched X ago" without rebuilding the popup.
  marker.on("popupopen", (e) => {
    const popupEl = e.popup.getElement();
    const row = popupEl && popupEl.querySelector(".popup-fresh[data-fresh]");
    renderFreshLine(row);
  });
  markers.set(charger.id, marker);
}

// Map marker icon: the CPO favicon on a small white disc, so the operator is
// recognisable directly on the map. If the favicon fails to load the disc
// turns into a coloured initial-letter badge (delegated <img error> handler
// below — the CSP blocks inline onerror attributes).
function cpoIcon(cpo) {
  const name = cpoDisplay(cpo);
  const manifest = window.CPO_LOGOS || {};
  const key = String(cpo || "").toLowerCase();
  const firstWord = key.split(/\s+/)[0];
  const entry = manifest[key] || manifest[firstWord];
  const letter = (name[0] || "?").toUpperCase();
  const title = escapeHtml(name);
  // Hue disc for logo-less CPOs (pluto v0.7.2 look), CSP-safe: the hue is
  // quantized to a 10° bucket class (hueClass) — no inline styles. Logo
  // discs stay white; the hue distinguishes logo-less operators.
  const html = entry && entry.file
    ? `<div class="map-cpo map-cpo-img" title="${title}">
        <img width="26" height="26" loading="lazy" src="/${entry.file}" />
      </div>`
    : `<div class="map-cpo map-cpo-letter ${hueClass(name)}" title="${title}">${escapeHtml(letter)}</div>`;
  return L.divIcon({
    className: "map-cpo-wrap",
    html,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
}

// Broken-favicon guard (delegated — CSP-safe): the Content-Security-Policy
// blocks inline onerror handlers and inline styles, so we listen for error
// events in the CAPTURE phase (error doesn't bubble) and rebuild with class
// CSS only:
//  - .map-cpo-img (map marker disc) -> dark disc with the CPO's initial
//  - .cpo-logo (filter list / popup / detail panel) -> initial-badge span
function cpoIconError(disc) {
  disc.classList.remove("map-cpo-img");
  disc.classList.add("map-cpo-letter");
  const cpo = disc.getAttribute("title") || "?";
  disc.classList.add(hueClass(cpo));
  disc.textContent = (cpo[0] || "?").toUpperCase();
}
document.addEventListener("error", (e) => {
  const t = e.target;
  if (!t || t.tagName !== "IMG") return;
  const disc = t.closest(".map-cpo-img");
  if (disc) {
    cpoIconError(disc);
    return;
  }
  if (t.classList && t.classList.contains("cpo-logo") && t.dataset.cpo) {
    t.outerHTML = initialBadge(cpoDisplay(t.dataset.cpo), 20);
  }
}, true);

function prettyPlug(s) {
  return String(s).replace(/_/g, " ").replace(/\bCCS\b/i, "CCS2");
}

// Measure the range thumb's width so the tick row's end marks align with the
// thumb's leftmost/rightmost center (the thumb doesn't travel the full width).
function thumbWidth(input) {
  for (const sel of ["::-webkit-slider-thumb", "::-moz-range-thumb"]) {
    const w = getComputedStyle(input, sel).width;
    if (w && w !== "auto") {
      const n = parseFloat(w);
      if (isFinite(n)) return n;
    }
  }
  return 14; // typical default thumb width
}

// Render one tick per slider stop (the 10 banded thresholds) so the scale is
// readable. Only the min (300) and max (1200) are labelled; the ticks are
function updateActiveBars() {
  const slider = el("kw-slider");
  const bars = document.querySelectorAll(".power-card .bar");
  if (!bars.length) return;
  const value = Number(slider.value);
  bars.forEach((bar, i) => bar.classList.toggle("active", i <= value));
}
// value-less indicators.
function buildTicks() {
  const slider = el("kw-slider");
  const min = Number(slider.min);
  const max = Number(slider.max);
  const step = Number(slider.step);
  if (!step || step <= 0) return;
  const n = Math.round((max - min) / step) + 1;
  const box = el("kw-ticks");
  if (!box) return;
  const half = thumbWidth(slider) / 2;
  box.style.paddingLeft = half + "px";
  box.style.paddingRight = half + "px";
  box.innerHTML = Array.from({ length: n }, () => '<span class="tick"></span>').join("");
}

// Sync the power bars to the slider's default value (400 kW) the moment the
// page is ready — before the charger data arrives. load() re-syncs later;
// without this, a slow or failed /api/chargers left the static markup's bars
// showing whatever the HTML said (issue-010). The static HTML already
// declares the same default (bars 0-2 active), so this is belt-and-braces.
updateActiveBars();

el("kw-slider").addEventListener("input", () => {
  // Leaving strongest BY MOVING THE SLIDER: the user's new thumb position is
  // the intended one — mark the exit so clearStrongestFocus does not snap
  // the thumb back to the pre-strongest position (issue-050).
  if (strongestFocus) strongestFocus.viaSlider = true;
  clearStrongestFocus();
  applyFilters();
  updateActiveBars();
});

load().catch((err) => {
  console.error("Failed to load chargers:", err);
  el("meta").innerHTML = "error: " + err.message;
});

// Footer version: handled by js/version-footer.js (loaded in index.html)
// — /api/status first, baked version.json fallback (issue-124).



// ===== Mobile panel toggle =====
// <=700px the layout is map-first (map top 55vh, filter panel below). The
// "Filters" button in the header collapses the panel so the map can take the
// full height; the chevron flips to show the panel is hidden. State lives on
// <body class="panel-collapsed"> so the CSS alone does the reflow.
(function () {
  const btn = document.getElementById("panel-toggle");
  if (!btn) return;
  const sync = () => {
    btn.setAttribute("aria-expanded", String(!document.body.classList.contains("panel-collapsed")));
    btn.querySelector(".toggle-label").textContent =
      document.body.classList.contains("panel-collapsed") ? "Show filters" : "Filters";
    // The map's container changed size -> Leaflet must re-tile at the new
    // dimensions (a resize listener covers rotation/resize; this covers the
    // toggle itself).
    setTimeout(() => map.invalidateSize(), 60);
  };
  btn.addEventListener("click", () => {
    document.body.classList.toggle("panel-collapsed");
    sync();
  });
  // The panel starts expanded (the map already sits on top, so the filters
  // don't steal the map's main view); the button is there for a full-height
  // map. A resize listener keeps Leaflet's tiles in sync when the container
  // changes size (rotation, desktop resize across the 700px breakpoint).
  sync();
  window.addEventListener("resize", () => {
    setTimeout(() => map.invalidateSize(), 120);
  });
})();
