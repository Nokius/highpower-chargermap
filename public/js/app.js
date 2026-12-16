// ChargeMap frontend — M1 skeleton.
// Fetches /api/chargers, renders Leaflet markers with popups,
// and wires the CPO checkboxes + min-kW slider.

const EU_CENTER = [50.5, 12.0];
const EU_ZOOM = 4;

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
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution:
    "&copy; <a href='https://www.openstreetmap.org/copyright'>OpenStreetMap</a> contributors",
}).addTo(map);

const markers = new Map(); // charger id -> marker
let allChargers = [];
const activeCpos = new Set();

const el = (id) => document.getElementById(id);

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
  const entry = (window.CPO_LOGOS || {})[key] || (window.CPO_LOGOS || {})[key.split(/\s+/)[0]];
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
    return `<img class="cpo-logo" width="${size}" height="${size}" loading="lazy"
      alt="" src="/${entry.file}" onerror="this.outerHTML='" +
      escapeHtml(initialBadge(name, size)) +
      "'" />`;
  }
  return initialBadge(name, size);
}

function initialBadge(name, size) {
  const s = String(name).trim();
  const letter = (s[0] || "?").toUpperCase();
  const hue = (s.length ? [...s].reduce((a, c) => a + c.charCodeAt(0), 0) : 0) % 360;
  return `<span class="cpo-logo cpo-logo-fallback" style="width:${size}px;height:${size}px;
    background:hsl(${hue},45%,30%);color:#fff;font-size:${Math.max(9, Math.round(size / 2))}px">${escapeHtml(letter)}</span>`;
}

async function load() {
  const [chargersRes, statusRes] = await Promise.all([
    fetch("/api/chargers"),
    fetch("/api/status").catch(() => null),
  ]);
  if (!chargersRes.ok) throw new Error(`GET /api/chargers -> ${chargersRes.status}`);
  allChargers = await chargersRes.json();
  for (const c of allChargers) addMarker(c);
  if (allChargers.length) {
    const bounds = L.latLngBounds(allChargers.map((c) => [c.lat, c.lon]));
    map.fitBounds(bounds, { padding: [30, 30], maxZoom: 6 });
  }
  buildCpoFilter();
  buildTicks();
  applyFilters();
  const status = await statusRes.json().catch(() => null);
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
      for (const c of allChargers) addMarker(c);
      if (allChargers.length) {
        const bounds = L.latLngBounds(allChargers.map((c) => [c.lat, c.lon]));
        map.fitBounds(bounds, { padding: [30, 30], maxZoom: 6 });
      }
      buildCpoFilter();
      applyFilters();
      setStatusBadge(await (await fetch("/api/status")).json().catch(() => null));
    }
  }, 5000);
}

function setStatusBadge(status) {
  const badge = el("mode-badge");
  if (!status) return;
  let label;
  switch (status.mode) {
    case "cache":
      label = status.refreshing ? "updating…" : `updated ${new Date(status.fetchedAt).toLocaleString([], { day: "2-digit", month: "2-digit" })}`;
      badge.classList.remove("badge-sample");
      break;
    case "stale-cache":
      label = status.refreshing ? "updating…" : `cached ${new Date(status.fetchedAt).toLocaleString([], { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`;
      badge.classList.add("badge-sample");
      break;
    default:
      label = status.refreshing ? "loading data…" : "sample data";
      badge.classList.add("badge-sample");
  }
  if (status.error) label += ` (sync error: ${String(status.error).slice(0, 40)})`;
  badge.textContent = label;
}

function buildCpoFilter() {
  const cposRaw = [...new Set(allChargers.map((c) => c.cpo))];
  cposRaw.forEach((cpo) => activeCpos.add(cpo));
  // Order: the most recognised CPOs in the EV-driver community first (top20,
  // in rank order), then the rest alphabetically.
  const top = (window.CPO_TOP20 || []).filter((k) => cposRaw.includes(k));
  const restKeys = cposRaw.filter((k) => !top.includes(k)).sort();
  const cpos = [...top, ...restKeys];
  const box = el("cpo-filter");
  box.innerHTML = "";

  // Select-all / deselect-all control above the list.
  const all = document.createElement("label");
  all.className = "cpo-all";
  const allCb = document.createElement("input");
  allCb.type = "checkbox";
  allCb.checked = true;
  allCb.title = "Toggle all CPOs";
  allCb.addEventListener("change", () => {
    if (allCb.checked) cpos.forEach((cpo) => activeCpos.add(cpo));
    else cpos.forEach((cpo) => activeCpos.delete(cpo));
    // reflect the new state on the individual boxes
    box.querySelectorAll("label[data-cpo] input").forEach((cb) => {
      cb.checked = allCb.checked;
    });
    applyFilters();
  });
  all.append(allCb, " All");
  box.append(all);

  // Individual checkboxes are tracked by data attribute so the all-box can
  // stay in sync (individual ticks never un-check the master; un-checking the
  // last one is fine — the master just represents "everything on").
  // The top-20 block gets its own header row so it reads as a distinct
  // "brand awareness" section; everything after the last top CPO is the
  // (alphabetical) long tail.
  let topStarted = false;
  let restHeaderDone = false;
  for (const cpo of cpos) {
    if (cpo === top[0] && !topStarted) {
      const div = document.createElement("div");
      div.className = "cpo-section-head";
      div.textContent = "Top 20 — brand awareness";
      box.append(div);
      topStarted = true;
    }
    if (topStarted && !top.includes(cpo) && !restHeaderDone) {
      const div2 = document.createElement("div");
      div2.className = "cpo-section-head";
      div2.textContent = "Other operators";
      box.append(div2);
      restHeaderDone = true;
    }
    const label = document.createElement("label");
    label.dataset.cpo = cpo;
    if (top.includes(cpo)) label.classList.add("cpo-top");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = true;
    cb.addEventListener("change", () => {
      if (cb.checked) activeCpos.add(cpo);
      else {
        activeCpos.delete(cpo);
        allCb.checked = false;
      }
      // if everything is on again, reflect it on the master box
      if (cb.checked && activeCpos.size === cpos.length) allCb.checked = true;
      applyFilters();
    });
    label.append(cb);
    label.insertAdjacentHTML("beforeend", logoHtml(cpo, 20));
    label.append(" " + cpoDisplay(cpo));
    if (top.includes(cpo)) {
      const badge = document.createElement("span");
      badge.className = "cpo-top-badge";
      badge.textContent = "top";
      label.append(badge);
    }
    box.append(label);
  }
}

function applyFilters() {
  const minKw = Number(el("kw-slider").value);
  el("kw-value").textContent = fmtPower(minKw);

  let visibleCount = 0;
  for (const c of allChargers) {
    const marker = markers.get(c.id);
    // the dataset only contains DC chargers >= 300 kW with known power,
    // so the slider is a plain threshold
    const visible = activeCpos.has(c.cpo) && c.max_kw >= minKw;
    if (visible) {
      if (!map.hasLayer(marker)) marker.addTo(map);
      visibleCount++;
    } else if (map.hasLayer(marker)) {
      map.removeLayer(marker);
    }
  }
  el("meta").textContent = `${visibleCount} of ${allChargers.length} chargers shown`;
}

function popupHtml(c) {
  const status = statusLabels[String(c.status ?? "").toLowerCase()] ?? c.status;
  const statusClass = "status-" + (c.status ?? "UNKNOWN").toLowerCase();
  const kw = c.max_kw ? fmtPower(c.max_kw) : "power unknown";
  const conn = c.connectors?.length ? ` · ${c.connectors.map(prettyPlug).join(" + ")}` : "";
  return `
    <div class="popup">
      <div class="popup-name">${escapeHtml(c.name)}</div>
      <div class="popup-cpo">${logoHtml(c.cpo, 22)} ${escapeHtml(cpoDisplay(c.cpo))}</div>
      <div class="popup-kw">${kw}${conn}</div>
      <div class="popup-status ${statusClass}">${status}</div>
      <div class="popup-addr">${escapeHtml([c.address, c.postal_code, c.city, c.country].filter(Boolean).join(", "))}</div>
      ${c.source && !c.is_sample ? `<div class="popup-src">source: ${escapeHtml(c.source)}</div>` : ""}
    </div>`;
}

function addMarker(charger) {
  const icon = cpoIcon(charger.cpo);
  const marker = L.marker([charger.lat, charger.lon], { icon }).bindPopup(popupHtml(charger));
  markers.set(charger.id, marker);
}

// Map marker icon: the CPO favicon on a small white disc, so the operator is
// recognisable directly on the map. If the favicon fails to load the disc
// turns into a coloured initial-letter badge (cpoIconError below).
function cpoIcon(cpo) {
  const name = cpoDisplay(cpo);
  const manifest = window.CPO_LOGOS || {};
  const key = String(cpo || "").toLowerCase();
  const firstWord = key.split(/\s+/)[0];
  const entry = manifest[key] || manifest[firstWord];
  const hue = (name.length ? [...name].reduce((a, c) => a + c.charCodeAt(0), 0) : 0) % 360;
  const letter = (name[0] || "?").toUpperCase();
  const title = escapeHtml(name);
  const html = entry && entry.file
    ? `<div class="map-cpo map-cpo-img" data-bg="hsl(${hue},45%,30%)" data-letter="${escapeHtml(letter)}" title="${title}">
        <img width="26" height="26" loading="lazy" src="/${entry.file}" onerror="cpoIconError(this)" />
      </div>`
    : `<div class="map-cpo map-cpo-letter" style="background:hsl(${hue},45%,30%)" title="${title}">${escapeHtml(letter)}</div>`;
  return L.divIcon({
    className: "map-cpo-wrap",
    html,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
    popupAnchor: [0, -14],
  });
}

// Broken-favicon guard for map markers: swap the image for the letter badge.
window.cpoIconError = (img) => {
  const d = img.parentNode;
  d.style.background = d.dataset.bg || "#888";
  d.innerHTML = `<span>${d.dataset.letter || "?"}</span>`;
};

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

// Render one tick per slider step (300..1200 step 50 = 19) so the stepped
// nature of the scale is visible. Only the min (300) and max (1200) are
// labelled; the ticks are value-less indicators.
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

el("kw-slider").addEventListener("input", applyFilters);

load().catch((err) => {
  console.error(err);
  el("meta").textContent = "error: " + err.message;
});
