// One-off build tool: merge the CPO brand research (from subagents), reuse
// existing logo files where they match, download favicons for the rest, and
// regenerate public/js/cpo-logos.js keyed by the *data* CPO key (first word),
// each entry carrying the official display name + favicon file + domain.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);

const ROOT = process.cwd();
const LOGOS = `${ROOT}/public/logos`;
if (!existsSync(LOGOS)) mkdirSync(LOGOS, { recursive: true });

// ---- load data keys ----
const cache = JSON.parse(readFileSync(`${ROOT}/data/cache.json`, "utf8"));
const counts = {};
for (const ch of cache.chargers) {
  const k = (ch.cpo || "").trim();
  if (!k) continue;
  counts[k] = (counts[k] || 0) + 1;
}
const dataKeys = Object.keys(counts);

// ---- load the reference manifest (the original full-name-keyed logo map,
// kept at tools/reference-manifest.js so the build is idempotent — we always
// match against the original, not the last generated output). Every entry is
// kept so a data key can be matched to the SAME company (by equal domain) to
// reuse its file. Matching by first word alone is unsafe (the Finnish
// “recharge” vs Shell’s “shell recharge”), so reuse requires a domain match.
const oldSrc = readFileSync(`${ROOT}/tools/reference-manifest.js`, "utf8");
const oldObj = oldSrc.match(/window\.CPO_LOGOS = (\{[\s\S]*\});/)[1];
const oldManifest = eval("(" + oldObj + ")");
const oldByFirstWord = {};
for (const [fullName, entry] of Object.entries(oldManifest)) {
  const fw = fullName.toLowerCase().split(/\s+/)[0];
  (oldByFirstWord[fw] ||= []).push(entry);
}

// ---- load research ----
const top60 = JSON.parse(readFileSync(`${ROOT}/tools/research/cpo-top60.json`, "utf8"));
const rest = JSON.parse(readFileSync(`${ROOT}/tools/research/cpo-rest.json`, "utf8"));
const top20 = JSON.parse(readFileSync(`${ROOT}/tools/cpo-top20.json`, "utf8"));
const research = { ...top60.cpoMap, ...rest.cpoMap };
const hdvResearch = JSON.parse(readFileSync(`${ROOT}/tools/research/hdv-cpos.json`, "utf8"));
const hdvTiers = hdvResearch.cpos || {};

// ---- decide file + display per data key ----
const slug = (s) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "cpo";

const plan = {};
let reuse = 0, toDownload = 0, noDomain = 0;
for (const key of dataKeys) {
  const r = research[key] || {};
  const display = (r.display && r.display.trim()) || key.charAt(0).toUpperCase() + key.slice(1);
  const domain = (r.domain || "").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  // Explicit curation wins: the research dataset may pin an exact asset
  // (e.g. a user-provided official favicon), which beats any reuse/download.
  if (r.file && existsSync(`${ROOT}/public/${r.file}`)) {
    plan[key] = { display, domain, file: r.file, confidence: r.confidence || "low" };
    reuse++;
    continue;
  }
  // Reuse an existing logo only when it belongs to the same company (equal
  // domain among the old entries whose first word matches this data key).
  // Prefer a same-domain match. If research has no domain for this key, reuse
  // the old asset only when the first word matches exactly one old entry
  // (unambiguous — e.g. “recharge” → Shell); with several candidates we stay
  // conservative and fall back to the initial badge rather than guess.
  const oldEntries = oldByFirstWord[key] || [];
  const match = domain
    ? oldEntries.find((e) => e.domain === domain)
    : oldEntries.length === 1 ? oldEntries[0] : null;
  let file;
  if (match?.file && existsSync(`${ROOT}/public/${match.file}`)) {
    file = match.file; // reuse existing asset (same company)
    reuse++;
  } else if (domain) {
    file = `logos/${slug(display) || slug(key)}.png`;
    toDownload++;
  } else {
    file = ""; // no favicon source -> UI falls back to the initial badge
    noDomain++;
  }
  plan[key] = { display, domain, file, confidence: r.confidence || "low" };
}

// ---- normalize keys (remove Turkish diacritics, lowercase) to match DOM ----
const normalizedPlan = {};
for (const [key, val] of Object.entries(plan)) {
  const normKey = slug(key) || key;
  normalizedPlan[normKey] = val;
}

// ---- download missing favicons (small, parallel-ish) ----
async function grab(url, dest) {
  try {
    const r = await fetch(`https://${url}/favicon.ico`, {
      headers: { "user-agent": "Mozilla/5.0 (ChargeMap manifest build)" },
    });
    if (!r.ok) {
      // try /icons/icon-48x48.png then apple-touch-icon
      for (const alt of ["/icons/icon-48x48.png", "/apple-touch-icon.png", "/icon.png", "/favicon.png"]) {
        const r2 = await fetch(`https://${url}${alt}`, { headers: { "user-agent": "Mozilla/5.0 (ChargeMap manifest build)" } });
        if (r2.ok && (r2.headers.get("content-type") || "").includes("image")) return { buf: Buffer.from(await r2.arrayBuffer()), ct: r2.headers.get("content-type"), via: alt };
      }
      return null;
    }
    return { buf: Buffer.from(await r.arrayBuffer()), ct: r.headers.get("content-type"), via: "/favicon.ico" };
  } catch {
    return null;
  }
}

// Only download .ico/.png we actually need to convert; .ico is not web-friendly
// so we prefer a png variant. If only .ico is available we still save it as .png
// (browsers render ico bytes in an <img> with a png name poorly) -> instead
// request a PNG where possible. We already try png alts first below.
const jobs = [];
for (const [key, p] of Object.entries(plan)) {
  // `file` is relative to public/ (e.g. "logos/foo.png")
  if (p.file && p.domain && !existsSync(`${ROOT}/public/${p.file}`)) jobs.push([key, p]);
}

// concurrency 8
let i = 0, done = 0, failed = 0;
const CONC = 8;
async function worker() {
  while (i < jobs.length) {
    const [key, p] = jobs[i++];
    const url = p.domain;
    // prefer a real PNG
    let got = null;
    for (const alt of ["/icons/icon-48x48.png", "/favicon.png", "/icon.png", "/apple-touch-icon.png", "/favicon.ico", "/favicon.svg"]) {
      try {
        const r = await fetch(`https://${url}${alt}`, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36", accept: "image/png,image/svg+xml,image/x-icon,image/*,*/*;q=0.8" } });
        const ct = r.headers.get("content-type") || "";
        const isImg = ct.includes("image");
        const buf = await r.arrayBuffer();
        const head = Buffer.from(buf).toString("hex", 0, 16);
        // reject HTML error pages and legacy Flash (RIFF/SWF) masquerading as icons
        if (r.ok && isImg && !head.startsWith("3c21") && !head.startsWith("3c68") && !head.startsWith("52494646")) {
          got = { buf: Buffer.from(buf), ct, via: alt };
          break;
        }
      } catch { /* next */ }
    }
    if (got) {
      // SVG favicons must keep a .svg extension to render in <img>.
      if ((got.ct || "").includes("svg") && !p.file.endsWith(".svg")) p.file = p.file.replace(/\.png$/, ".svg");
      writeFileSync(`${ROOT}/public/${p.file}`, got.buf);
      done++;
    } else {
      // no favicon found: drop the file so UI uses the letter badge
      p.file = "";
      noDomain++;
      failed++;
    }
  }
}
await Promise.all(Array.from({ length: CONC }, worker));
console.log(`favicons: ${done} downloaded, ${failed} failed (fell back to badge), ${reuse} reused`);

// ---- final validation: only reference logos that actually exist, are
// non-empty, and are true PNGs (SVG favicons scale unrelyably in <img>;
// ICO/JPEG bytes behind a .png name do not render in browsers at all). Any
// that fail are dropped to the initial letter badge.
let dropped = 0;
for (const p of Object.values(normalizedPlan)) {
  if (!p.file) continue;
  const path = `${ROOT}/public/${p.file}`;
  if (!existsSync(path) || p.file.endsWith(".svg")) {
    p.file = "";
    dropped++;
    continue;
  }
  const buf = readFileSync(path);
  const isPng = buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (buf.length === 0 || !isPng) {
    p.file = "";
    dropped++;
  }
}
if (dropped) console.log(`validation: dropped ${dropped} unusable logo reference(s)`);

// ---- orphan prune: any public/logos/*.png not referenced by a plan entry
// is dead weight (usually a leftover from a failed acquisition or a renamed
// CPO). Remove it so the logo directory always matches the manifest and the
// 32x32-PNG standard can be audited against exactly the referenced files.
const referenced = new Set(Object.values(normalizedPlan).map((p) => p.file).filter(Boolean));
let pruned = 0;
for (const f of readdirSync(`${ROOT}/public/logos`)) {
  if (!referenced.has("logos/" + f)) {
    unlinkSync(`${ROOT}/public/logos/${f}`);
    pruned++;
  }
}
if (pruned) console.log(`orphan prune: removed ${pruned} unreferenced logo file(s)`);

// ---- emit cpo-logos.js (keyed by data key). Every key gets its official
// `display` name (so the UI never shows a raw lowercased key); `file` is a
// local favicon, or "" when none is available (the UI uses the initial badge).
const sortedKeys = dataKeys.sort((a, b) => counts[b] - counts[a]);
const lines = [];
lines.push("// Auto-generated by tools/gen-cpo-manifest.mjs — do not edit by hand.");
lines.push("// Keyed by the CPO key exactly as it appears in the merged dataset (the");
lines.push("// lowercased first word of the operator name). `display` is the official");
lines.push("// brand spelling; `file` is a local favicon (\"\" = use the initial badge);");
lines.push("// `domain` is the operator's site (for the link).");
lines.push("window.CPO_LOGOS = {");
// The UI resolves the logo/domain by the RAW data key (first word of the
// operator name, e.g. "e.on" — see logoHtml/cpoDomain in public/js/app.js),
// while cpoDisplay() looks it up by the normalised slug ("e-on"). Emit BOTH
// forms so brand first-words containing a dot or a diacritic (E.ON, E.Leclerc)
// resolve to their logo instead of silently falling back to the initial badge.
// Emitting the same object under two keys is harmless: it only adds a line for
// the small set of keys where raw form !== slug form.
const emittedRaw = new Set();
for (const key of sortedKeys) {
  const normKey = slug(key) || key;
  const p = normalizedPlan[normKey];
  const e = (v) => JSON.stringify(v);
  const entry = `  ${e(normKey)}: { display: ${e(p.display)}, file: ${e(p.file)}, domain: ${e(p.domain)} },`;
  lines.push(entry);
  if (key !== normKey && !emittedRaw.has(key)) {
    emittedRaw.add(key);
    lines.push(`  ${e(key)}: { display: ${e(p.display)}, file: ${e(p.file)}, domain: ${e(p.domain)} },`);
  }
}
lines.push("};");
writeFileSync(`${ROOT}/public/js/cpo-logos.js`, lines.join("\n") + "\n");
const withFavicon = sortedKeys.filter((k) => plan[k].file).length;
console.log(`wrote public/js/cpo-logos.js with ${sortedKeys.length} keyed entries (${withFavicon} with favicons)`);

// ---- emit HDV CPO tier tables (issue-095 G). One committed research file
// (tools/research/hdv-cpos.json) drives TWO generated files so the server
// stamp and the browser badge can never disagree:
//   app/hdv-cpos.mjs     — ESM import for the sync worker (marks sites)
//   public/js/hdv-cpos.js — window.HDV_CPOS for the UI (badge + reason line)
// Keys are the research keys (lowercased brand first word, e.g. "g-v"); the
// lookups (server and browser) normalise both sides (g-v == g&v == g v), so
// register spelling variants resolve to the same entry. `aliases` is for the
// rare case where normalisation still can't bridge the gap.
{
  const tierEntry = (k, e) =>
    `  ${JSON.stringify(k)}: { hdv: ${JSON.stringify(e.hdv)}, display: ${JSON.stringify(e.display)}, verified: ${JSON.stringify(e.verified)}, basis: ${JSON.stringify(e.basis)}${e.url ? `, url: ${JSON.stringify(e.url)}` : ""}${e.aliases ? `, aliases: ${JSON.stringify(e.aliases)}` : ""} },`;
  const tierKeys = Object.keys(hdvTiers);
  const serverFile = ["// Auto-generated by tools/gen-cpo-manifest.mjs from tools/research/hdv-cpos.json — do not edit.", "export const HDV_CPO_TIERS = {", ...tierKeys.map((k) => tierEntry(k, hdvTiers[k])), "};", ""];n  const browserFile = ["// Auto-generated by tools/gen-cpo-manifest.mjs from tools/research/hdv-cpos.json — do not edit.", "// hdv: "only" => the operator serves heavy vehicles only (every >=300 kW site", "// is marked, reason "operator serves heavy vehicles only"); "operator" =>", "// verified HDV network (badge only; sites are marked by site-level signals).", "window.HDV_CPOS = {", ...tierKeys.map((k) => tierEntry(k, hdvTiers[k])), "};", ""];n  writeFileSync(`${ROOT}/app/hdv-cpos-data.mjs`, serverFile.join("\n"));
  writeFileSync(`${ROOT}/public/js/hdv-cpos.js`, browserFile.join("\n"));
  console.log(`wrote app/hdv-cpos.mjs + public/js/hdv-cpos.js with ${tierKeys.length} HDV tier entries (${tierKeys.filter((k) => hdvTiers[k].hdv === "only").length} HDV-only)`);
}

// ---- emit top20 (for the CPO list ordering) ----
// Keep the curated order from tools/cpo-top20.json; only drop keys that are
// not present in the dataset. Never re-sort, so a re-run reproduces the list.
const rank = top20.filter((k) => counts[k] > 0);
const top20Js = `// Auto-generated: Europe\u2019s largest fast-charging CPOs by EVSE count (>=100 kW),\n// most first — the CPO filter list shows these at the top as the "Top 20".\n// Source of truth: tools/cpo-top20.json (ChargeViz treemap, 23 European\n// countries as of 5 Dec 2026; the NOBIL networks eviny + kople added\n// 2026-12-23, issue-074); this file lists the entries actually present\n// in the dataset (InstaVolt is not in it); "Powerdot" is keyed "powerdot"\n// (the normalized first-word key the curated list must carry, issue-125), "Eviny"\n// is keyed "eviny" (the DE register\u2019s pre-rebrand spelling "Bilkraft"\n// is aliased to it, issue-075), and "Iberdrola | bp pulse" is keyed\n// "charging" (the operator string the PT Mobi.e register uses for it —\n// the 1 MW Emaús/Lisboa Norte site); the bare "iberdrola" PT operator is\n// AC-only / ≤180 kW and below the 300 kW threshold.\nwindow.CPO_TOP20 = ${JSON.stringify(rank)};\n`;
writeFileSync(`${ROOT}/public/js/cpo-top20.js`, top20Js);
console.log(`wrote public/js/cpo-top20.js with ${rank.length} entries`);

// ---- report low-confidence / no-file ----
const noFile = dataKeys.filter((k) => !plan[k].file).length;
const low = dataKeys.filter((k) => plan[k].confidence === "low" && plan[k].file).length;
console.log(`coverage: ${dataKeys.length - noFile}/${dataKeys.length} data keys have a favicon; ${low} of those are low-confidence; ${noFile} fall back to the letter badge`);
