#!/usr/bin/env bash
# public-scrub.sh — one-time git history sanitisation for the
# highpower-chargermap repository. Run BEFORE the repo goes public.
# REHEARSED and verified 2026-12-24 on a throwaway clone (issue-103):
#   gitleaks (pinned config) over the rewritten history -> 0 leaks,
#   all three raw values -> 0 blobs, 42/42 tests pass on the new history.
#
# WHAT IT DOES
#   Replaces the leaked credential values (substrings) everywhere in git
#   history — all refs, tags, all commits — with self-describing
#   placeholders like "[REDACTED:AT_LADESTELLEN_API_KEY]" via
#   `git filter-repo --replace-text`. The commit graph, messages, versions
#   and the rest of each file are preserved.
#
#   The three values (exact values live in the local-only scrub values file
#   next to this script — deliberately none of them are written here):
#     AT_LADESTELLEN_API_KEY  the old Austria key (the one that was in .env
#                             before rotation)
#     SE_ECO_MOVEMENT_TOKEN   the removed SE fallback-URL token; its value
#                             exists only in pre-scrub history, so capture
#                             it from a pre-scrub clone:
#                               git show <old-dev>:app/providers/se-trafficdata.js
#                               | grep -oP 'token=\K[A-Za-z0-9_-]+' | head -1
#     GB_OSPREY_USERNAME      the login that issue-088 quoted verbatim in a
#                             pre-scrub commit (it is the .env value); it
#                             also appears in the git history of that issue
#                             file:  git show <old-main>:<that issue file>
#
# PREREQUISITES (do these BEFORE running):
#   - The old credentials are INVALID at the issuers (rotation). A history
#     rewrite cannot make GitHub forget pre-rewrite commits; revocation is
#     what actually contains the exposure — the scrub makes fresh clones clean.
#   - No other clones/forks exist (true: single owner, private, pre-public).
#   - git-filter-repo is available (single stdlib-only file:
#       curl -sSL -o git-filter-repo https://raw.githubusercontent.com/newren/git-filter-repo/master/git-filter-repo
#       chmod +x git-filter-repo)
#
# HOW TO RUN (safely, on a throwaway clone):
#   1. git clone <repo> /tmp/scrub-run && cd /tmp/scrub-run
#   2. Create tools/scrub-values.txt (git-ignored), one `KEY=value` per
#      line for the three keys above. EXACT values, no quotes, no trailing
#      whitespace. This file holds credentials: never commit it.
#   3. ./tools/public-scrub.sh /tmp/scrub-run
#   4. VERIFY inside /tmp/scrub-run before pushing anything:
#        <gitleaks> detect -s . -c .gitleaks.toml --log-opts='--all'   # 0 leaks
#        git grep -F '<value-prefix>' $(git rev-list --all)            # nothing
#        npm test                                                       # 42/42
#   5. Force-push EVERY ref from /tmp/scrub-run (filter-repo rewrote all
#      refs and removed the origin remote, so re-add it first):
#        git remote add origin <remote-url>
#        git push --force origin main dev feat/responsive-design \
#            feat/v0.6.1-quality-audit feat/v0.7.1-bug-fixes
#        git push --force --tags origin
#   6. Re-clone the real working repo from origin (.env is git-ignored, so
#      re-cloning loses nothing tracked — but copy .env over first).
#   7. shred -u tools/scrub-values.txt
#
# NOTES
#   - All branch/tag SHAs change (that is the point). Links to pre-rewrite
#     commits (CI history, issue references) will show "unknown object id" —
#     expected.
#   - GitHub keeps pre-rewrite commits server-side for a while even after a
#     force-push (unreachable from any ref; they fall off over time). Hence
#     the mandatory rotation first.
#   - Placeholder choice matters: a bare token-shaped placeholder
#     (e.g. `token=<38 alphanumerics>`) re-trips the url-embedded-token
#     gitleaks rule. The bracketed "[REDACTED:VAR]" form does not (brackets
#     are not in the rule's character class) and reads well in history.

set -euo pipefail

REPO_DIR="${1:?usage: $0 /path/to/scrub-clone}"
cd "$REPO_DIR"

FR="$(dirname "$0")/git-filter-repo"
# Fallback: a git-filter-repo installed on PATH (pip/apt) works just as well.
if [ ! -f "$FR" ]; then
  if command -v git-filter-repo >/dev/null 2>&1; then
    FR="$(command -v git-filter-repo)"
  else
    echo "ERROR: git-filter-repo not found next to this script or on PATH"
    echo "  download the single file: see the header comment of this script"
    exit 1
  fi
fi
if [ -f "$FR" ]; then chmod +x "$FR"; fi

VALUES_FILE="$(dirname "$0")/scrub-values.txt"
[ -f "$VALUES_FILE" ] || { echo "ERROR: values file not found at $VALUES_FILE"; exit 1; }

# Build the --replace-text map:  <exact-value>==>[REDACTED:KEY]
map="$(mktemp)"
while IFS= read -r line; do
  [ -z "$line" ] && continue
  k="${line%%=*}"; v="${line#*=}"
  [ -n "$k" ] && [ -n "$v" ] || { echo "ERROR: malformed line in $VALUES_FILE: $line"; exit 1; }
  printf '%s==>[REDACTED:%s]\n' "$v" "$k" >> "$map"
done < "$VALUES_FILE"

echo "== replacement map (values abbreviated) =="
sed -E 's/^([^\]]{8}).*$/\1… (line)/' "$map"

# Preflight: every value must actually occur in history, otherwise the
# replacement is a no-op and something is mis-scoped.
while IFS= read -r line; do
  v="${line%%==>*}"
  n=$(git grep -F -l "$v" $(git rev-list --all) 2>/dev/null | wc -l)
  echo "  preflight $(printf '%s' "$v" | cut -c1-8)… : $n blobs contain the value"
  [ "$n" -gt 0 ] || { echo "ERROR: value not found in history — check the map"; rm -f "$map"; exit 1; }
done < "$map"

# --force: required on a clone with an origin (filter-repo refuses otherwise;
# it also drops the origin remote, which the operator re-adds when pushing).
"$FR" --force --replace-text "$map"

# Purge local traces of the old objects (reflog + gc) so nothing resurfaces.
git reflog expire --expire=now --all
git gc --prune=now --aggressive
rm -f "$map"

echo
echo "== rewrite complete in $REPO_DIR =="
echo "VERIFY before pushing anything:"
echo "  1) gitleaks over full history -> 0 leaks:"
echo "       <pinned gitleaks> detect -s . -c .gitleaks.toml --log-opts='--all'"
echo "  2) raw values across all refs -> nothing:"
echo "       git grep -F '<value-prefix>' \$(git rev-list --all)"
echo "  3) test suite still green:  npm test"
echo
echo "Then force-push EVERY ref (filter-repo removed the origin remote):"
echo "  git remote add origin <remote-url>"
echo "  git push --force origin main dev feat/responsive-design feat/v0.6.1-quality-audit feat/v0.7.1-bug-fixes"
echo "  git push --force --tags origin"
echo "Finally: shred -u tools/scrub-values.txt"
