#!/usr/bin/env bash
# release-ship.sh — finish a release AFTER its PR was merged to main:
# tag the merged commit, wait for CI images, make sure the GitHub Release
# (the "What's new" source of truth) exists, then upgrade the cluster.
#
#   scripts/release-ship.sh 0.7.6
#
# Run from the repo root. Requires gh, kubectl, helm; the GHCR pull token
# (GHCR_TOKEN env, or the cluster's ghcr-pull secret) to verify the images.
# A failure at any point leaves the previous version running.
set -euo pipefail
cd "$(dirname "$0")/.."

VERSION="${1:-}"
[ -n "$VERSION" ] || { echo "usage: scripts/release-ship.sh <version>"; echo "  e.g. scripts/release-ship.sh 0.7.6"; exit 2; }
VERSION="${VERSION#v}"
TAG="v${VERSION}"

REPO="Nokius/highpower-chargermap"
IMG="ghcr.io/nokius/highpower-chargermap"          # lowercase — GHCR image names must be
NS="chargermap"

for c in gh kubectl helm node curl; do command -v $c >/dev/null || { echo "✗ '$c' not found"; exit 1; }; done

# --- 0. GHCR pull token (explicit env wins; else read the cluster secret) ----
GHCR_USER=""
if [ -n "${GHCR_TOKEN:-}" ] && [[ "$GHCR_TOKEN" == *:* ]]; then
  GHCR_USER="${GHCR_TOKEN%%:*}"; GHCR_TOKEN="${GHCR_TOKEN#*:}"
fi
if [ -z "${GHCR_TOKEN:-}" ]; then
  # One physical line on purpose: inside $( ) a backslash-newline does NOT
  # continue the line, so wrapping the pipeline would truncate node's -e
  # argument mid-expression ("missing ) after argument list"), which then
  # reads as "no GHCR token" even though the secret is fine.
  PARSED="$(kubectl -n "$NS" get secret ghcr-pull -o jsonpath='{.data.\.dockerconfigjson}' 2>/dev/null | base64 -d 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const a=JSON.parse(s).auths["ghcr.io"]||{};console.log((a.username||"")+"\\n"+(a.password||""))}catch(e){}})')"
  GHCR_USER="${PARSED%%$'\n'*}"
  GHCR_TOKEN="${PARSED#*$'\n'}"
fi
# kubectl must actually reach the cluster: a missing KUBECONFIG in the
# invoking shell makes the ghcr-pull read fail *silently* (2>/dev/null),
# which then reads as "no GHCR token" and exits after nothing was done —
# the failure the v0.7.7 ship hit (2026-12-25). Fail at the door instead.
if ! kubectl -n "$NS" get secret ghcr-pull >/dev/null 2>&1; then
  echo "✗ kubectl cannot read the '$NS/ghcr-pull' secret."
  echo "  Is KUBECONFIG set for this shell? (kubectl silently falls back to"
  echo "  ~/.kube/config, which may not be the hpcm cluster.)"
  exit 1;
fi

[ -n "$GHCR_TOKEN" ] || {
  echo "✗ no GHCR token — set GHCR_TOKEN or create the cluster's ghcr-pull secret."
  echo "  (You can still tag; just verify the images by hand before deploying.)"
  exit 1;
}

# --- 1. guards ---------------------------------------------------------------
git fetch origin main -q
ahead=$(git rev-list origin/main --count --not dev)
[ "$ahead" -eq 0 ] || { echo "✗ origin/main is $ahead commit(s) ahead of dev — merge the release PR first (and pull dev to it)."; exit 1; }
if git rev-parse "refs/tags/$TAG" >/dev/null 2>&1; then
  echo "✗ tag $TAG already exists — not moving it."
  echo "  To re-cut: git tag -d $TAG && git push origin :refs/tags/$TAG   (and delete the release if wrong)"
  exit 1
fi

# the notes must exist in the tree the tag will point at — extracted with
# the SAME tool the workflow uses (HPCM_ROOT points at the tagged file).
tmpdir=$(mktemp -d)
git show origin/main:CHANGELOG.md > "$tmpdir/CHANGELOG.md" || { echo "✗ could not read CHANGELOG.md at origin/main"; rm -rf "$tmpdir"; exit 1; }
if ! body_preview=$(HPCM_ROOT="$tmpdir" node tools/release-notes.mjs "$VERSION" 2>/dev/null); then
  echo "✗ the [${VERSION}] section on origin/main has no (or empty) '### For users' notes —"
  echo "  the release would ship with no What's new content. Add the subsection to"
  echo "  CHANGELOG.md, re-merge, then re-run this script."
  rm -rf "$tmpdir"
  exit 1
fi
rm -rf "$tmpdir"
echo "✓ origin/main carries the [${VERSION}] For-users notes (preview):"
printf '%s\n' "$body_preview" | sed 's/^/    /'

# --- 2. tag + push (CI builds the images from this commit) -------------------
echo "Tagging $(git rev-parse --short origin/main) as $TAG and pushing…"
git tag "$TAG" origin/main
git push origin "$TAG"
echo "✓ $TAG pushed — CI is building: $IMG:$TAG, $IMG-api:$TAG, $IMG-frontend:$TAG"

# --- 3. wait for the images ---------------------------------------------------
# Same token dance the kubelet performs (tools/preflight-pull.sh): a classic
# PAT must NOT be sent straight as "Authorization: Bearer <pat>" on
# /v2/.../manifests — GHCR exchanges it first (Basic user:token + ?account),
# and the raw-PAT form just 404s, which reads as "images never arrived".
image_exists() {
  HPCM_USER="$GHCR_USER" HPCM_TOKEN="$GHCR_TOKEN" HPCM_PKG="$1" HPCM_TAG="$2" node -e '
    const pkg = process.env.HPCM_PKG, tag = process.env.HPCM_TAG;
    const user = process.env.HPCM_USER || "", tok = process.env.HPCM_TOKEN;
    const enc = (x) => x.replace(/:/g, "%3A").replace(/\//g, "%2F");
    (async () => {
      let t = "";
      if (tok) {
        const ex = async (mode) => {
          const url = "https://ghcr.io/token?" +
            (user ? "account=" + encodeURIComponent(user) + "&" : "") +
            "scope=" + enc("repository:" + pkg + ":pull") + "&service=ghcr.io";
          const r = await fetch(url, { headers: { Authorization: mode === "basic"
            ? "Basic " + Buffer.from(user + ":" + tok).toString("base64")
            : "Bearer " + tok } });
          const b = await r.text();
          if (r.status !== 200) return "";
          try { return JSON.parse(b).token || ""; } catch { return ""; }
        };
        t = user ? (await ex("basic")) : (await ex("bearer"));
        if (!t && user) t = await ex("bearer");
      }
      const m = await fetch("https://ghcr.io/v2/" + pkg + "/manifests/" + tag, {
        headers: { Authorization: "Bearer " + (t || "none"),
                   Accept: "application/vnd.oci.image.index.v1+json" },
      });
      process.exit(m.status === 200 ? 0 : 1);
    })();
  '
}
echo "Waiting for the three images on GHCR (≤15 min)…"
for i in $(seq 1 60); do
  if image_exists "$IMG" "$TAG" \
     && image_exists "$IMG-api" "$TAG" \
     && image_exists "$IMG-frontend" "$TAG"; then
    echo "✓ all three images are on GHCR (~$((i * 15)) s)"; break
  fi
  if [ "$i" -eq 60 ]; then
    echo "✗ images not on GHCR after 15 min — check the build workflow:"
    echo "  gh run list --workflow build-image.yml --repo $REPO --limit 3"
    exit 1
  fi
  sleep 15
done

# --- 4. the GitHub Release (the What's new source of truth) -------------------
if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
  echo "✓ GitHub Release $TAG already exists (created by the workflow)"
else
  echo "The workflow didn't create the release — creating it from the tagged tree…"
  tmpdir=$(mktemp -d)
  git show "refs/tags/$TAG:CHANGELOG.md" > "$tmpdir/CHANGELOG.md"
  body="$(HPCM_ROOT="$tmpdir" node tools/release-notes.mjs "$VERSION")"
  rm -rf "$tmpdir"
  [ -n "$body" ] || { echo "✗ no For-users body in the tagged tree — cannot create the release"; exit 1; }
  gh release create "$TAG" --title "$VERSION" --notes-file <(printf '%s\n' "$body") --repo "$REPO"
  echo "✓ GitHub Release $TAG created"
fi
gh release view "$TAG" --repo "$REPO" --json url -q .url
rel_body="$(gh release view "$TAG" --repo "$REPO" --json body -q .body)"
[ -n "$rel_body" ] || { echo "✗ the release body is empty — the What's new section would render nothing"; exit 1; }
echo "✓ release body non-empty — the sources page will render it"

# --- 5. sync dev back to main -------------------------------------------------
git checkout -q dev
git merge -q origin/main
git push -q origin dev
echo "✓ dev synced to main (clean base for the next release)"

# --- 6. deploy -----------------------------------------------------------------
echo
echo "Deploying to '$NS' (pre-flight pull first)…"
GHCR_TOKEN="***" bash tools/preflight-pull.sh -n "$NS" -f deploy/values.yaml
helm upgrade "$NS" ./charge-map-chart -f deploy/values.yaml -n "$NS"
kubectl -n "$NS" rollout status deploy/$NS-charge-map-frontend --timeout=120s \
  || { echo "✗ frontend rollout did not finish — kubectl -n $NS get pods; helm rollback $NS -n $NS"; exit 1; }
kubectl -n "$NS" rollout status deploy/$NS-charge-map-api --timeout=120s 2>/dev/null || true
echo
kubectl -n "$NS" get pods -o wide
echo
echo "Live smoke: open https://hpcm.nokius.net/sources.html → 'What's new $TAG' under Support the project."
echo "Done: v${VERSION} is live."
