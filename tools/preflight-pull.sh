#!/usr/bin/env bash
# preflight-pull.sh — verify every image the next `helm upgrade` will pull is
# reachable with the credential that will actually do the pulling.
#
# Failure mode this exists to catch (issue-127, 2026-12-25): a private image
# package + a pod spec/secret that cannot read it. Today that surfaces *after*
# the upgrade, as pods in ImagePullBackOff. This script resolves each image
# the same way a kubelet does (token exchange → manifest GET) *before* the
# upgrade and exits non-zero on the first miss.
#
# Usage:
#   GHCR_TOKEN=... bash tools/preflight-pull.sh [-f deploy/values.yaml] [-n chargermap]
#
# Credential resolution (first hit wins):
#   1. $GHCR_TOKEN in the environment
#   2. the release's ghcr-pull secret in the target namespace (needs a
#      working KUBECONFIG + kubectl) — i.e. exactly what the pods will use
#
# No secret is ever written to disk or logged.

set -euo pipefail

NS="chargermap"
VALUES=()
while [ $# -gt 0 ]; do
  case "$1" in
    -n) NS="$2"; shift 2;;
    -f) VALUES+=("-f" "$2"); shift 2;;
    *)  echo "unknown arg: $1" >&2; exit 2;;
  esac
done

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TOKEN="${GHCR_TOKEN:-}"
TOKEN_SOURCE="environment"

# js-yaml is a devDependency (used by the render gate); it is in node_modules
# anywhere the operator runs the repo from. Fall back to a quote-aware line
# scan only when it is missing.
parse_images() {
  if [ -f "$ROOT/node_modules/js-yaml/index.js" ]; then
    printf '%s\n' "$1" | HPCM_ROOT="$ROOT" node -e '
      const { createRequire } = require("node:module");
      const yaml = createRequire(process.env.HPCM_ROOT + "/package.json")("js-yaml");
      let s = "";
      process.stdin.on("data", (d) => (s += d)).on("end", () => {
        const seen = new Set();
        const walk = (o) => {
          if (!o || typeof o !== "object") return;
          if (typeof o.image === "string" && o.image && !o.image.includes("{{")) seen.add(o.image);
          for (const v of Object.values(o)) walk(v);
        };
        for (const doc of yaml.loadAll(s)) walk(doc);
        [...seen].sort().forEach((i) => console.log(i));
      });
    '
  else
    # quote-aware fallback: `image: "ghcr.io/..."` or `image: ghcr.io/...`
    printf '%s\n' "$1" | grep -E '^[[:space:]]+image:' | sed -E 's/^[[:space:]]+image:[[:space:]]*//; s/[[:space:]]+$//' | tr -d "'\"" | grep -vE '^[{[:space:]]'
  fi
}

if [ -z "$TOKEN" ]; then
  if command -v kubectl >/dev/null 2>&1; then
    B64="$(kubectl -n "$NS" get secret ghcr-pull -o jsonpath='{.data.\.dockerconfigjson}' 2>/dev/null || true)"
    if [ -n "$B64" ]; then
      TOKEN="$(node -e '
        const s = process.argv[1];
        const cfg = JSON.parse(Buffer.from(s, "base64").toString());
        const a = (cfg.auths || {})["ghcr.io"] || Object.values(cfg.auths || {})[0];
        process.stdout.write(a.base64 ? Buffer.from(a.base64, "base64").toString() : (a.password || ""));
      ' "$B64")"
      TOKEN_SOURCE="cluster secret ghcr-pull (namespace $NS)"
    fi
  fi
fi

# Images are whatever the chart renders with the operator's overlay — the
# exact set the upgrade will try to pull.
RENDERED="$(helm template chargermap "$ROOT/charge-map-chart" -n "$NS" "${VALUES[@]}")"
IMAGES="$(parse_images "$RENDERED" | grep -E '^[a-z0-9.-]+/')"

if [ -z "$IMAGES" ]; then
  echo "ERROR: no image refs found in the rendered chart" >&2
  exit 2
fi

# Unique package+tag pairs (drop per-pod repetition)
UNIQUE="$(printf "%s\n" "$IMAGES" | sort -u)"

echo "Pull preflight — credential: $TOKEN_SOURCE"
echo "Images from rendered chart:"
printf '%s\n' "$UNIQUE" | sed 's/^/  /'
echo

FAIL=0
while IFS= read -r img; do
  [ -z "$img" ] && continue
  repo="${img%:*}"          # ghcr.io/owner/name
  tag="${img##*:}"
  scope="repository:${repo#ghcr.io/}:pull"
  # Exactly the kubelet dance: exchange (with or without auth) → manifest GET.
  AUTH=""
  [ -n "$TOKEN" ] && AUTH="Authorization: Bearer $TOKEN"
  TOKRESP="$(curl -fsS -H "$AUTH" "https://ghcr.io/token?scope=${scope//\//%3A}&service=ghcr.io" 2>/dev/null || true)"
  PULLTOK="$(node -e '
    let s = process.argv[1];
    try { const j = JSON.parse(s); process.stdout.write(j.token || ""); } catch {}
  ' "$TOKRESP")"
  CODE="$(curl -s -o /dev/null -w "%{http_code}" \
    -H "Authorization: Bearer ${PULLTOK:-none}" \
    -H "Accept: application/vnd.oci.image.index.v1+json" \
    "https://ghcr.io/v2/${repo#ghcr.io/}/manifests/$tag")"
  if [ "$CODE" = "200" ]; then
    echo "  OK   $img"
  else
    echo "  FAIL $img  (manifest HTTP $CODE with $TOKEN_SOURCE)"
    FAIL=1
  fi
done <<< "$UNIQUE"

echo
if [ "$FAIL" -ne 0 ]; then
  cat <<'EOF'
PRE-FLIGHT FAILED — do not run `helm upgrade` yet.
For each FAIL: the image package is not readable by this credential.
Either (a) grant the token read on the package (packages: read / public),
or (b) make the image package public, or (c) fix the image reference.
EOF
  exit 1
fi
echo "All images resolvable — safe to helm upgrade."
