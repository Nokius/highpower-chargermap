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
  const name = String(cpo);
  const manifest = window.CPO_LOGOS || {};
  const key = name.toLowerCase();
  const firstWord = key.split(/\s+/)[0];
  const entry = manifest[key] || manifest[firstWord];
  if (entry && entry.file) {
    return `<img class="cpo-logo" width="${size}" height="${size}" loading="lazy"
      alt="" src="/${entry.file}" onerror="this.outerHTML='" +
      escapeHtml(initialBadge(cpo, size)) +
      "'" />`;
  }
  return initialBadge(cpo, size);
}

function initialBadge(cpo, size) {
  const s = String(cpo).trim();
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
  const cpos = [...new Set(allChargers.map((c) => c.cpo))].sort();
  cpos.forEach((cpo) => activeCpos.add(cpo));
  const box = el("cpo-filter");
  box.innerHTML = "";
  for (const cpo of cpos) {
    const label = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = true;
    cb.addEventListener("change", () => {
      if (cb.checked) activeCpos.add(cpo);
      else activeCpos.delete(cpo);
      applyFilters();
    });
    label.append(cb);
    label.insertAdjacentHTML("beforeend", logoHtml(cpo, 20));
    label.append(" " + cpo);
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
      <div class="popup-cpo">${logoHtml(c.cpo, 22)} ${escapeHtml(c.cpo)}</div>
      <div class="popup-kw">${kw}${conn}</div>
      <div class="popup-status ${statusClass}">${status}</div>
      <div class="popup-addr">${escapeHtml([c.address, c.postal_code, c.city, c.country].filter(Boolean).join(", "))}</div>
      ${c.source && !c.is_sample ? `<div class="popup-src">source: ${escapeHtml(c.source)}</div>` : ""}
    </div>`;
}

function addMarker(charger) {
  const marker = L.marker([charger.lat, charger.lon]).bindPopup(popupHtml(charger));
  markers.set(charger.id, marker);
}

function prettyPlug(s) {
  return String(s).replace(/_/g, " ").replace(/\bCCS\b/i, "CCS2");
}

el("kw-slider").addEventListener("input", applyFilters);

load().catch((err) => {
  console.error(err);
  el("meta").textContent = "error: " + err.message;
});
