// MOCKUP — S2 connector detail in the map popup. 4 layout variants,
// same 5 real sites per column (fetched live). Read-only preview.
const TYPE_LABEL = { ccs2:"CCS2", chademo:"CHAdeMO", mcs:"MCS 1 MW", type2:"Type 2", type1:"Type 1", domestic_f:"Dom. F" };
const PLUG_GLYPH = { ccs2:"⌗", chademo:"⚡", mcs:"🛠", type2:"◉", type1:"◙", domestic_f:"⌂" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const tlabel = (t) => TYPE_LABEL[t] || esc(t);

// status_known: OCPI rows leave it undefined (every socket is live); NOBIL
// sets 0..n (the register only marks some sockets). So "known" is:
//   undefined -> true (all sockets carry a state)
//   0         -> false (nothing marked)
//   n > 0     -> partially known (n marked, the rest unreported)
const rowKnown = (d) => (d.status_known == null) ? true : d.status_known > 0;
const hasLiveStatus = (c) => (c.connectors_detail || []).some(rowKnown);
const siteFree = (c) => (c.connectors_detail || []).reduce((a, d) => a + (rowKnown(d) ? (d.available || 0) : 0), 0);
const rowUnknown = (d) => rowKnown(d) ? Math.max(0, d.n - (d.status_known ?? d.n)) : d.n;

function header(c, i) {
  return `<span class="sidx">${i}</span><div class="popup-name">${esc(c.name)}</div>
    <div class="popup-cpo"><span class="cpo-badge">${esc((c.cpo || "?").slice(0, 2).toUpperCase())}</span>${esc(c.cpo)} · ${esc(c.country)}</div>
    <div class="popup-kw">${c.max_kw} kW${(c.connectors_detail || []).length ? ` · ${siteFree(c) > 0 || hasLiveStatus(c) ? siteFree(c) + " free now" : ""}` : ""}</div>`;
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
  const got = ago(f.fetchedAt);
  const pub = f.publishedAt
    ? ` · publisher updated ${new Date(f.publishedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`
    : "";
  return `<div class="popup-fresh" title="When this source was last fetched${f.publishedAt ? " and when the publisher last updated it" : ""}">Data: fetched ${got}${pub}</div>`;
}
function addr(c) {
  return `<div class="popup-addr">${esc(c.address)} · ${esc(c.country)}</div>${freshness(c)}`;
}
function note(c) {
  if (!hasLiveStatus(c)) return `<div class="sitenote">source: ${esc(c.country)} register — no live status</div>`;
  const sk = (c.connectors_detail || []).reduce((a, d) => a + (d.status_known || 0), 0);
  const n = (c.connectors_detail || []).reduce((a, d) => a + d.n, 0);
  const anyKnown = (c.connectors_detail || []).some(rowKnown);
  if (!anyKnown) return `<div class="sitenote">source: national register — sockets listed, live state not published</div>`;
  return `<div class="sitenote">source: ${c.n_evse_status != null ? "national register — " + c.n_evse_status + " of " + n + " sockets report a state" : "live OCPI feed — per-socket status"}</div>`;
}

/* ---------- V1 — rows (type · qty · kW · free chip) ---------- */
function v1(c) {
  const rows = (c.connectors_detail || []).map((d) => {
    const free = rowKnown(d)
      ? (d.available > 0 ? `<span class="chip chip-free">${d.available} free</span>` : `<span class="chip chip-none">0 free</span>`)
      : `<span class="chip chip-none">no status</span>`;
    return `<div class="crow"><span class="ct">${PLUG_GLYPH[d.type] || "•"} ${tlabel(d.type)}</span><span class="cn">×${d.n}</span><span class="ckw">${d.kw ? d.kw + " kW" : ""}</span><span class="sp"></span>${free}</div>`;
  }).join("");
  return `<div class="leaflet-popup-clone">${header(c, c._i)}${statusBadge(c)}<div class="conn-rows">${rows}</div>${addr(c)}${note(c)}</div>`;
}

/* ---------- V2 — compact dots (one per socket, free/busy/unknown) ---------- */
function v2(c) {
  const rows = (c.connectors_detail || []).map((d) => {
    const dots = [];
    const known = rowKnown(d);
    const marked = known ? (d.status_known ?? d.n) : 0;
    for (let i = 0; i < d.n; i++) {
      if (!known || i >= marked) dots.push(`<span class="dt u" title="no live status"></span>`);
      else if (i < (d.available || 0)) dots.push(`<span class="dt f" title="free"></span>`);
      else dots.push(`<span class="dt b" title="in use"></span>`);
    }
    const more = d.n > 12 ? `<span class="dtmore">+${d.n - 12}</span>` : "";
    return `<div class="crow"><span class="ct">${tlabel(d.type)}</span><span class="ckw">${d.kw ? d.kw + " kW" : ""}</span><span class="dots">${dots.join("")}${more}</span></div>`;
  }).join("");
  const free = siteFree(c);
  return `<div class="leaflet-popup-clone">${header(c, c._i)}${statusBadge(c)}<div class="conn-rows" style="margin-top:8px">${rows}</div>${addr(c)}${note(c)}</div>`;
}

/* ---------- V3 — pills (type kW — free/total) ---------- */
function v3(c) {
  const pills = (c.connectors_detail || []).map((d) => {
    const right = !rowKnown(d)
      ? `<span class="pna">no status</span>`
      : `<span class="pfree">${d.available || 0}</span>/${d.n} free${(d.status_known != null && d.status_known < d.n) ? ` (${d.status_known} reported)` : ""}`;
    return `<span class="pill">${tlabel(d.type)} · ${d.kw ? d.kw + " kW" : ""}${d.n > 1 ? ` ×${d.n}` : ""}<span class="psep">—</span>${right}</span>`;
  }).join("");
  return `<div class="leaflet-popup-clone">${header(c, c._i)}${statusBadge(c)}<div class="pills">${pills}</div>${addr(c)}${note(c)}</div>`;
}

/* ---------- V4 — stacked bars (free / busy / unknown per type) ---------- */
function v4(c) {
  const rows = (c.connectors_detail || []).map((d) => {
    const known = rowKnown(d);
    const marked = known ? (d.status_known ?? d.n) : 0;
    let right, track;
    if (!known) {
      right = `<span class="bna">no live status</span>`;
      track = `<div class="btrack"><span class="bunk" style="width:100%"></span></div>`;
    } else {
      const freePct = Math.round(((d.available || 0) / d.n) * 100);
      const busyPct = Math.round(((marked - (d.available || 0)) / d.n) * 100);
      const unkPct = 100 - freePct - busyPct;
      right = `<span class="bfree-n">${d.available || 0}/${d.n} free</span>`;
      track = `<div class="btrack"><span class="bfree" style="width:${freePct}%"></span><span class="bbusy" style="width:${busyPct}%"></span>${unkPct ? `<span class="bunk" style="width:${unkPct}%"></span>` : ""}</div>`;
    }
    return `<div class="brow"><span class="blab">${tlabel(d.type)} ×${d.n}</span><span class="bkw">${d.kw ? d.kw + " kW" : ""}</span>${track}${right}</div>`;
  }).join("");
  return `<div class="leaflet-popup-clone">${header(c, c._i)}${statusBadge(c)}<div class="bars">${rows}</div>${addr(c)}${note(c)}</div>`;
}

const VARIANTS = [
  { id: "V1", name: "V1 · Rows", desc: "One row per connector type: glyph, type, count, power, and a free-count chip. Closest to today's popup grammar (a line of text) — easiest to read at a glance, and the fallback (—) is unambiguous.", fn: v1 },
  { id: "V2", name: "V2 · Dots", desc: "One dot per socket, coloured free/in-use/unreported. The most honest picture (you literally see 3 of 6 free) and it scales: 2 dots for a small site, 12 + “+4” for a depot. Denser to read than rows.", fn: v2 },
  { id: "V3", name: "V3 · Pills", desc: "Chip per type bundling type + power + free/total, e.g. “CCS2 · 400 kW — 3/6 free”. Wraps to multiple lines at 400 kW + CHAdeMO + Type 2; compact when one type dominates. Feels like a spec sheet.", fn: v3 },
  { id: "V4", name: "V4 · Bars", desc: "A small stacked bar per type (green = free, blue = in use, hatched = unknown). Best for the “at a glance how full is this site” question and for multi-socket depots; needs the most CSS of the four.", fn: v4 },
];

(async () => {
  const res = await fetch("api/chargers", { cache: "no-store" });
  const all = await res.json();
  // Freshness per provider (the data-sources page reads the same endpoint).
  let fresh = {};
  try {
    const st = await (await fetch("api/status", { cache: "no-store" })).json();
    for (const [k, v] of Object.entries(st.sources || {})) fresh[k] = v;
  } catch { /* offline preview — freshness line simply stays empty */ }
  window.__fresh = fresh;
  const byName = (frag) => all.find((c) => c.name && c.name.includes(frag) && (c.connectors_detail || []).length);
  const samples = [
    byName("Markham Moor"),                       // 1: mixed, two speeds, partial free
    all.find((c) => c.status === "charging" && (c.connectors_detail || []).some((d) => d.available === 0) && (c.connectors_detail || []).length), // 2: fully occupied
    all.find((c) => c.cpo === "fastned" && (c.connectors_detail || []).length >= 2), // 3: two speeds mostly free
    all.find((c) => c.country === "DE" && (c.connectors_detail || []).length >= 2),  // 4: register, no live status
    all.find((c) => c.country === "SE" && (c.connectors_detail || []).length >= 2),  // 5: NOBIL register
  ].filter(Boolean);
  samples.forEach((c, i) => (c._i = i + 1));

  const grid = document.getElementById("grid");
  grid.innerHTML = VARIANTS.map((v) =>
    `<div class="var"><h2>${v.name}</h2><div class="vdesc">${v.desc}</div>${samples.map((c) => v.fn(c)).join("")}</div>`
  ).join("");
})();
