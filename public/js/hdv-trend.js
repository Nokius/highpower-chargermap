// /sources heavy-duty transport section (issue-095 F): the per-country count
// of sites DESIGNED for HDV plus the development over time, rendered from
// `hdvHistory` in /api/status. Same fetch pattern as the freshness table above
// (its own fetch so the two sections degrade independently), re-rendering every
// 60 s. Honesty is part of the design: no backfill (the series starts when the
// feature ships), missing days are gaps (a sync that did not run), and the
// delta is "vs the last sample at least 30 days old" — never a calendar guess.
(async function renderHdv() {
  const el = document.getElementById("hdv-table");
  if (!el) return;
  let status;
  try {
    const r = await fetch("/api/status", { cache: "no-store" });
    status = await r.json();
  } catch (e) {
    el.innerHTML = `<p class="hint">Could not load</p>`;
    return;
  }
  const hist = status.hdvHistory || {};
  const lists = Object.entries(hist).filter(([cc, l]) => /^[A-Z]{2}$/.test(cc) && Array.isArray(l) && l.length);
  if (!lists.length) {
    // Pre-F world (old sync workers / Go API): the section stays honest and
    // quiet instead of rendering an empty table that looks broken.
    el.innerHTML = `<p class="hint">The per-country series fills in as the sync workers write their first\nsamples — it starts on the day this feature ships (no backfill).</p>`;
    setTimeout(renderHdv, 60000);
    return;
  }
  const C = { AT: "Austria", BE: "Belgium", CH: "Switzerland", CY: "Cyprus", DE: "Germany", DK: "Denmark", ES: "Spain", FI: "Finland", FR: "France", GB: "United Kingdom", GR: "Greece", IE: "Ireland", LT: "Lithuania", MT: "Malta", NL: "Netherlands", NO: "Norway", PL: "Poland", PT: "Portugal", SE: "Sweden", TR: "Türkiye" };
  const flag = cc => [...cc].map(c => String.fromCodePoint(0x1f1e6 + c.charCodeAt(0) - 65)).join("");
  const esc = v => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const fmtDay = d => { const dt = new Date(d + "T00:00:00Z"); return isNaN(dt) ? d : dt.toLocaleDateString("en-US", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" }); };
  // Tiny inline sparkline; gaps > 1.5 days break the path so holes in the
  // series render as holes (an honest "the sync did not run that day").
  const spark = list => {
    if (!list || list.length < 2) return "";
    const W = 56, H = 14;
    const d0 = new Date(list[0].d + "T00:00:00Z"), d1 = new Date(list[list.length - 1].d + "T00:00:00Z");
    const span = Math.max(d1 - d0, 86400000);
    const max = Math.max(...list.map(e => e.hdv)), min = Math.min(...list.map(e => e.hdv));
    const x = e => ((new Date(e.d + "T00:00:00Z") - d0) / span) * (W - 2) + 1;
    const y = e => H - 1 - ((e.hdv - min) / (max - min || 1)) * (H - 2);
    const segs = []; let seg = "", prev = null;
    for (const e of list) {
      if (prev && new Date(e.d) - prev > 86400000 * 1.5) { segs.push(seg); seg = ""; }
      seg += (seg ? " L" : "M") + x(e).toFixed(1) + "," + y(e).toFixed(1);
      prev = new Date(e.d + "T00:00:00Z");
    }
    segs.push(seg);
    return `<svg class="hdv-spark" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${segs.join("")}" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
  };
  const delta = list => {
    const cur = list[list.length - 1];
    const anchor = [...list].reverse().find(e => new Date(cur.d) - new Date(e.d) >= 30 * 86400000) || list[0];
    const d = cur.hdv - anchor.hdv;
    if (!anchor || anchor.d === cur.d) return `<span class="muted">since ${fmtDay(anchor.d)}</span>`;
    return d > 0 ? `<span class="hdv-up">▲ ${d}</span> <span class="muted">vs ${fmtDay(anchor.d)}</span>`
      : d < 0 ? `<span class="hdv-down">▼ ${Math.abs(d)}</span> <span class="muted">vs ${fmtDay(anchor.d)}</span>`
      : `<span class="muted">±0 vs ${fmtDay(anchor.d)}</span>`;
  };
  const rows = lists.sort((a, b) => b[1][b[1].length - 1].hdv - a[1][a[1].length - 1].hdv).map(([cc, list]) => {
    const cur = list[list.length - 1];
    const share = cur.total ? Math.round((100 * cur.hdv) / cur.total) : 0;
    return `<tr><td>${flag(cc)} ${C[cc] || esc(cc)}</td>
      <td><strong>${cur.hdv}</strong> <span class="muted">of ${cur.total} sites (${share} %)</span></td>
      <td>${spark(list)}</td>
      <td>${delta(list)}</td>
      <td class="muted">${list.length} d since ${fmtDay(list[0].d)}</td></tr>`;
  });
  // Network-wide summary (sum of the per-country series, per day).
  const byDate = new Map();
  for (const [, list] of lists) for (const e of list) {
    const t = byDate.get(e.d) || { hdv: 0, total: 0 };
    t.hdv += e.hdv; t.total += e.total;
    byDate.set(e.d, t);
  }
  const series = [...byDate.entries()].map(([d, v]) => ({ d, ...v })).sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  const cur = series[series.length - 1];
  const anchor = [...series].reverse().find(e => new Date(cur.d) - new Date(e.d) >= 30 * 86400000) || series[0];
  const netDelta = anchor.d === cur.d ? null : cur.hdv - anchor.hdv;
  el.innerHTML = `<p class="hdv-summary">${spark(series)} <strong>${cur.hdv}</strong> sites designed for heavy-duty transport across ${lists.length} countries${netDelta != null ? (netDelta >= 0 ? ` <span class="hdv-up">▲ ${netDelta}</span>` : ` <span class="hdv-down">▼ ${Math.abs(netDelta)}</span>`) : ""} <span class="muted">vs ${fmtDay(anchor.d)}</span></p>
    <table class="sources-table" role="table" aria-label="Heavy-duty transport sites by country"><thead><tr><th scope="col">Country</th><th scope="col">HDV sites</th><th scope="col">Trend</th><th scope="col">Change</th><th scope="col">Series</th></tr></thead><tbody>${rows.join("")}</tbody></table>`;
  setTimeout(renderHdv, 60000);
})();
