// MOCKUP — TWO V2 options, redesigned pictograms, same 5 live sites.
const PLUG_ICONS = {
  "type2": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="6.6" r="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="5.7" cy="5.2" r="1.35" fill="currentColor"/><circle cx="10.3" cy="5.2" r="1.35" fill="currentColor"/><path d="M4.6 9.6 Q8 13.4 11.4 9.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>`,
  "ccs2": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.4" r="4.4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="6" cy="4.2" r="1.25" fill="currentColor"/><circle cx="10" cy="4.2" r="1.25" fill="currentColor"/><path d="M6.7 9.6 L6.7 11.6 M9.3 9.6 L9.3 11.6" stroke="currentColor" stroke-width="1.6"/><circle cx="8" cy="13.4" r="2.4" fill="currentColor"/></svg>`,
  "chademo": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="5.5" cy="5.6" r="1.5" fill="currentColor"/><circle cx="10.5" cy="5.6" r="1.5" fill="currentColor"/><circle cx="4.4" cy="10.4" r="1.05" fill="currentColor"/><circle cx="8" cy="11.6" r="1.05" fill="currentColor"/><circle cx="11.6" cy="10.4" r="1.05" fill="currentColor"/></svg>`,
  "mcs": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8 L13.4 4.7 V11.3 L8 14.2 L2.6 11.3 V4.7 Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M5.6 6 h4.8 M5.6 8 h4.8 M5.6 10 h4.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>`,
  "type1": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><rect x="2.6" y="2.6" width="10.8" height="10.8" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="5.9" cy="5.9" r="1.3" fill="currentColor"/><circle cx="10.1" cy="5.9" r="1.3" fill="currentColor"/><circle cx="5.9" cy="10.1" r="1.3" fill="currentColor"/><circle cx="10.1" cy="10.1" r="1.3" fill="currentColor"/></svg>`,
  "_fallback": `<svg class="plug-ico" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="2.6 2.2"/></svg>`,
};
const icon = (t) => PLUG_ICONS[t] || PLUG_ICONS._fallback;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const TLABEL = { ccs2:"CCS2", chademo:"CHAdeMO", mcs:"MCS 1 MW", type2:"Type 2", type1:"Type 1", domestic_f:"Dom. F" };
const rowKnown = (d) => (d.status_known || 0) > 0;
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
  const src = known ? "live OCPI feed — per-socket status" : c.country + " register — no live status";
  return `<div class="popup-addr">${esc(c.address)} · ${esc(c.country)}</div>${freshness(c)}<div class="sitenote">source: ${src}</div>`;
}
function dots(d) {
  const known = rowKnown(d);
  const marked = known ? (d.status_known || 0) : 0;
  const out = [];
  for (let i = 0; i < d.n; i++) {
    if (!known || i >= marked) out.push(`<span class="dt u" title="no live status"></span>`);
    else if (i < (d.available || 0)) out.push(`<span class="dt f" title="free"></span>`);
    else out.push(`<span class="dt b" title="in use"></span>`);
  }
  if (d.n > 12) out.push(`<span class="dtmore">+${d.n - 12}</span>`);
  return out.join("");
}

/* OPTION A — icon · type · kW · dots (nothing else) */
const optA = (c) => `<div class="leaflet-popup-clone">${header(c, c._i)}${statusBadge(c)}
  <div class="conn-rows" style="margin-top:8px">${(c.connectors_detail || []).map((d) =>
    `<div class="crow">${icon(d.type)}<span class="ct">${TLABEL[d.type] || esc(d.type)}</span><span class="ckw">${d.kw ? d.kw + " kW" : ""}</span><span class="dots">${dots(d)}</span></div>`).join("")}</div>${addr(c)}</div>`;

/* OPTION B — icon · type · kW · dots · explicit "n free" chip */
const optB = (c) => `<div class="leaflet-popup-clone">${header(c, c._i)}${statusBadge(c)}
  <div class="conn-rows" style="margin-top:8px">${(c.connectors_detail || []).map((d) =>
    `<div class="crow">${icon(d.type)}<span class="ct">${TLABEL[d.type] || esc(d.type)}</span><span class="ckw">${d.kw ? d.kw + " kW" : ""}</span><span class="dots">${dots(d)}</span>${rowKnown(d) ? (d.available > 0 ? `<span class="chip chip-free">${d.available} free</span>` : `<span class="chip chip-none">0 free</span>`) : `<span class="chip chip-none">no status</span>`}</div>`).join("")}</div>${addr(c)}</div>`;

const OPTIONS = [
  { name: "Option A · Dots only", desc: "Minimal: pictogram, type, power, dots. The dots alone answer 'how free?'. Quietest popup; the count is read off the dots.", fn: optA },
  { name: "Option B · Dots + free chip", desc: "Same rows plus an explicit 'n free' chip — the number is authoritative, the dots are the picture. Better for screen readers and quick glancing.", fn: optB },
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

  const byName = (frag) => all.find((c) => c.name && c.name.includes(frag) && (c.connectors_detail || []).length);
  const samples = [
    byName("Markham Moor"),
    all.find((c) => c.status === "charging" && (c.connectors_detail || []).some((d) => d.available === 0) && (c.connectors_detail || []).length),
    all.find((c) => c.cpo === "fastned" && (c.connectors_detail || []).length >= 2),
    all.find((c) => c.country === "DE" && (c.connectors_detail || []).length >= 2),
    all.find((c) => c.country === "SE" && (c.connectors_detail || []).length >= 2),
  ].filter(Boolean);
  samples.forEach((c, i) => (c._i = i + 1));

  document.getElementById("grid").innerHTML = OPTIONS.map((v) =>
    `<div class="var"><h2>${v.name}</h2><div class="vdesc">${v.desc}</div>${samples.map((c) => v.fn(c)).join("")}</div>`
  ).join("");
})();
