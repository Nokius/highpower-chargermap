// /sources data-freshness table: renders the per-source rows from /api/status
// and re-renders every 60 s while the page is open.
(async function renderFreshness() {
  const el = document.getElementById("freshness-table");
  if (!el) return;
  let status;
  try {
    const r = await fetch("/api/status", { cache: "no-store" });
    status = await r.json();
  } catch (e) {
    el.innerHTML = `<p class="hint">Could not load</p>`;
    return;
  }
  const sources = status.sources || {};
  const tiers = status.tiers || {};
  if (!Object.keys(sources).length) return;
  const entries = Object.values(sources).sort((a,b) => new Date(b.fetchedAt||0) - new Date(a.fetchedAt||0));
  const now = Date.now();
  const fmtAbs = iso => { if(!iso)return "–"; const d=new Date(iso); if(isNaN(d))return "–"; return d.toLocaleDateString('en-US',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'})+' '+d.getUTCHours().toString().padStart(2,'0')+':'+d.getUTCMinutes().toString().padStart(2,'0')+' UTC'; };
  const fmtRel = iso => { if(!iso)return "–"; const s=Math.round((now-new Date(iso).getTime())/1000); if(isNaN(s))return "–"; if(s<60)return s+"s ago"; if(s<3600)return Math.round(s/60)+" min ago"; if(s<86400)return Math.round(s/3600)+" h ago"; return Math.round(s/86400)+" d ago"; };
  const C={AT:"Austria",BE:"Belgium",CH:"Switzerland",CY:"Cyprus",DE:"Germany",DK:"Denmark",EE:"Estonia",ES:"Spain",FI:"Finland",FR:"France",GB:"United Kingdom",GR:"Greece",HR:"Croatia",HU:"Hungary",IE:"Ireland",IT:"Italy",LT:"Lithuania",LU:"Luxembourg",LV:"Latvia",MT:"Malta",NL:"Netherlands",NO:"Norway",PL:"Poland",PT:"Portugal",RO:"Romania",SE:"Sweden",SI:"Slovenia",SK:"Slovakia",TR:"Türkiye"};
  const flag = cc => { const s = String(cc ?? "").trim().replace(/^"|"$/g, ""); return s.length === 2 ? [...s.toUpperCase()].map(c => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65)).join("") : ""; };
  const esc = v => String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;");
  const rows = entries.map(s => {
    const tier = tiers[s.tier]||{intervalMs:86400000,label:s.tier};
    const cadence = s.tier==="frequent"?"30 min":s.tier==="live"?"6 h":"24 h";
    const stale = s.fetchedAt && (now-new Date(s.fetchedAt).getTime()) > tier.intervalMs;
    const cls = s.error?"err":(!s.fetchedAt||stale)?"warn":"ok";
    const state = s.error?"outdated":(!s.fetchedAt?"not fetched":(stale?"stale":"fresh"));
    const name = s.countryLabel || C[s.country] || s.country;
    const cell = s.country ? `${flag(s.country)} ${name}` : "–";
    return `<tr class="${cls}"><td>${cell}</td><td>${fmtAbs(s.publishedAt)}</td><td>${cadence} <span class="muted">(${tier.label})</span></td><td>${fmtAbs(s.fetchedAt)} <span class="muted">${fmtRel(s.fetchedAt)}</span></td><td><span class="status-badge ${cls}">${state}</span></td></tr>`;
  });
  el.innerHTML = `<table class="sources-table" role="table" aria-label="Data freshness"><thead><tr><th scope="col">Country</th><th scope="col">Published</th><th scope="col">Cadence</th><th scope="col">Last Fetched</th><th scope="col">Status</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
  setTimeout(renderFreshness, 60000);
})();
