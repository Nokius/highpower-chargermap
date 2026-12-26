// MOCKUP — V2 with plug pictograms. The PLUG_ICONS set is the production
// set: every type present in the dataset today + one dashed fallback.
const PLUG_ICONS = {
  // Type 2: round socket, two pins, the lower hook
  "type2": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="6.2" r="3.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="6.4" cy="5.6" r="0.9" fill="currentColor"/><circle cx="9.6" cy="5.6" r="0.9" fill="currentColor"/><path d="M5.4 9.2 Q8 12.6 10.6 9.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  // CCS2: Type 2 + the DC pin at the bottom (the one that makes it DC)
  "ccs2": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.4" r="3.4" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="6.6" cy="4.9" r="0.8" fill="currentColor"/><circle cx="9.4" cy="4.9" r="0.8" fill="currentColor"/><path d="M5.6 8.2 Q8 10.8 10.4 8.2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><circle cx="8" cy="13" r="1.5" fill="currentColor"/></svg>`,
  // CHAdeMO: round, five pins (2 large upper, 3 small lower)
  "chademo": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.4" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="5.6" cy="6" r="1.2" fill="currentColor"/><circle cx="10.4" cy="6" r="1.2" fill="currentColor"/><circle cx="4.8" cy="9.6" r="0.9" fill="currentColor"/><circle cx="8" cy="10.6" r="0.9" fill="currentColor"/><circle cx="11.2" cy="9.6" r="0.9" fill="currentColor"/></svg>`,
  // MCS (1 MW class): hexagonal heavy-vehicle plug
  "mcs": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6 L13.4 4.6 V11.4 L8 14.4 L2.6 11.4 V4.6 Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M5.4 6.4 h5.2 M5.4 8.4 h5.2 M5.4 10.4 h5.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`,
  // Type 1 (J1772): rounded square, 4 pins + ground
  "type1": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.6" y="2.6" width="10.8" height="10.8" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="5.8" cy="5.8" r="1" fill="currentColor"/><circle cx="10.2" cy="5.8" r="1" fill="currentColor"/><circle cx="5.8" cy="9.4" r="1" fill="currentColor"/><circle cx="10.2" cy="9.4" r="1" fill="currentColor"/><path d="M6.4 12 h3.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`,
  // Fallback (unspecified / domestic F / future types): dashed ring
  "_fallback": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2.4 2"/></svg>`,
};
const icon = (t) => PLUG_ICONS[t] || PLUG_ICONS._fallback;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const tlabel = { ccs2:"CCS2", chademo:"CHAdeMO", mcs:"MCS 1 MW", type2:"Type 2", type1:"Type 1", domestic_f:"Dom. F" };
const TLABEL = (t) => tlabel[t] || esc(String(t).replace(/\s+/g," ").trim() || "other");
const rowKnown = (d) => (d.status_known == null) ? true : d.status_known > 0;
const siteFree = (c) => (c.connectors_detail || []).reduce((a, d) => a + (rowKnown(d) ? (d.available || 0) : 0), 0);

function header(c, i) {
  return `<span class="sidx">${i}</span><div class="popup-name">${esc(c.name)}</div>
    <div class="popup-cpo"><span class="cpo-badge">${esc((c.cpo || "?").slice(0, 2).toUpperCase())}</span>${esc(c.cpo)} · ${esc(c.country)}</div>
    <div class="popup-kw">${c.max_kw} kW${siteFree(c) ? ` · ${siteFree(c)} free now` : ""}</div>`;
}
function statusBadge(c) {
  const st = (c.status || "unknown").toLowerCase();
  const label = { available:"Available", charging:"Charging", faulted:"Faulted", unavailable:"Unavailable" }[st] || "No live status";
  return `<span class="popup-status status-${st}">${label}</span>`;
}
const ago = (iso) => {
  if (!iso) return null;
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return Math.round(s / 60) + " min ago";
  if (s < 86400) return Math.round(s / 3600) + " h ago";
  return Math.round(s / 86400) + " d ago";
};
function freshness(c) {
  const f = (window.__fresh || {})[c.provider];
  if (!f || !f.fetchedAt) return "";
  const pub = f.publishedAt ? ` · publisher ${new Date(f.publishedAt).toLocaleDateString(undefined, { day:"numeric", month:"short" })}` : "";
  return `<div class="popup-fresh">Data: fetched ${ago(f.fetchedAt)}${pub}</div>`;
}
function addr(c) {
  const known = (c.connectors_detail || []).some(rowKnown);
  const src = known ? "live OCPI feed — per-socket status" : `${c.country} register — no live status`;
  return `<div class="popup-addr">${esc(c.address)} · ${esc(c.country)}</div>${freshness(c)}<div class="sitenote">source: ${src}</div>`;
}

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

/* V2a — icon + name + kW + dots (pure) */
const v2a = (c) => `<div class="leaflet-popup-clone">${header(c, c._i)}${statusBadge(c)}
  <div class="conn-rows" style="margin-top:8px">${(c.connectors_detail || []).map((d) =>
    `<div class="crow">${icon(d.type)}<span class="ct">${TLABEL(d.type)}</span><span class="ckw">${d.kw ? d.kw + " kW" : ""}</span><span class="dots">${dots(d)}</span></div>`).join("")}</div>${addr(c)}</div>`;

/* V2b — icon + name + kW + dots + "n free" chip (explicit number for a11y) */
const v2b = (c) => `<div class="leaflet-popup-clone">${header(c, c._i)}${statusBadge(c)}
  <div class="conn-rows" style="margin-top:8px">${(c.connectors_detail || []).map((d) =>
    `<div class="crow">${icon(d.type)}<span class="ct">${TLABEL(d.type)}</span><span class="ckw">${d.kw ? d.kw + " kW" : ""}</span><span class="dots">${dots(d)}</span>${rowKnown(d) ? (d.available > 0 ? `<span class="chip chip-free">${d.available} free</span>` : `<span class="chip chip-none">0 free</span>`) : `<span class="chip chip-none">no status</span>`}</div>`).join("")}</div>${addr(c)}</div>`;

/* V2c — icon + name + "×n" + dots (count in text instead of one-dot-per-socket) */
const v2c = (c) => `<div class="leaflet-popup-clone">${header(c, c._i)}${statusBadge(c)}
  <div class="conn-rows" style="margin-top:8px">${(c.connectors_detail || []).map((d) =>
    `<div class="crow">${icon(d.type)}<span class="ct">${TLABEL(d.type)}</span><span class="cnt">×${d.n}</span><span class="ckw">${d.kw ? d.kw + " kW" : ""}</span><span class="dots">${dots(d)}</span></div>`).join("")}</div>${addr(c)}</div>`;

const VARIANTS = [
  { name: "V2a · Icon + dots", desc: "The purest V2: pictogram, type, power, then one dot per socket. The icon carries the type identity; the dots carry the state.", fn: v2a },
  { name: "V2b · Icon + dots + free chip", desc: "Adds the explicit free-count chip next to the dots — the dots are decorative, the number is authoritative (better for screen readers and glancing).", fn: v2b },
  { name: "V2c · Icon + ×n + dots", desc: "Count moved into text (×6), dots stay. Slightly tighter when a row has 16 sockets — the “+4” case — and reads faster than counting dots.", fn: v2c },
];

(async () => {
  const res = await fetch("api/chargers", { cache: "no-store" });
  const all = await res.json();
  let fresh = {};
  try {
    const st = await (await fetch("api/status", { cache: "no-store" })).json();
    for (const [k, v] of Object.entries(st.sources || {})) fresh[k] = v;
  } catch {}
  window.__fresh = fresh;

  // inventory for the tracking table
  const byType = {}, byTypeCc = {};
  for (const c of all) for (const d of c.connectors_detail || []) {
    const t = String(d.type).trim();
    byType[t] = (byType[t] || 0) + d.n;
    const k = t + " / " + c.country;
    byTypeCc[k] = (byTypeCc[k] || 0) + d.n;
  }
  const NAMES = { ccs2:"CCS2", chademo:"CHAdeMO", mcs:"MCS (1 MW)", type2:"Type 2", type1:"Type 1", "unspecified":"(bug: untrimmed)", "domestic_f":"Domestic F" };
  const order = ["ccs2","chademo","type2","mcs","type1","domestic_f","unspecified"];
  const cells = order.map((t) => {
    const n = byType[t] || 0;
    const ccs = Object.entries(byTypeCc).filter(([k]) => k.startsWith(t + " ")).sort((a,b)=>b[1]-a[1]).map(([k])=>k.split("/ ")[1]).join(" · ");
    return `<div class="pcard"><div class="big">${icon(t)}${t === "unspecified" ? "" : ""}</div><div class="nm">${NAMES[t] || esc(t)}</div><div class="ct">${n ? n.toLocaleString() + " sockets" : "0 (fallback)"}</div>${n ? `<div class="ccs">${ccs}</div>` : ""}</div>`;
  });
  document.getElementById("pgrid").innerHTML = cells.join("");

  const byName = (frag) => all.find((c) => c.name && c.name.includes(frag) && (c.connectors_detail || []).length);
  const samples = [
    byName("Markham Moor"),
    all.find((c) => c.status === "charging" && (c.connectors_detail || []).some((d) => d.available === 0) && (c.connectors_detail || []).length),
    all.find((c) => c.cpo === "fastned" && (c.connectors_detail || []).length >= 2),
    all.find((c) => c.country === "DE" && (c.connectors_detail || []).length >= 2),
    all.find((c) => c.country === "SE" && (c.connectors_detail || []).length >= 2),
  ].filter(Boolean);
  samples.forEach((c, i) => (c._i = i + 1));

  document.getElementById("grid").innerHTML = VARIANTS.map((v) =>
    `<div class="var"><h2>${v.name}</h2><div class="vdesc">${v.desc}</div>${samples.map((c) => v.fn(c)).join("")}</div>`
  ).join("");
})();
