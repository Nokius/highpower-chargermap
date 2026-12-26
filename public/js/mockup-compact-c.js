// Mockup C — dots where they fit, bar where they don't.
// Real popups on a real map (production markup + style.css), extracted into a
// grid below the map so each can be seen at full size.
const LABEL = { ccs2:"CCS2", chademo:"CHAdeMO", mcs:"MCS 1 MW", type2:"Type 2", type1:"Type 1" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const total = (d) => (d||[]).reduce((s,x)=>s+x.n,0);

const [chargers, status] = await Promise.all([
  (await fetch("api/chargers", { cache: "no-store" })).json(),
  (await fetch("api/status",  { cache: "no-store" })).json(),
]);
const ALL = Array.isArray(chargers) ? chargers : chargers.chargers || chargers.data;
const pick = (pred) => ALL.find(pred);

// ---- the C rule -------------------------------------------------------
let TH = 8; // max sockets per row that still render as one-dot-per-socket

function dots(d) {
  let out = "";
  for (let i=0;i<d.n;i++){
    let c="u";
    if (i < (d.available||0)) c="f";
    else if (i < (d.available||0)+(d.in_use||0)) c="b";
    else if (i < (d.available||0)+(d.in_use||0)+(d.faulted||0)) c="r";
    out += `<span class="dt ${c}"></span>`;
  }
  return `<span class="dots">${out}</span>`;
}
// CSP has no unsafe-inline for style-src, so the segment widths are carried
// in data-w and applied via the CSSOM (.style.width) after the popup is in
// the DOM — a style="" attribute would be stripped by the policy.
function bar(d) {
  const {n, available:a=0, in_use:b=0, faulted:r=0} = d;
  const u = n-a-b-r;
  const seg = (c,k) => k ? `<i class="seg ${c}" data-w="${(k/n*100).toFixed(3)}"></i>` : "";
  const freeTxt = a>0 ? `<b>${a}</b>&nbsp;free` : `<b class="zero">0 free</b>`;
  return `<span class="bar" title="${a} free · ${b} in use · ${r} broken · ${u} unknown">${seg("f",a)}${seg("b",b)}${seg("r",r)}${seg("u",u)}</span><span class="free">${freeTxt}</span>`;
}
// CSP-safe: set the bar widths through the CSSOM, never a style attribute.
function finalizeBars(root) {
  root.querySelectorAll(".bar .seg[data-w]").forEach(i => { i.style.width = i.dataset.w + "%"; });
}
const row = (d) =>
  `<div class="crow"><span class="ct">${LABEL[d.type]||esc(d.type)}</span><span class="ckw">${d.kw?d.kw+" kW":""}</span>${ d.n <= TH ? dots(d) : bar(d) }</div>`;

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
// the production popup body (same order and classes as app.js popupHtml)
function popupBody(c) {
  const logo = (window.CPO_LOGOS||{})[String(c.cpo).toLowerCase()]?.file
    ? `<img class="cpo-logo" width="22" height="22" alt="" src="/${window.CPO_LOGOS[String(c.cpo).toLowerCase()].file}">`
    : `<span class="cpo-logo-fallback" style="width:22px;height:22px;font-size:10px">${esc((c.cpo||"?")[0].toUpperCase())}</span>`;
  return `
    <div class="popup">
      <div class="popup-name">${esc(c.name)}</div>
      <div class="popup-cpo">${logo} <span class="cpo-name">${esc((window.CPO_LOGOS||{})[String(c.cpo).toLowerCase()]?.display || c.cpo)}</span></div>
      ${c.connectors_detail.map(row).join("")}
      ${fresh(c)}
      <div class="popup-addr">${esc([c.address, c.postal_code, c.city, c.country].filter(Boolean).join(", "))}</div>
      ${c.source ? `<div class="popup-src">source: ${esc(c.source)}</div>` : ""}
    </div>`;
}

// ---- the five real sites ---------------------------------------------
const sites = [
  pick(c=>c.name?.includes("Banbridge")),              // 16 CCS + 4 CHAdeMO
  pick(c=>c.name?.includes("MOTO Exeter")),            // 44 + 12 + 2
  pick(c=>c.name?.includes("Markham Vale")),           // 44 CCS
  pick(c=>c.name?.includes("Circle K Järna")),         // 6 + 1 → flips at TH 6
  pick(c=>c.cpo==="ionity" && c.provider==="de-bundesnetz"), // DE register: no live state
].filter(Boolean);

// ---- live map with real markers ---------------------------------------
const map = L.map("map").setView([51.5, 5], 4);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 18, attribution: "© OpenStreetMap contributors",
}).addTo(map);
const bounds = [];
for (const c of sites) {
  // circle markers (no default-icon image request to trip the CSP)
  L.circleMarker([c.lat, c.lon], { radius: 7, color: "#4d96e8", weight: 2, fillColor: "#161d26", fillOpacity: 1 }).addTo(map).bindPopup(popupBody(c), { maxWidth: 320 });
  bounds.push([c.lat, c.lon]);
}
map.fitBounds(bounds, { padding: [30, 30] });

// ---- the same popups, extracted into a grid at full size ---------------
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
  finalizeBars(grid);
}
document.getElementById("steps").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-th]");
  if (!b) return;
  TH = +b.dataset.th;
  render();
  // keep the map popups in sync
  map.closePopup();
  for (const c of sites) map.eachLayer((l) => {
    if (l.getLatLng && l.getLatLng().lat === c.lat && l.getLatLng().lng === c.lon) l.setPopupContent(popupBody(c));
  });
});
// apply the CSP-safe bar widths once the map popups are in the DOM
map.on("popupopen", (e) => finalizeBars(e.popup.getElement()));
render();
