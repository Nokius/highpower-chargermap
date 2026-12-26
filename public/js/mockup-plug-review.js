// Redesigned plug pictograms (16-unit viewBox). Bold for 14 px:
// the silhouette carries the identity, the pins are large enough to survive.
const NEW = {
  type2: {
    name: "Type 2", note: "circle + two big pins + the hook — no DC pin",
    svg: `<svg viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="6.6" r="5" fill="none" stroke="currentColor" stroke-width="1.8"/>
      <circle cx="5.7" cy="5.2" r="1.35" fill="currentColor"/>
      <circle cx="10.3" cy="5.2" r="1.35" fill="currentColor"/>
      <path d="M4.6 9.6 Q8 13.4 11.4 9.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
    </svg>`
  },
  ccs2: {
    name: "CCS2", note: "Type 2 face + the big DC pin under the circle — the stub is the tell",
    svg: `<svg viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="5.4" r="4.4" fill="none" stroke="currentColor" stroke-width="1.8"/>
      <circle cx="6" cy="4.2" r="1.25" fill="currentColor"/>
      <circle cx="10" cy="4.2" r="1.25" fill="currentColor"/>
      <path d="M6.7 9.6 L6.7 11.6 M9.3 9.6 L9.3 11.6" stroke="currentColor" stroke-width="1.6"/>
      <circle cx="8" cy="13.4" r="2.4" fill="currentColor"/>
    </svg>`
  },
  chademo: {
    name: "CHAdeMO", note: "plain circle, five pins — two big on top, three small below",
    svg: `<svg viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.4" fill="none" stroke="currentColor" stroke-width="1.8"/>
      <circle cx="5.5" cy="5.6" r="1.5" fill="currentColor"/>
      <circle cx="10.5" cy="5.6" r="1.5" fill="currentColor"/>
      <circle cx="4.4" cy="10.4" r="1.05" fill="currentColor"/>
      <circle cx="8" cy="11.6" r="1.05" fill="currentColor"/>
      <circle cx="11.6" cy="10.4" r="1.05" fill="currentColor"/>
    </svg>`
  },
  mcs: {
    name: "MCS 1 MW", note: "hexagon — a different silhouette, plus three heavy bars",
    svg: `<svg viewBox="0 0 16 16" aria-hidden="true">
      <path d="M8 1.8 L13.4 4.7 V11.3 L8 14.2 L2.6 11.3 V4.7 Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
      <path d="M5.6 6 h4.8 M5.6 8 h4.8 M5.6 10 h4.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
    </svg>`
  },
  type1: {
    name: "Type 1", note: "square face, four pins in a square, ground bar",
    svg: `<svg viewBox="0 0 16 16" aria-hidden="true">
      <rect x="2.6" y="2.6" width="10.8" height="10.8" rx="3.2" fill="none" stroke="currentColor" stroke-width="1.8"/>
      <circle cx="5.9" cy="5.9" r="1.3" fill="currentColor"/>
      <circle cx="10.1" cy="5.9" r="1.3" fill="currentColor"/>
      <circle cx="5.9" cy="10.1" r="1.3" fill="currentColor"/>
      <circle cx="10.1" cy="10.1" r="1.3" fill="currentColor"/>
    </svg>`
  },
  unknown: {
    name: "Unknown / future", note: "dashed ring — deliberately shapeless, signals 'we don't know'",
    svg: `<svg viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="2.6 2.2"/>
    </svg>`
  },
};
const OLD = {
  type2: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="6.2" r="3.6" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="6.4" cy="5.6" r="0.9" fill="currentColor"/><circle cx="9.6" cy="5.6" r="0.9" fill="currentColor"/><path d="M5.4 9.2 Q8 12.6 10.6 9.2" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>`,
  ccs2: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="5.4" r="3.4" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="6.6" cy="4.9" r="0.8" fill="currentColor"/><circle cx="9.4" cy="4.9" r="0.8" fill="currentColor"/><path d="M5.6 8.2 Q8 10.8 10.4 8.2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><circle cx="8" cy="13" r="1.5" fill="currentColor"/></svg>`,
  chademo: `<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.4" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="5.6" cy="6" r="1.2" fill="currentColor"/><circle cx="10.4" cy="6" r="1.2" fill="currentColor"/><circle cx="4.8" cy="9.6" r="0.9" fill="currentColor"/><circle cx="8" cy="10.6" r="0.9" fill="currentColor"/><circle cx="11.2" cy="9.6" r="0.9" fill="currentColor"/></svg>`,
  mcs: `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6 L13.4 4.6 V11.4 L8 14.4 L2.6 11.4 V4.6 Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M5.4 6.4 h5.2 M5.4 8.4 h5.2 M5.4 10.4 h5.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`,
  type1: `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.6" y="2.6" width="10.8" height="10.8" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="5.8" cy="5.8" r="1" fill="currentColor"/><circle cx="10.2" cy="5.8" r="1" fill="currentColor"/><circle cx="5.8" cy="9.4" r="1" fill="currentColor"/><circle cx="10.2" cy="9.4" r="1" fill="currentColor"/><path d="M6.4 12 h3.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>`,
};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
const strip = (svg) => { const d = document.createElement("div"); d.innerHTML = svg; return d.firstChild; };

const ORDER = ["ccs2", "chademo", "type2", "mcs", "type1", "unknown"];
const LABEL = { ccs2:"CCS2", chademo:"CHAdeMO", type2:"Type 2", mcs:"MCS 1 MW", type1:"Type 1", unknown:"Unknown" };

document.getElementById("review").innerHTML = ORDER.map((t) => {
  const e = NEW[t];
  return `<div class="rcard">
    <div class="rhead">${e.name} <small>· ${LABEL[t]} sockets in data: see table</small></div>
    <div class="rpair"><div class="rpane">${e.svg}</div><div class="rpane dark">${e.svg}</div></div>
    <div class="rreal">${e.svg}<span class="ct" style="font-weight:600">${LABEL[t]}</span><span class="tag">real 14 px</span></div>
    <div class="rnote">${e.note}</div>
  </div>`;
}).join("");

// real-size rows with live data shape
const rows = [
  { t:"ccs2", label:"CCS2", kw:"400 kW", dots:"fffbbb", chip:`<span class="chip chip-free">3 free</span>` },
  { t:"chademo", label:"CHAdeMO", kw:"50 kW", dots:"ff", chip:`<span class="chip chip-free">2 free</span>` },
  { t:"mcs", label:"MCS 1 MW", kw:"1300 kW", dots:"u", chip:`<span class="chip chip-none">no status</span>` },
  { t:"type2", label:"Type 2", kw:"22 kW", dots:"fffff", chip:`<span class="chip chip-none">no status</span>` },
];
document.getElementById("ctxrows").innerHTML = rows.map((r) => {
  const ico = NEW[r.t].svg;
  const dots = [...r.dots].map((c) => `<span class="dt ${c}"></span>`).join("");
  return `<div class="crow">${ico}<span class="ct">${r.label}</span><span class="ckw">${r.kw}</span><span>${dots}</span>${r.chip}</div>`;
}).join("");

document.getElementById("oldrow").innerHTML = ORDER.map((t) =>
  `<div class="ocell">${OLD[t] || ""}<div>${LABEL[t]}</div></div>`
).join("");
