// What's new (issue-135 / GH #206) — runtime renderer + extractor.
//
// The sources page's release notes are the GitHub Release body of the
// deployed version, fetched by the browser (public/js/release-notes.js) and
// created at tag time from CHANGELOG.md's "### For users" subsection
// (tools/release-notes.mjs, build-image.yml). These tests cover both sides
// hermetically; the browser-side integration (mocked API, real rendering,
// 404 → hidden) lives in test/ui-smoke.spec.mjs.

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;

// ---- tools/release-notes.mjs (extraction) ---------------------------------

const CH = `# Changelog

## [Unreleased]

### Fix
- **1** Dev entry nobody shows to users

### For users
- **New:** user-facing line one
- **Fix:** user-facing line two

## [0.7.5] - 2026-12-24

### For users
- Release line for 0.7.5

### Detail
- Dev entry

## [0.7.4] - 2026-12-23

### Something
- no For users here

## [0.7.3] - 2026-12-22
`;

function extract(version) {
  const dir = mkdtempSync(join(tmpdir(), "rn-"));
  try {
    writeFileSync(join(dir, "CHANGELOG.md"), CH);
    return execFileSync("node", [join(ROOT, "tools/release-notes.mjs"), version], {
      env: { ...process.env, HPCM_ROOT: dir },
      encoding: "utf8",
    });
  } catch (e) {
    return { error: true, stderr: e.stderr ? e.stderr.toString() : e.message };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("extracts the For-users body of a version (runs to the next ## header)", () => {
  const out = extract("0.7.5");
  assert.ok(!out.error, out.stderr);
  assert.equal(out.trim(), "- Release line for 0.7.5");
});

test("unreleased mode reads the Unreleased section", () => {
  const out = extract("unreleased");
  assert.ok(!out.error, out.stderr);
  assert.ok(out.includes("user-facing line one") && out.includes("user-facing line two"));
  assert.ok(!out.includes("Dev entry"), "dev entries excluded");
});

test("no version section → fails (so the workflow skips release creation)", () => {
  const out = extract("9.9.9");
  assert.ok(out.error);
});

test("version without a For users subsection → fails", () => {
  const out = extract("0.7.4");
  assert.ok(out.error);
});

// ---- public/js/release-notes.js (renderer, stubbed DOM) ---------------------

// Minimal element model — just enough for the renderer, enough to assert on.
class El {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this._text = "";
    this.attrs = {};
    this.classes = new Set();
    this.parent = null;
  }
  appendChild(c) { c.parent = this; this.children.push(c); return c; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  set className(v) { this.classes = new Set(v.split(/\s+/).filter(Boolean)); }
  get className() { return [...this.classes].join(" "); }
  get classList() {
    const s = this.classes;
    return { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c) };
  }
  set textContent(v) { this.children = []; this._text = String(v); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  removeChild(c) { this.children = this.children.filter((x) => x !== c); }
  get firstChild() { return this.children[0] || null; }
  querySelector(sel) { return this.children.find((c) => (sel === "h2" ? c.tag === "h2" : sel === ".rn-body" && c.tag === "div")); }
  set href(v) { this.attrs.href = v; }
  get href() { return this.attrs.href; }
  set target(v) { this.attrs.target = v; }
  set rel(v) { this.attrs.rel = v; }
}

// Import the UMD script with a stub document whose querySelector returns the
// fake section; the script's boot call then no-ops on the stub (no section
// in the stub's initial state) — we drive render() directly.
const fakeSection = new El("section");
fakeSection.appendChild(new El("h2"));
fakeSection.appendChild(new El("div"));
globalThis.document = {
  readyState: "complete",
  querySelector: (sel) => (sel === ".sources .rn" ? fakeSection : null),
  createElement: (tag) => new El(tag),
  createTextNode: (t) => {
    const e = new El("#text");
    e._text = String(t);
    return e;
  },
  addEventListener: () => {},
};
await import("../public/js/release-notes.js");
const rn = globalThis.releaseNotes;
assert.ok(rn, "releaseNotes exported");
// the boot ran against a stub without a section: nothing threw, state clean
assert.equal(rn.state.rendered, false);

test("isGithubHref: whitelists github URLs and relative repo paths", () => {
  assert.equal(rn.isGithubHref("https://github.com/Nokius/highpower-chargermap/blob/v0.7.6/CHANGELOG.md"), "https://github.com/Nokius/highpower-chargermap/blob/v0.7.6/CHANGELOG.md");
  assert.equal(rn.isGithubHref("/Nokius/highpower-chargermap/blob/main/CHANGELOG.md"), "https://github.com/Nokius/highpower-chargermap/blob/main/CHANGELOG.md");
});

test("isGithubHref: external / javascript / relative-dot / bare-owner-slash-repo links are dropped", () => {
  assert.equal(rn.isGithubHref("https://evil.example.com/x"), null);
  assert.equal(rn.isGithubHref("javascript:alert(1)"), null);
  assert.equal(rn.isGithubHref("./x"), null);
  assert.equal(rn.isGithubHref("https://github.com/../../etc/passwd"), null);
  assert.equal(rn.isGithubHref("Nokius/highpower-chargermap"), null); // ambiguous — not a page
  assert.equal(rn.isGithubHref("Nokius/highpower-chargermap/blob"), null);
});

test("inlineTokens: bold, italic, code and github links parse; external links keep text only", () => {
  const t = rn.inlineTokens("**Bold** and [ok](https://github.com/Nokius/highpower-chargermap) and [bad](https://evil.example.com)");
  assert.deepEqual(
    t.map((x) => ({ text: x.text, fmt: x.fmt, href: x.href })),
    [
      { text: "Bold", fmt: "strong", href: undefined },
      { text: " and ", fmt: undefined, href: undefined },
      { text: "ok", fmt: undefined, href: "https://github.com/Nokius/highpower-chargermap" },
      { text: " and ", fmt: undefined, href: undefined },
      { text: "bad", fmt: undefined, href: undefined },
    ]
  );
});

function renderedSection(body) {
  const h2 = fakeSection.children[0];
  const bodyDiv = fakeSection.children[1];
  h2.textContent = "";
  while (bodyDiv.firstChild) bodyDiv.removeChild(bodyDiv.firstChild);
  const ok = rn.render(fakeSection, "v0.7.6", body);
  return { ok, h2, bodyDiv };
}

test("render: bullets become a list, **bold** becomes <strong>, version chip set", () => {
  const { ok, h2, bodyDiv } = renderedSection("- **New:** the heavy view\n- A plain line");
  assert.ok(ok);
  assert.ok(h2.children.some((c) => c.classes.has("rn-version") && c.textContent === "v0.7.6"), "version chip");
  const ul = bodyDiv.children.find((c) => c.classes.has("rn-list"));
  assert.equal(ul.children.length, 2, "two list items");
  const first = ul.children[0];
  assert.ok(first.children.some((c) => c.tag === "strong" && c.textContent === "New:"), "bold lead");
});

test("render: a github link becomes an anchor with rel=noopener; external links stay plain text", () => {
  const { ok, bodyDiv } = renderedSection("- See [the repo](https://github.com/Nokius/highpower-chargermap) or [nope](https://evil.example.com).");
  assert.ok(ok);
  const ul = bodyDiv.children.find((c) => c.classes.has("rn-list"));
  const li = ul.children[0];
  const anchors = li.children.filter((c) => c.tag === "a");
  assert.equal(anchors.length, 1, "one anchor (external dropped to text)");
  assert.equal(anchors[0].attrs.rel, "noopener");
});

test("render: a body without 'changelog' gets the tag-pinned changelog link", () => {
  const { bodyDiv } = renderedSection("- just one line");
  const p = bodyDiv.children.find((c) => c.classes.has("rn-link"));
  assert.ok(p, "changelog link appended");
  assert.equal(p.children[0].attrs.href, "https://github.com/Nokius/highpower-chargermap/blob/v0.7.6/CHANGELOG.md");
});

test("render: wrapped bullet lines fold into ONE list item (issue-153/#230)", () => {
  // the release bodies are written wrapped at ~72 chars: one logical bullet
  // spans several physical lines. Pre-fix this rendered as 4 fragments.
  const body =
    "- **New:** first line of a bullet that\n" +
    "  wraps onto a second physical line\n" +
    "  and a third, with the **bold** lead intact.\n" +
    "- Second bullet, single line.\n" +
    "\n" +
    "A plain paragraph that is\nalso wrapped.\n";
  const { ok, bodyDiv } = renderedSection(body);
  assert.ok(ok);
  const ul = bodyDiv.children.find((c) => c.classes.has("rn-list"));
  assert.equal(ul.children.length, 3, "bullet-block + bullet + paragraph = 3 items");
  const first = ul.children[0];
  // the stub DOM concatenates element text without the separators a real DOM
  // keeps, so verify the fold via the text-node fragments + the strong lead
  const parts = [first._text, ...first.children.map((c) => (c._text || c.textContent) + c.children.map((x) => x._text).join(""))].join(" ");
  assert.ok(parts.includes("second physical line"), "second wrap folded into the same item: " + parts.slice(0, 80));
  assert.ok(parts.includes("and a third"), "third wrap folded in too");
  assert.ok(first.children.some((c) => c.tag === "strong" && c.textContent === "New:"), "bold lead survives the fold");
});

test("render: a body that merely MENTIONS 'changelog' in prose still gets the link (issue-135)", () => {
  // The real v0.7.6 notes end with "…with a link to the full changelog."
  // The old textContent-based guard read that word and dropped the footer.
  const { bodyDiv } = renderedSection("- **New: this section** — the release notes live here, with a link to the full changelog.");
  const p = bodyDiv.children.find((c) => c.classes.has("rn-link"));
  assert.ok(p, "footer link appended despite the prose mention");
  assert.equal(p.children[0].attrs.href, "https://github.com/Nokius/highpower-chargermap/blob/v0.7.6/CHANGELOG.md");
});

test("render: an empty body refuses (section stays hidden)", () => {
  const { ok } = renderedSection("   ");
  assert.equal(ok, false);
});
