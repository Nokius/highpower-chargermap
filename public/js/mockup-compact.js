// S2 mockup — compacting big socket counts.
// Real data from the live cache; three candidate treatments vs. the current one.
const LABEL = { ccs2:"CCS2", chademo:"CHAdeMO", mcs:"MCS 1 MW", type2:"Type 2", type1:"Type 1" };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const load = await (await fetch("api/chargers", { cache: "no-store" })).json();
const ALL = Array.isArray(load) ? load : load.chargers || load.data;
const total = (d) => (d||[]).reduce((s,x)=>s+x.n,0);

// The four renderings of one connector row.
function dots(d, cap = 12) { // what ships today
  let out = "";
  const n = Math.min(d.n, cap);
  for (let i=0;i<n;i++){
    let c="u";
    if (i < (d.available||0)) c="f";
    else if (i < (d.available||0)+(d.in_use||0)) c="b";
    else if (i < (d.available||0)+(d.in_use||0)+(d.faulted||0)) c="r";
    out += `<span class="dt ${c}"></span>`;
  }
  if (d.n > cap) out += `<span class="dtmore">+${d.n-cap}</span>`;
  return `<span class="dots">${out}</span>`;
}
function bar(d){ // option A: proportional bar
  const {n, available:a=0, in_use:b=0, faulted:r=0} = d;
  const u = n-a-b-r;
  const seg = (c, k) => k ? `<i class="${c}" style="width:${(k/n*100).toFixed(1)}%"></i>` : "";
  const freeTxt = a>0 ? `<b>${a}</b> free` : (n>0 ? "0 free" : "—");
  return `<span class="bar">${seg("f",a)}${seg("b",b)}${seg("r",r)}${seg("u",u)}</span><span class="free">${freeTxt}</span>`;
}
function chips(d){ // option B: free count + state chips
  const {n, available:a=0, in_use:b=0, faulted:r=0} = d;
  const u = n-a-b-r;
  const big = a>0 ? `<span class="big">${a} free</span>` : `<span class="big zero">0 free</span>`;
  const parts = [b>0?`<span class="chip bk">${b} busy</span>`:"", r>0?`<span class="chip rk">${r} broken</span>`:"", u>0?`<span class="chip uk">${u} ?</span>`:""].join("");
  return `<span class="nb">${big}${parts}</span>`;
}
function row(d, mode){
  const label = `<span class="ct">${LABEL[d.type]||esc(d.type)}</span><span class="ckw">${d.kw?d.kw+" kW":""}</span>`;
  if (mode==="a")  return `<div class="crow">${label}${bar(d)}</div>`;
  if (mode==="b")  return `<div class="crow">${label}${chips(d)}</div>`;
  if (mode==="c")  return `<div class="crow">${label}${ d.n<=8 ? dots(d) : bar(d) }</div>`;
  return `<div class="crow">${label}${dots(d)}</div>`; // today
}

const pick = (pred) => ALL.find(pred);
const sites = [
  { name:"Banbridge The Boulevard", cpo:"Fastned",        get:()=>pick(c=>c.name?.includes("Banbridge")) },
  { name:"Markham Vale Forecourt",  cpo:"E.ON",           get:()=>pick(c=>c.name?.includes("Markham Vale")) },
  { name:"EH MOTO Exeter",          cpo:"Shell Recharge", get:()=>pick(c=>c.name?.includes("MOTO Exeter")) },
];
// a small site for contrast (2-4 sockets) so the hybrid's dot-branch is visible
const small = ALL.filter(c=>{const t=total(c.connectors_detail);return t>=2&&t<=4&&c.country==="GB";})[0];
if (small) sites.push({ name:small.name, cpo:small.cpo, get:()=>small });

const cards = document.getElementById("cards");
for (const s of sites) {
  const c = s.get();
  if (!c) continue;
  const rows = c.connectors_detail;
  const mk = (mode, tag, lbl) =>
    `<div class="opt"><span class="tag ${mode==="today"?"":mode}">${tag}</span><span class="lbl">${lbl}</span></div>` +
    rows.map(d=>row(d,mode)).join("");
  cards.insertAdjacentHTML("beforeend", `
    <div class="card">
      <div class="site">${esc(s.name)}</div>
      <div class="cpo">${esc(s.cpo)} · ${c.provider} · ${total(rows)} sockets</div>
      ${mk("a","A","Proportional bar")}
      ${mk("b","B","Free count + chips")}
      ${mk("c","C","Hybrid — dots ≤8, bar above")}
      ${mk("today","","Ships today (dots + cap)")}
    </div>`);
}
