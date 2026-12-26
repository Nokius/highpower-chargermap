// MOCKUP — the chosen V2 (icon + dots + free chip) inside the real Leaflet
// popup, exactly as it will ship: one popup per marker via bindPopup().
const PLUG_ICONS = {
  "type2": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="6.2" r="3.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="6.4" cy="5.6" r="0.9" fill="currentColor"/><circle cx="9.6" cy="5.6" r="0.9" fill="currentColor"/><path d="M5.4 9.2 Q8 12.6 10.6 9.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  "ccs2": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.4" r="3.4" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="6.6" cy="4.9" r="0.8" fill="currentColor"/><circle cx="9.4" cy="4.9" r="0.8" fill="currentColor"/><path d="M5.6 8.2 Q8 10.8 10.4 8.2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><circle cx="8" cy="13" r="1.5" fill="currentColor"/></svg>`,
  "chademo": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.4" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="5.6" cy="6" r="1.2" fill="currentColor"/><circle cx="10.4" cy="6" r="1.2" fill="currentColor"/><circle cx="4.8" cy="9.6" r="0.9" fill="currentColor"/><circle cx="8" cy="10.6" r="0.9" fill="currentColor"/><circle cx="11.2" cy="9.6" r="0.9" fill="currentColor"/></svg>`,
  "mcs": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6 L13.4 4.6 V11.4 L8 14.4 L2.6 11.4 V4.6 Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M5.4 6.4 h5.2 M5.4 8.4 h5.2 M5.4 10.4 h5.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`,
  "type1": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.6" y="2.6" width="10.8" height="10.8" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="5.8" cy="5.8" r="1" fill="currentColor"/><circle cx="10.2" cy="5.8" r="1" fill="currentColor"/><circle cx="5.8" cy="9.4" r="1" fill="currentColor"/><circle cx="10.2" cy="9.4" r="1" fill="currentColor"/><path d="M6.4 12 h3.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`,
  "_fallback": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2.4 2"/></svg>`,
};
const icon = (t) => PLUG_ICONS[t] || PLUG_ICONS._fallback;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const TLABEL = { ccs2:"CCS2", chademo:"CHAdeMO", mcs:"MCS 1 MW", type2:"Type 2", type1:"Type 1", domestic_f:"Dom. F" };
const rowKnown = (d) => (d.status_known == null) ? true : d.status_known > 0;
const siteFree = (c) => (c.connectors_detail || []).reduce((a, d) => a + (rowKnown(d) ? (d.available || 0) : 0), 0);

function dots(d) {
  const known = rowKnown(d);
  const marked = known ? (d.status_known ?? d.n) : 0;
  const out = [];
  for (let i = 0; i < d.n; i++) {
    if (!known || i >= marked) out.push(`<span class="dt u" title="no live status"></span>`);
    else if (i < (d.available || 0)) out.push(`<span class="dt f" title="free"></span>`);
    else out.push(`<span class="dt b" title="in use"></span>`);
  }
  if (d.n > 12) out.push(`<span class="dtmore">+${d.n - 12}</span>`);
  return out.join("");
}
const ago = (iso) => {
  if (!iso) return null;
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return Math.round(s / 60) + " min ago";
  if (s < 86400) return Math.round(s / 3600) + " h ago";
  return Math.round(s / 86400) + " d ago";
};

// The popup — exactly the production structure (popupHtml in app.js) with the
// connector block slotted in after the kW line. One bindPopup per marker.
function popupHtml(c) {
  const status = { available:"Available", charging:"Charging", faulted:"Faulted", unavailable:"Unavailable" }[(c.status || "").toLowerCase()] || "No live status";
  const statusClass = "status-" + (c.status || "unknown").toLowerCase();
  const kw = c.max_kw ? c.max_kw + " kW" : "power unknown";
  const free = siteFree(c);
  const rows = (c.connectors_detail || []).map((d) =>
    `<div class="crow">${icon(d.type)}<span class="ct">${TLABEL[d.type] || esc(d.type)}</span><span class="ckw">${d.kw ? d.kw + " kW" : ""}</span><span class="dots">${dots(d)}</span>${rowKnown(d) ? (d.available > 0 ? `<span class="chip chip-free">${d.available} free</span>` : `<span class="chip chip-none">0 free</span>`) : `<span class="chip chip-none">no status</span>`}</div>`
  ).join("");
  const known = (c.connectors_detail || []).some(rowKnown);
  const f = (window.__fresh || {})[c.provider] || {};
  const pub = f.publishedAt ? ` · publisher ${new Date(f.publishedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "";
  return `<div class="popup">
    <div class="popup-name">${esc(c.name)}</div>
    <div class="popup-cpo"><span class="cpo-badge">${esc((c.cpo || "?").slice(0, 2).toUpperCase())}</span>${esc(c.cpo)} · ${esc(c.country)}</div>
    <div class="popup-kw">${kw}${free ? ` · ${free} free now` : ""}</div>
    <div class="popup-status ${statusClass}">${status}</div>
    ${rows ? `<div class="conn-rows">${rows}</div>` : ""}
    <div class="popup-addr">${esc(c.address)} · ${esc(c.country)}</div>
    ${f.fetchedAt ? `<div class="popup-fresh">Data: fetched ${ago(f.fetchedAt)}${pub}</div>` : ""}
    <div class="sitenote">source: ${known ? "live OCPI feed — per-socket status" : c.country + " register — no live status"}${c._mock ? " · <b>mockup</b>" : ""}</div>
  </div>`;
}

(async () => {
  const all = await (await fetch("api/chargers", { cache: "no-store" })).json();
  let fresh = {};
  try {
    const st = await (await fetch("api/status", { cache: "no-store" })).json();
    for (const [k, v] of Object.entries(st.sources || {})) fresh[k] = v;
  } catch {}
  window.__fresh = fresh;

  const byName = (frag) => all.find((c) => c.name && c.name.includes(frag) && (c.connectors_detail || []).length);
  const samples = [
    byName("Markham Moor"),
    all.find((c) => c.status === "charging" && (c.connectors_detail || []).some((d) => d.available === 0) && (c.connectors_detail || []).length),
    all.find((c) => c.cpo === "fastned" && (c.connectors_detail || []).length >= 2),
    all.find((c) => c.country === "DE" && (c.connectors_detail || []).length >= 2),
    all.find((c) => c.country === "SE" && (c.connectors_detail || []).length >= 2),
  ].filter(Boolean);
  samples.forEach((c) => (c._mock = true));

  // Size the map from the actually-rendered header height (avoids the
  // flex-collapsing-to-zero problem under a fixed-height layout).
  const headerEl = document.querySelector("header");
  const headerH = headerEl ? headerEl.getBoundingClientRect().height : 110;
  document.getElementById("map").style.height = (window.innerHeight - headerH) + "px";
  const map = L.map("map").setView([53.6, -3.0], 5);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenStreetMap contributors",
    maxZoom: 19,
  }).addTo(map);

  const dot = (color, label) => L.divIcon({
    className: "mk-dot-wrap",
    iconSize: [18, 18],
    html: `<div class="mk-dot" data-label="${esc(label)}" style="background:${color}"></div>`,
  });
  let first = null;
  for (const c of samples) {
    const live = (c.connectors_detail || []).some(rowKnown);
    const color = live ? (c.status === "available" ? "#40c057" : c.status === "charging" ? "#4d96e8" : "#c92a2a") : "#9aa4af";
    const m = L.marker([c.lat, c.lon], { icon: dot(color, c._i) }).bindPopup(popupHtml(c), { minWidth: 250 });
    m.addTo(map);
    if (!first) first = m;
  }
  // frame the five markers, open the first one
  if (first) {
    const bounds = L.latLngBounds(samples.map((c) => [c.lat, c.lon]));
    map.fitBounds(bounds, { padding: [60, 60] });
    setTimeout(() => first.openPopup(), 250);
  }
})();
