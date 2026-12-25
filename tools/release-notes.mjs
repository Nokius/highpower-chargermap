#!/usr/bin/env node
/**
 * Extracts the user-facing release notes from CHANGELOG.md for a version.
 *
 * Convention: a release section ("## [0.7.6]") carries a "### For users"
 * subsection as its LAST subsection — everything from that heading to the
 * next "## " header is the user-facing body (plain markdown, "- " bullets
 * with **bold** leads). It is the single source of truth: the GitHub Release
 * is created from it at tag time (build-image.yml), and the sources page's
 * "What's new" section renders that release body at page load
 * (public/js/release-notes.js). No second notes file, no per-release file.
 *
 * Usage: node tools/release-notes.mjs <version>
 *   <version>  without the "v" ("0.7.6"); matches "## [0.7.6]"
 * Prints the body to stdout (empty + exit 1 when the section or the
 * subsection is missing — the caller decides what "empty" means).
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = process.env.HPCM_ROOT || join(dirname(fileURLToPath(import.meta.url)), "..");
const text = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8");
const version = process.argv[2];
if (!version) {
  console.error("usage: release-notes.mjs <version>   e.g. 0.7.6");
  process.exit(2);
}

const header = version === "unreleased" ? "Unreleased" : version.replace(/\./g, "\\.");
const label = version === "unreleased" ? "Unreleased" : version;
const sectionRe = new RegExp(`^## \\[${header}\\][^\n]*$`, "m");
const m = text.match(sectionRe);
if (!m) {
  console.error(`no "## [${label}]" section in CHANGELOG.md`);
  process.exit(1);
}

// the section runs to the next version header ("## " with a space — "### "
// subsections belong to the section, only a new "## [x]" ends it)
const rest = text.slice(m.index + m[0].length);
const nextHeader = rest.search(/^## /m);
const section = nextHeader >= 0 ? rest.slice(0, nextHeader) : rest;

const um = section.match(/^### For users\s*$/m);
if (!um) {
  console.error(`"## [${label}]" has no "### For users" subsection`);
  process.exit(1);
}

// the body runs to the next heading of ANY level (### or ##) — a dev
// subsection placed after "For users" must not leak into the release
const after = um.index + um[0].length;
const nextSub = section.slice(after).search(/^##[# ]/m);
const end = nextSub >= 0 ? after + nextSub : section.length;
const body = section
  .slice(um.index + um[0].length, end)
  .split("\n")
  .map((l) => l.trimEnd())
  .join("\n")
  .trim();

if (!body) {
  console.error(`"### For users" under "## [${label}]" is empty`);
  process.exit(1);
}
process.stdout.write(body + "\n");
