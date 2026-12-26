// Mockup D — dots with overflow chips. Real popups, real map.
// One dot per socket up to the ceiling; the rest becomes a +N chip in the
// colour of what the remaining sockets are (free / in use / broken / unknown).
// Dots + chips always sum to the row's total — nothing is lost, nothing new is drawn.
const LABEL = { ccs2:"CCS2", chademo:"CHAdeMO", mcs:"MCS 1 MW", type2:"Type 2", type1:"Type 1" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const total = (d) => (d||[]).reduce((s,x)=>s+x.n,0);

const [chargers, status] = await Promise.all([
  (await fetch("api/chargers", { cache: "no-store" })).json(),
  (await fetch("api/status",  { cache: "no-store" })).json(),
]);
const ALL = Array.isArray(chargers) ? chargers : chargers.chargers || chargers.data;
const pick = (pred) => ALL.find(pred);

let TH = 8; // max sockets per row that render as one dot each

function dots(d) {
  let out = "", cap = TH;
  const states = [];
  const push = (c, n) => { for (let i=0;i<n && cap>0;i++){ states.push(c); cap--; out += `<span class="dt ${c}"></span>`; } };
  push("f", d.available||0);
  push("b", d.in_use||0);
  push("r", d.faulted||0);
  push("u", (d.n||0) - (d.available||0) - (d.in_use||0) - (d.faulted||0));
  // overflow: group the sockets that did NOT get a dot, in the same order
  const a = d.available||0, b = d.in_use||0, r = d.faulted||0;
  const u = (d.n||0) - a - b - r;
  // per-state: how many of this state fit inside the first TH positions (same
  // greedy order as the dots above), the rest becomes a chip
  let pos = 0;
  const chips = [];
  for (const [c, n] of [["f",a],["b",b],["r",r],["u",u]]) {
    const taken = Math.max(0, Math.min(n, TH - pos));
    const left = n - taken;
    if (left > 0) chips.push(`<span class="oc ${c}" title="${c==="f"?"free":c==="b"?"in use":c==="r"?"broken / offline":"no state from source"}">+${left}</span>`);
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
      ${fresh(c)}
      <div class="popup-addr">${esc([c.address, c.postal_code, c.city, c.country].filter(Boolean).join(", "))}</div>
      ${c.source ? `<div class="popup-src">source: ${esc(c.source)}</div>` : ""}
    </div>`;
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
map.on("popupopen", (e) => {}); // D has no CSSOM step — chips are pure markup

const grid = document.getElementById("popups");
function render() {
  document.querySelectorAll("#steps button").forEach(b => b.classList.toggle("on", +b.dataset.th === TH));
  grid.innerHTML = "";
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
}
document.getElementById("steps").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-th]");
  if (!b) return;
  TH = +b.dataset.th;
  render();
  map.closePopup();
  for (const c of sites) map.eachLayer((l) => {
    if (l.getLatLng && l.getLatLng().lat === c.lat && l.getLatLng().lng === c.lon) l.setPopupContent(popupBody(c));
  });
});
render();
