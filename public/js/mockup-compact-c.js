// Mockup C — dots where they fit, bar where they don't. Real data, real popup chrome.
const LABEL = { ccs2:"CCS2", chademo:"CHAdeMO", mcs:"MCS 1 MW", type2:"Type 2", type1:"Type 1" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const load = await (await fetch("api/chargers", { cache: "no-store" })).json();
const ALL = Array.isArray(load) ? load : load.chargers || load.data;
const total = (d) => (d||[]).reduce((s,x)=>s+x.n,0);

let TH = 8; // the one tunable: max sockets per row that still render as dots

function dots(d) { // the approved dot renderer, verbatim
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
function bar(d) { // above the ceiling: proportional bar, free count in words
  const {n, available:a=0, in_use:b=0, faulted:r=0} = d;
  const u = n-a-b-r;
  const seg = (c,k) => k ? `<i class="${c}" style="width:${(k/n*100).toFixed(1)}%"></i>` : "";
  const freeTxt = a>0 ? `<b>${a}</b> free` : `<b class="zero">0</b> free`;
  return `<span class="bar">${seg("f",a)}${seg("b",b)}${seg("r",r)}${seg("u",u)}</span><span class="free">${freeTxt}</span>`;
}
function row(d) {
  const label = `<span class="ct">${LABEL[d.type]||esc(d.type)}</span><span class="ckw">${d.kw?d.kw+" kW":""}</span>`;
  const swap = d.n > TH ? '<span class="swap">bar</span>' : "";
  return `<div class="crow">${label}${ d.n <= TH ? dots(d) : bar(d) }${swap}</div>`;
}

const pick = (pred) => ALL.find(pred);
const sites = [
  { get:()=>pick(c=>c.name?.includes("Banbridge")),               note:"Fastned · gb-fastned" },            // 16 CCS + 4 CHAdeMO: bar + dots
  { get:()=>pick(c=>c.name?.includes("MOTO Exeter")),             note:"Shell Recharge · gb-gridserve" },   // 44 + 12 + 2: all three, mixed
  { get:()=>pick(c=>c.name?.includes("Markham Vale")),            note:"E.ON · gb-gridserve" },             // 44 CCS, one row
  { get:()=>pick(c=>c.name?.includes("Circle K Järna")),          note:"Circle K · se-nobil" },             // CCS2 row of 6: flips with the threshold
  { get:()=>pick(c=>c.cpo==="ionity"&&c.provider==="de-bundesnetz"), note:"DE register — no live state" },   // 6 hollow dots; honesty case
];

const cards = document.getElementById("cards");
const stat = document.getElementById("stat");
function render() {
  document.getElementById("thlbl").textContent = TH;
  document.querySelectorAll("#steps button").forEach(b => b.classList.toggle("on", +b.dataset.th === TH));
  let dotsRows = 0, barRows = 0;
  cards.innerHTML = "";
  for (const s of sites) {
    const c = s.get();
    if (!c) continue;
    for (const d of c.connectors_detail) d.n <= TH ? dotsRows++ : barRows++;
    cards.insertAdjacentHTML("beforeend", `
      <div class="card">
        <div class="popup">
          <div class="popup-name">${esc(c.name)}</div>
          <div class="meta"><b>${esc(c.cpo)}</b> · ${esc(c.provider)} · ${total(c.connectors_detail)} sockets</div>
          ${c.connectors_detail.map(row).join("")}
          <div class="popup-fresh">Data: live from the current cache</div>
        </div>
      </div>`);
  }
  stat.innerHTML = `at ≤ ${TH}: <b>${dotsRows} rows stay dots</b>, ${barRows} rows become bars`;
}
document.getElementById("steps").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-th]");
  if (!b) return;
  TH = +b.dataset.th;
  render();
});
render();
