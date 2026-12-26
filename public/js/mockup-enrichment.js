
// ---- capability model mirrored from tools/research/field-matrix.md (S0) ----
const CAPS = {
  "gb-eco-movement":{cc:"r",price:"n",avail:"s"},"gb-mfg":{cc:"r",price:"n",avail:"s"},
  "gb-fastned":{cc:"r",price:"r",avail:"s"},"gb-be-ev":{cc:"r",price:"n",avail:"s"},
  "gb-osprey":{cc:"r",price:"r",avail:"s"},"gb-gridserve":{cc:"r",price:"r",avail:"s"},
  "de-bundesnetz":{cc:"r",price:"n",avail:"n"},"fr-irve":{cc:"r",price:"n",avail:"s"},
  "se-nobil":{cc:"r",price:"n",avail:"r"},"no-nobil":{cc:"r",price:"n",avail:"r"},
};
// Verified adhoc price from the Fastned UK /tariffs endpoint (GBP/kWh ex VAT)
// — preview only; per-site prices come from the provider extraction (S3).
const PREVIEW_PRICE = { "gb-fastned": 0.6583, "gb-osprey": 0.74, "gb-gridserve": 0.69 };

function pill(v){ return `<span class="pill ${v}">${v==="s"?"in feed":v==="r"?"to add":"n/a"}</span>`; }

function enrich(c){
  const caps = CAPS[c.provider] || {cc:"?",price:"?",avail:"?"};
  const n_evse = (c.evse_ids && c.evse_ids.length) || null;
  const avail = (c.status && c.status !== "unknown") ? c.status : null;
  // REAL values now — emitted by the updated mappers at sync time:
  const n_connectors = (typeof c.n_connectors === "number") ? c.n_connectors : null;
  let connectors_detail = (Array.isArray(c.connectors_detail) && c.connectors_detail.length)
    ? c.connectors_detail
    : null;
  if(!connectors_detail && c.connectors && c.connectors.length){
    // fallback for rows synced before the mapper update (or providers not yet extended):
    connectors_detail = c.connectors.map((t,i)=>({ type:t, n:1, kw: i===0? c.max_kw : 0 }));
  }
  const hasPrice = caps.price==="s" || caps.price==="r";
  const adhoc = hasPrice && PREVIEW_PRICE[c.provider] != null
    ? { price_kwh: PREVIEW_PRICE[c.provider], currency: "GBP", preview: true }
    : (caps.price==="n" ? { provided:false } : { unknown:true });
  return { n_evse, avail, n_connectors, connectors_detail, adhoc, caps };
}

function typeTag(t){
  const cls = t==="ccs2"?"t-ccs":t==="chademo"?"t-chademo":t==="mcs"?"t-mcs":t==="type2"?"t-type2":t.startsWith("domestic")?"t-dom":"t-type2";
  const label = {ccs2:"CCS2",chademo:"CHAdeMO",mcs:"MCS 1MW",type2:"Type 2",type1:"Type 1",domestic_f:"Domestic F"}[t] || t;
  return `<span class="tag ${cls}">${label}</span>`;
}
function availTag(a, caps){
  if(caps.avail==="n") return `<span class="avail a-unknown">not provided by this source</span>`;
  if(!a) return `<span class="avail a-unknown">unknown</span>`;
  const m={available:"a-available",charging:"a-charging",faulted:"a-faulted",unavailable:"a-faulted",reserved:"a-unknown"};
  return `<span class="avail ${m[a]||"a-unknown"}">${a}</span>`;
}
function priceCell(ad){
  if(ad.provided===false) return `<span class="price na">no public adhoc price (not in the register)</span>`;
  if(ad.unknown) return `<span class="price na">check feed</span>`;
  return `<span class="price">${ad.price_kwh.toFixed(3)} ${ad.currency}/kWh</span><span class="pill r">preview</span>`;
}
function capsCell(caps){
  return `<span title="count / price / availability">count ${pill(caps.cc)} · price ${pill(caps.price)} · avail ${pill(caps.avail)}</span>`;
}

function row(c, e){
  const detail = (e.connectors_detail||[]).map(d=>
    `<tr><td>${typeTag(d.type)}</td><td>${d.n}</td><td>${d.kw? d.kw+" kW":"—"}</td></tr>`).join("") ||
    `<tr><td colspan="3" class="legend">no connector detail</td></tr>`;
  const evseLine = e.n_evse!=null
    ? `EVSEs: <b>${e.n_evse}</b>`
    : `EVSEs: <span class="legend">not provided</span>`;
  const countLine = e.n_connectors!=null
    ? `<b>${e.n_connectors}</b> connector${e.n_connectors===1?"":"s"} at this site`
    : `connector count: <span class="legend">not provided</span>`;
  return `<div class="chg" data-id="${c.id}">
    <div class="head">
      <span class="pow">${c.max_kw} kW</span>
      <span class="nm">${c.name||c.cpo}</span>
      <span class="cpo">${c.cpo} · ${c.country}</span>
    </div>
    <div class="body">
      <table>
        <tr><th colspan="3">${countLine}</th></tr>
        <tr><th>Type</th><th>Qty</th><th>Power</th></tr>
        ${detail}
      </table>
      <div>
        <span>Adhoc: ${priceCell(e.adhoc)}</span>
        <span>Availability: ${availTag(e.avail, e.caps)}</span>
        <span>${evseLine}</span>
      </div>
      <div class="note">Source: ${c.source||c.provider} · capability ${capsCell(e.caps)}</div>
    </div>
  </div>`;
}

(async function(){
  const res = await fetch("api/chargers", { cache: "no-store" });
  const all = await res.json();
  const byProv = {};
  for(const c of all){ (byProv[c.provider] ||= []).push(c); }
  const order = ["gb-fastned","gb-osprey","gb-gridserve","gb-eco-movement","de-bundesnetz","se-nobil","no-nobil","fr-irve","swiss-ocpi","ie-tii"];
  const picks = [];
  for(const p of order){
    const arr = byProv[p]||[];
    for(let i=0;i<Math.min(2,arr.length);i++) picks.push(arr[(i*7)%arr.length]);
  }
  for(const c of all) if(c.cpo==="ionity"){ picks.push(c); break; }
  for(const c of all) if(c.cpo==="milence"){ picks.push(c); break; }
  const sample = picks.slice(0, 12);

  const enriched = all.filter(c=> typeof c.n_connectors === "number").length;
  const nAvail = all.filter(c=> (CAPS[c.provider]||{}).avail==="s" && c.status && c.status!=="unknown").length;
  const nPrice = all.filter(c=> (CAPS[c.provider]||{}).price==="r"||(CAPS[c.provider]||{}).price==="s").length;
  document.getElementById("stats").innerHTML =
    `<div><b>${all.length.toLocaleString()}</b><span>chargers in the dataset</span></div>
     <div><b>${enriched.toLocaleString()}</b><span>already carrying connector detail (live field)</span></div>
     <div><b>${nAvail.toLocaleString()}</b><span>from live-availability feeds</span></div>
     <div><b>${nPrice.toLocaleString()}</b><span>on feeds with adhoc pricing</span></div>
     <div><b>620</b><span>distinct CPOs — audit flags new ones</span></div>`;

  document.getElementById("listcount").textContent = sample.length + " sample sites (of " + all.length.toLocaleString() + "), spanning providers that do and don't carry each field.";
  document.getElementById("list").innerHTML = sample.map(c=>row(c,enrich(c))).join("");
  document.querySelectorAll(".chg .head").forEach(h=>h.onclick=()=>h.parentElement.classList.toggle("open"));
  document.querySelectorAll(".chg").forEach((d,i)=>{ if(i<2) d.classList.add("open"); });
})();
