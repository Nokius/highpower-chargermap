#!/usr/bin/env node
// sync-issues.mjs — keep the local .github/ISSUES/ files and the GitHub UI in
// step. Run at the start of a session and before every release (AGENTS.md).
//
//   node tools/sync-issues.mjs          report only (drift + unfiled externals)
//   node tools/sync-issues.mjs --create create local stubs for unfiled external issues
//   node tools/sync-issues.mjs --link   additionally post a comment on each
//                                       GitHub issue pointing at its new file
//
// Direction rules:
//   * OUR issues   = body carries the "mirrors this file (imported" marker.
//     The file is the source of truth; this script never edits their body
//     and never closes/reopens them. Drift is only *reported*.
//   * EXTERNAL issues = everything else. They get a local stub
//     (issue-NNN-slug.md, NNN = next free local number) with the GitHub
//     number in the header and the reporter's text copied in.
//
// Idempotent: a file is "unfiled" only if no file references its GitHub
// number. Re-running never creates duplicates. The script NEVER commits —
// review the stubs, then commit + push as usual.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const REPO = process.env.GITHUB_REPOSITORY || "Nokius/highpower-chargermap";
const DIR = new URL("../.github/ISSUES/", import.meta.url);
const MODE = process.argv.includes("--create") ? "create" : "report";
const LINK = process.argv.includes("--link");

const gh = (args) =>
  JSON.parse(execFileSync("gh", ["api", ...args], { encoding: "utf8", maxBuffer: 10 ** 7 }));

// ---- read local files -----------------------------------------------------
const files = readdirSync(DIR).filter((f) => /^issue-\d{3}-.*\.md$/.test(f));
const local = new Map(); // ghNumber -> file
const usedLocalNums = new Set();
for (const f of files) {
  usedLocalNums.add(f.match(/^issue-(\d{3})/)[1]);
  const s = readFileSync(new URL(f, DIR), "utf8");
  const ref = s.match(/\*\*GitHub:\*\* #(\d+)/);
  if (ref) local.set(ref[1], f);
}
const nextLocalNum = () => {
  let n = 1;
  while (usedLocalNums.has(String(n).padStart(3, "0"))) n++;
  return String(n).padStart(3, "0");
};

// ---- read the GitHub UI ----------------------------------------------------
const issues = [];
for (let page = 1; page <= 5; page++) {
  const batch = gh([
    `repos/${REPO}/issues?state=all&per_page=100&page=${page}`,
  ]);
  issues.push(...batch);
  if (batch.length < 100) break;
}
// PRs come through the issues endpoint — they are not issues.
const realIssues = issues.filter((i) => !i.pull_request);
const isOurs = (i) => /mirrors this file \(imported/.test(i.body || "");

if (local.size === 0) {
  console.log("No local file carries a GitHub reference on this branch (pre-import) — nothing to check.");
  process.exit(0);
}

// ---- unfiled external issues ----------------------------------------------
const unfiled = realIssues.filter(
  (i) => !isOurs(i) && !i.title.startsWith("[sync]") && !local.has(String(i.number)));
// (the "[sync]" exclusion is for the issue-sync workflow's own alert issues,
// which would otherwise flag themselves as unfiled)
console.log(`GitHub: ${realIssues.length} issues (${realIssues.filter((i) => i.state === "open").length} open)`);
console.log(`Local : ${files.length} files, ${local.size} linked to a GitHub issue`);

if (unfiled.length) {
  console.log(`\nExternal issues without a local file: ${unfiled.length}`);
  for (const i of unfiled) console.log(`  #${i.number} [${i.state}] ${i.title}`);
} else {
  console.log("\nExternal issues without a local file: none");
}

// ---- drift (report only — closing is a deliberate act) ---------------------
const drift = [];
for (const [ghNum, f] of local) {
  const issue = realIssues.find((i) => i.number === Number(ghNum));
  if (!issue) { drift.push(`#${ghNum} (${f}): missing from GitHub (deleted?)`); continue; }
  const s = readFileSync(new URL(f, DIR), "utf8");
  // Status appears in four forms in the corpus:
  //   frontmatter:   status: "..."                 (001-006, pre-import era)
  //   bold header:   **Status:** FIXED (…)        (most issues)
  //   bullet/plain:  - **Status:** DONE   /   Status: **FIXED** (…)
  //   section:       a "## Status" heading whose first content line holds the
  //                  value (007-011: "Fixed — see PR #59")
  const fm = s.match(/^\s*status:\s*["']?([^"'\n]+)/im);
  const hd = s.match(/(?:\*\*|[-*\s]?)Status(?:\*\*)?:\s*([^\n]+)/im);
  const sm = s.match(/^#{1,6}\s*Status\s*\n+([^\n#][^\n]*)/m);
  const doneWord = (v) => {
    v = String(v || "").replace(/^\s*\*{0,2}\s*/, ""); // strip leading **
    // Only terminal words count — "Phases done, X remains" is NOT done.
    return /^(FIXED|DONE|CLOSED|RESOLVED)\b/i.test(v);
  };
  // "Done" = the value starts with a terminal word, so "partially done" /
  // "pending" / "in progress" don't count.
  const saysDone = [fm && fm[1], hd && hd[1], sm && sm[1]]
    .some((v) => v && doneWord(v));
  if (issue.state === "open" && saysDone) drift.push(`#${ghNum}: file says done, UI open`);
  if (issue.state === "closed" && !saysDone) drift.push(`#${ghNum}: UI closed, file still open`);
}
if (drift.length) {
  console.log(`\nDrift (review — the script does not close anything): ${drift.length}`);
  for (const d of drift) console.log("  " + d);
} else {
  console.log("\nDrift: none");
}

// ---- create stubs ------------------------------------------------------------
if (MODE === "report" && unfiled.length) {
  console.log("\nRun with --create to write local stubs (and --link to cross-reference them).");
}
if (MODE !== "report" && unfiled.length) {
  const slug = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "untitled";
  const created = [];
  for (const i of unfiled) {
    const n = nextLocalNum();
    const f = `issue-${n}-${slug(i.title)}.md`;
    const labels = (i.labels || []).map((l) => l.name).join(", ");
    const body = `> **GitHub:** #${i.number} — this file mirrors that issue (external reporter); keep it in step.

# Issue ${n} — ${i.title}

**Source:** GitHub issue #${i.number} (filed ${i.created_at.slice(0, 10)} by ${i.user.login})
**Labels:** ${labels || "—"}
**Status:** open — triage needed

## Report

${i.body || "(no body)"}
`;
    writeFileSync(new URL(f, DIR), body);
    usedLocalNums.add(n);
    created.push({ gh: i.number, file: f });
    console.log(`created ${f}  ←  #${i.number}`);
  }
  if (LINK) {
    for (const c of created) {
      const msg = `Tracked locally: \`.github/ISSUES/${c.file}\` (added ${new Date().toISOString().slice(0, 10)}). Updates to that file follow up on this issue.`;
      execFileSync("gh", ["api", `repos/${REPO}/issues/${c.gh}/comments`, "-f", "body=" + msg], { encoding: "utf8" });
      console.log(`cross-referenced #${c.gh} → ${c.file}`);
    }
  } else {
    console.log(`\n${created.length} stub(s) written — review, then commit + push. Use --link to also cross-reference each GitHub issue.`);
  }
}
const openAlerts = realIssues.filter((i) => i.state === "open" && i.title.startsWith("[sync]"));
if (MODE !== "report") {
  console.log("\nRESULT: clean (stubs created — review, then commit + push)");
  process.exit(0);
}
const dirty = unfiled.length > 0 || drift.length > 0;
if (dirty) {
  console.log("\nRESULT: dirty — the issue-sync workflow should alert (or is already alerting).");
} else {
  console.log("\nRESULT: clean");
  for (const a of openAlerts) console.log(`hint: alert #${a.number} is stale (state is clean) — close it.`);
}
process.exit(dirty ? 1 : 0);
