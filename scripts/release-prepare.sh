#!/usr/bin/env bash
# release-prepare.sh — cut a release on dev: verify the "For users" notes,
# run the full test gate, THEN close Unreleased, bump versions, and commit.
#
#   scripts/release-prepare.sh 0.7.6 "HDV view + license column"
#
# Safety: nothing is modified until the notes exist AND the tests pass. A
# failure at any check leaves the working tree exactly as it was.
#
# Then:  git push origin dev && gh pr create  →  human reviews → merge.
#        scripts/release-ship.sh 0.7.6        (after the merge landed)
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="${1:-}"
DESC="${2:-}"
[ -n "$VERSION" ] || { echo "usage: scripts/release-prepare.sh <version> [short description]"; echo "  e.g. scripts/release-prepare.sh 0.7.6 \"HDV view + license column\""; exit 2; }
VERSION="${VERSION#v}"

# --- guards ------------------------------------------------------------------
[ -z "$(git status --porcelain)" ] || { echo "✗ working tree not clean — commit or stash first"; exit 1; }
branch=$(git rev-parse --abbrev-ref HEAD)
[ "$branch" = "dev" ] || { echo "✗ on '$branch', expected dev (prepare runs on dev)"; exit 1; }

OLD=$(node -p "require('./package.json').version")
[ "$OLD" != "$VERSION" ] || { echo "✗ package.json is already at $VERSION — nothing to prepare"; exit 1; }
echo "Preparing release v$VERSION (from $OLD)"

# --- 1. the user-facing notes exist (preview them) — before touching anything -
# The notes are written in Unreleased as the release develops; closing it makes
# them the [version] section. So we preview/read them from Unreleased now.
echo
echo "User-facing notes that will become the GitHub Release (from Unreleased):"
echo "────────────────────────────────────────────────────────────"
if ! node tools/release-notes.mjs unreleased; then
  echo "────────────────────────────────────────────────────────────"
  echo "✗ the [Unreleased] section has no '### For users' subsection (or it's empty)."
  echo "  Add 3–6 plain-language bullets at the END of that section in CHANGELOG.md"
  echo "  (no issue numbers, no file names), then re-run this script."
  exit 1
fi
echo "────────────────────────────────────────────────────────────"

# --- 2. the full test gate — still before touching anything -------------------
echo
echo "Running the test gate (this is what CI will re-run)…"
npm run --silent test
npm run --silent test:chart
npm run --silent test:ui
echo "✓ all tests green"

# --- 3. now, and only now, make the changes -----------------------------------
# 3a. CHANGELOG: the original "## [Unreleased]" header (sitting right above
# the in-development content) is renamed to [version]; a fresh, empty
# "## [Unreleased]" is inserted at the very top of the file (after the
# title) — so the content ends up under the renamed header, and next
# release's notes go into the new empty section.
node - "$VERSION" "$DESC" <<'EOF'
const v = process.argv[2];
const desc = process.argv[3] || "";
const fs = require("fs");
let s = fs.readFileSync("CHANGELOG.md", "utf8");
const re = /^## \[Unreleased\]\s*$/m;
if (!re.test(s)) throw new Error("no standalone '## [Unreleased]' header");
const today = new Date().toISOString().slice(0, 10);
s = s.replace(re, () => `## [${v}] - ${today}${desc ? " — " + desc : ""}`);
s = s.replace(/^# .*\n/m, (m) => m + "\n## [Unreleased]\n");  // fresh empty section at the top
fs.writeFileSync("CHANGELOG.md", s);
console.log(`  changelog: Unreleased closed as [${v}]; fresh empty Unreleased opened at the top`);
EOF

# 3b. bump the version everywhere (including the local, git-ignored deploy
# overlay — its tag overrides would otherwise keep pulling the old image)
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
let overlayNote = `  versions: package.json ${old} → ${v}, ${n} image tags in values.yaml, Chart.yaml ${m[1]}.${m[2]}.${m[3]} → ${next}`;
if (fs.existsSync("deploy/values.yaml")) {
  let ov = fs.readFileSync("deploy/values.yaml", "utf8");
  const on = ov.split(`tag: "v${old}"`).length - 1;
  if (on > 0) {
    fs.writeFileSync("deploy/values.yaml", ov.split(`tag: "v${old}"`).join(`tag: "v${v}"`));
    overlayNote += `; deploy/values.yaml (local overlay) ${on} tags`;
  }
}
console.log(overlayNote);
EOF

# --- 4. sanity: the just-closed section must now carry the notes --------------
# Catches the class of bug where the rewrite moved the content to the wrong
# section. Roll the tree back so we never commit a broken state.
if ! node tools/release-notes.mjs "$VERSION" >/dev/null; then
  echo "✗ the [${VERSION}] section does not carry the For-users notes after the rewrite — aborting."
  git checkout -- .
  exit 1
fi
echo "✓ the [${VERSION}] section carries the release notes"

# --- 5. commit -----------------------------------------------------------------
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
