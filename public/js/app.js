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

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (ch) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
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
  if (statusRes) setStatusBadge(await statusRes.json().catch(() => null));
}

async function loadStatus() {
  const res = await fetch("/api/status").catch(() => null);
  if (res) setStatusBadge(await res.json().catch(() => null));
}

function setStatusBadge(status) {
  const badge = el("mode-badge");
  if (!status) return;
  let label;
  switch (status.mode) {
    case "live":
      label = "live data";
      badge.classList.remove("badge-sample");
      break;
    case "cache":
    case "stale-cache":
      label = `cached ${new Date(status.fetchedAt).toLocaleString([], { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`;
      badge.classList.add("badge-sample");
      break;
    default:
      label = "sample data";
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
    label.append(cb, " " + cpo);
    box.append(label);
  }
}

function applyFilters() {
  const minKw = Number(el("kw-slider").value);
  el("kw-value").textContent = minKw;

  let visibleCount = 0;
  for (const c of allChargers) {
    const marker = markers.get(c.id);
    // max_kw 0 = "power unknown" (no plug data) — always shown
    const visible = activeCpos.has(c.cpo) && (c.max_kw === 0 || c.max_kw >= minKw);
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
  const kw = c.max_kw ? `${c.max_kw} kW` : "power unknown";
  const conn = c.connectors?.length ? ` · ${c.connectors.map(prettyPlug).join(" + ")}` : "";
  return `
    <div class="popup">
      <div class="popup-name">${escapeHtml(c.name)}</div>
      <div class="popup-cpo">${escapeHtml(c.cpo)}</div>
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

load()
  .catch((err) => {
    console.error(err);
    el("meta").textContent = "error: " + err.message;
  })
  .finally(() => loadStatus());
