// Mockup E — the state is the SHAPE, colour is a bonus. 6-dot ceiling.
// free = full dot, in use = half-moon, broken = cross, no state = ring.
// Distinct in pure grayscale (verify with the toggle), so it reads for
// colour-blind users the way it reads for everyone else. The +N overflow
// chip carries the same tiny glyph, so the state survives past the cap.
const LABEL = { ccs2:"CCS2", chademo:"CHAdeMO", mcs:"MCS 1 MW", type2:"Type 2", type1:"Type 1" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const total = (d) => (d||[]).reduce((s,x)=>s+x.n,0);

const G = {
  f: `<svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="4.4" fill="#40c057"/></svg>`,
  b: `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M5 0.6 A 4.4 4.4 0 0 0 5 9.4 Z" fill="#4d96e8" stroke="#4d96e8" stroke-width="1"/></svg>`,
  r: `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 2 L8 8 M8 2 L2 8" stroke="#c92a2a" stroke-width="1.9" stroke-linecap="round"/></svg>`,
  u: `<svg viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="3.5" fill="none" stroke="#8a95a1" stroke-width="1.6"/></svg>`,
};
const NAME = { f:"free", b:"in use", r:"broken or offline", u:"no state from this source" };
// one shared legend, reused in the popup and the persistent UI legend
const LEGEND = [["f","free"],["b","in use"],["r","broken"],["u","no data"]]
  .map(([k,w]) => `<span class="lg"><span class="g ${k}">${G[k]}</span>${w}</span>`).join("");

const [chargers, status] = await Promise.all([
  (await fetch("api/chargers", { cache: "no-store" })).json(),
  (await fetch("api/status",  { cache: "no-store" })).json(),
]);
const ALL = Array.isArray(chargers) ? chargers : chargers.chargers || chargers.data;
const pick = (pred) => ALL.find(pred);

const TH = 6; // hard cap, per the design decision

function dots(d) {
  const a = d.available||0, b = d.in_use||0, r = d.faulted||0;
  const u = (d.n||0) - a - b - r;
  let out = "", pos = 0;
  const chips = [];
  for (const [c, n] of [["f",a],["b",b],["r",r],["u",u]]) {
    const taken = Math.max(0, Math.min(n, TH - pos));
    for (let i=0;i<taken;i++) out += `<span class="g ${c}" title="${NAME[c]}">${G[c]}</span>`;
    const left = n - taken;
    if (left > 0) chips.push(`<span class="oc ${c}" title="${NAME[c]}: ${left} more"><span class="g ${c}">${G[c]}</span>+${left}</span>`);
    pos += n;
  }
  return `<span class="dots">${out}</span>` + (chips.length ? `<span class="ovf">${chips.join("")}</span>` : "");
}
const row = (d) =>
  `<div class="crow"><span class="ct">${LABEL[d.type]||esc(d.type)}</span><span class="ckw">${d.kw?d.kw+" kW":""}</span>${dots(d)}</div>`;

const ago = (iso) => {
  if (!iso) return null;
  const s = Math.max(0,(Date.now()-new Date(iso).getTime())/1000);
  if (s < 90) return "just now";
  if (s < 3600) return Math.round(s/60)+" min ago";
  if (s < 86400) return Math.round(s/3600)+" h ago";
  return Math.round(s/86400)+" d ago";
};
function fresh(c) {
  const src = (status?.sources||{})[c.provider];
  if (!src?.fetchedAt) return "";
  const pub = src.publishedAt ? ` · publisher ${new Date(src.publishedAt).toLocaleDateString(undefined,{day:"numeric",month:"short"})}` : "";
  return `<div class="popup-fresh">Data: fetched ${ago(src.fetchedAt)}${pub}</div>`;
}
function popupBody(c) {
  const key = String(c.cpo).toLowerCase();
  const logo = (window.CPO_LOGOS||{})[key]?.file
    ? `<img class="cpo-logo" width="22" height="22" alt="" src="/${window.CPO_LOGOS[key].file}">`
    : `<span class="cpo-logo-fallback" style="width:22px;height:22px;font-size:10px">${esc((c.cpo||"?")[0].toUpperCase())}</span>`;
  return `
    <div class="popup">
      <div class="popup-name">${esc(c.name)}</div>
      <div class="popup-cpo">${logo} <span class="cpo-name">${esc((window.CPO_LOGOS||{})[key]?.display || c.cpo)}</span></div>
      ${c.connectors_detail.map(row).join("")}
      ${c.connectors_detail.length ? `<div class="popup-legend">${LEGEND}</div>` : ""}
      ${fresh(c)}
      <div class="popup-addr">${esc([c.address, c.postal_code, c.city, c.country].filter(Boolean).join(", "))}</div>
      ${c.source ? `<div class="popup-src">source: ${esc(c.source)}</div>` : ""}
    </div>`;
}

// header legend glyphs (same G object the popups use)
for (const k of ["f","b","r","u"]) {
  const el = document.getElementById("lg-" + k);
  if (el) el.innerHTML = G[k];
}

const sites = [
  pick(c=>c.name?.includes("Banbridge")),              // 16 CCS (0f/12b/4r) + 4 CHAdeMO
  pick(c=>c.name?.includes("MOTO Exeter")),            // 44f+2b / 12f / 2f
  pick(c=>c.name?.includes("Markham Vale")),           // 44f
  pick(c=>c.name?.includes("Circle K Järna")),         // 6u + 1u
  pick(c=>c.cpo==="ionity" && c.provider==="de-bundesnetz"), // no live state
].filter(Boolean);

const map = L.map("map").setView([51.5, 5], 4);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 18, attribution: "© OpenStreetMap contributors",
}).addTo(map);
const bounds = [];
for (const c of sites) {
  L.circleMarker([c.lat, c.lon], { radius: 7, color: "#4d96e8", weight: 2, fillColor: "#161d26", fillOpacity: 1 }).addTo(map).bindPopup(popupBody(c), { maxWidth: 320 });
  bounds.push([c.lat, c.lon]);
}
map.fitBounds(bounds, { padding: [30, 30] });

const grid = document.getElementById("popups");
for (const c of sites) {
  grid.insertAdjacentHTML("beforeend", `
    <div>
      <div class="leaflet-popup">
        <div class="leaflet-popup-content-wrapper">
          <div class="leaflet-popup-content">${popupBody(c)}</div>
        </div>
      </div>
      <div class="pcap">${total(c.connectors_detail)} sockets · ${esc(c.provider)}</div>
    </div>`);
}
document.getElementById("gray").addEventListener("change", (e) =>
  document.body.classList.toggle("gray", e.target.checked));
