#!/usr/bin/env bash
# release-prepare.sh — cut a release on dev: close Unreleased, bump versions,
# verify the "For users" notes, run the full test gate, commit.
#
#   scripts/release-prepare.sh 0.7.6 "HDV view + license column"
#
# Then:  git push origin dev && gh pr create  →  human reviews → merge.
#        scripts/release-ship.sh 0.7.6        (after the merge landed)
#
# What this does (in order):
#   1. guards: clean tree, on dev, gh available
#   2. CHANGELOG.md: "## [Unreleased]" becomes "## [0.7.6] - <date> — <desc>"
#      and a fresh empty "## [Unreleased]" is opened above it
#   3. verifies the section carries a non-empty "### For users" subsection
#      (tools/release-notes.mjs — the single source of truth for the
#      sources page's "What's new" and for the GitHub Release created at
#      tag time) and prints a preview of exactly what users will see
#   4. bumps: package.json, package-lock.json, values.yaml image tags,
#      Chart.yaml (patch)
#   5. runs the full test gate (node suites, chart render, playwright)
#   6. commits. Nothing is pushed — you push, open the PR, and merge.
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="${1:-}"
DESC="${2:-}"
[ -n "$VERSION" ] || { echo "usage: scripts/release-prepare.sh <version> [short description]"; echo "  e.g. scripts/release-prepare.sh 0.7.6 \"HDV view + license column\""; exit 2; }
VERSION="${VERSION#v}"

# --- guards ---------------------------------------------------------------
[ -z "$(git status --porcelain)" ] || { echo "✗ working tree not clean — commit or stash first"; exit 1; }
branch=$(git rev-parse --abbrev-ref HEAD)
[ "$branch" = "dev" ] || { echo "✗ on '$branch', expected dev (prepare runs on dev)"; exit 1; }
command -v gh >/dev/null || echo "⚠ gh not found — fine now, needed later for the PR"

OLD=$(node -p "require('./package.json').version")
[ "$OLD" != "$VERSION" ] || { echo "✗ package.json is already at $VERSION — nothing to prepare"; exit 1; }
echo "Preparing release v$VERSION (from $OLD)"

# --- 1. close Unreleased, open a fresh one ---------------------------------
node - "$VERSION" "$DESC" <<'EOF'
const [v, desc] = [process.argv[2], process.argv[3] || ""];
const fs = require("fs");
let s = fs.readFileSync("CHANGELOG.md", "utf8");
if (!/^## \[Unreleased\]\s*$/m.test(s)) {
  throw new Error("no standalone '## [Unreleased]' header — close it out by hand first");
}
const today = new Date().toISOString().slice(0, 10);
s = s.replace(/^## \[Unreleased\]\s*$/m,
  `## [${v}] - ${today}${desc ? " — " + desc : ""}\n\n## [Unreleased]`);
fs.writeFileSync("CHANGELOG.md", s);
console.log(`  changelog: Unreleased closed as [${v}], fresh Unreleased opened`);
EOF

# --- 2. the user-facing notes exist (and preview them) ---------------------
echo
echo "User-facing notes that will become the GitHub Release:"
echo "──────────────────────────────────────────────────────"
if ! node tools/release-notes.mjs "$VERSION"; then
  echo
  echo "✗ no (or empty) '### For users' subsection in the [${VERSION}] section."
  echo "  Add 3–6 plain-language bullets at the END of the section in CHANGELOG.md"
  echo "  (no issue numbers, no file names), then re-run this script."
  exit 1
fi
echo "──────────────────────────────────────────────────────"

# --- 3. bump the version everywhere ----------------------------------------
node - "$OLD" "$VERSION" <<'EOF'
const [old, v] = [process.argv[2], process.argv[3]];
const fs = require("fs");
let pkg = fs.readFileSync("package.json", "utf8");
if (!pkg.includes(`"version": "${old}"`)) throw new Error("package.json version mismatch");
fs.writeFileSync("package.json", pkg.replace(`"version": "${old}"`, `"version": "${v}"`));
let lock = fs.readFileSync("package-lock.json", "utf8");
if (lock.includes(`"version": "${old}"`))
  fs.writeFileSync("package-lock.json", lock.replace(`"version": "${old}"`, `"version": "${v}"`));
let vals = fs.readFileSync("charge-map-chart/values.yaml", "utf8");
const n = vals.split(`tag: "v${old}"`).length - 1;
if (n === 0) throw new Error(`no image tag "v${old}" in values.yaml`);
fs.writeFileSync("charge-map-chart/values.yaml", vals.split(`tag: "v${old}"`).join(`tag: "v${v}"`));
let chart = fs.readFileSync("charge-map-chart/Chart.yaml", "utf8");
const m = chart.match(/^version: (\d+)\.(\d+)\.(\d+)/m);
if (!m) throw new Error("Chart.yaml version not found");
const next = [m[1], m[2], Number(m[3]) + 1].join(".");
fs.writeFileSync("charge-map-chart/Chart.yaml", chart.replace(/^version: \d+\.\d+\.\d+/m, `version: ${next}`));
console.log(`  versions: package.json ${old} → ${v}, ${n} image tags in values.yaml, Chart.yaml ${m[1]}.${m[2]}.${m[3]} → ${next}`);
EOF

# --- 4. the full test gate --------------------------------------------------
echo
echo "Running the test gate (this is what CI will re-run)…"
npm run --silent test
npm run --silent test:chart
npm run --silent test:ui
echo "✓ all tests green"

# --- 5. commit ---------------------------------------------------------------
git add -A
git commit -q -m "Release v${VERSION}: close Unreleased, bump versions" \
  -m "package.json / package-lock.json / values.yaml image tags / Chart.yaml;
the [${VERSION}] section carries the For-users notes previewed above."
echo
echo "✓ committed on dev: $(git log --oneline -1)"
echo
echo "Next steps:"
echo "  git push origin dev"
echo "  gh pr create --base main --head dev --title \"Release v${VERSION}\""
echo "  …human review, merge, then:  scripts/release-ship.sh ${VERSION}"
