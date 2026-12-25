#!/usr/bin/env bash
# preflight-pull.sh — verify every image the next `helm upgrade` will pull is
# reachable with the credential that will actually do the pulling.
#
# (issue-127) This performs the kubelet's own pull dance — token exchange →
# manifest GET — BEFORE the upgrade, so a bad credential is caught in seconds
# instead of as pods in ImagePullBackOff five minutes into the rollout.
#
# Usage:
#   GHCR_TOKEN="user:token" bash tools/preflight-pull.sh [-n chargermap] [-f deploy/values.yaml]
#
# Credential resolution (first hit wins):
#   1. $GHCR_TOKEN in the environment — a bare token, or the docker/buildah
#      form `username:token`. The two matter: GHCR's /token endpoint takes
#      `Authorization: Basic base64(user:token)` plus ?account=user and
#      REJECTS a classic PAT presented as Bearer. A 401 at exchange with a
#      Bearer-shaped request is a request-mode problem, not a token problem.
#   2. the release's `ghcr-pull` secret in the target namespace (needs a
#      working KUBECONFIG + kubectl) — i.e. exactly what the pods will use.
#      Its .dockerconfigjson must carry an auths entry keyed by the registry
#      host `ghcr.io`; a key of `https://ghcr.io` (the docker-login footgun)
#      never matches the image's registry and is silently ignored by the
#      kubelet. We detect that and say so instead of letting it 401 later.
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
GHCR_USER=""
GHCR_TOKEN=""
TOKEN_SOURCE="none — anonymous pull only"

if [ -n "${GHCR_TOKEN:-}" ]; then
  GHCR_TOKEN="${GHCR_TOKEN}"
  if [[ "$GHCR_TOKEN" == *:* ]]; then
    GHCR_USER="${GHCR_TOKEN%%:*}"
    GHCR_TOKEN="${GHCR_TOKEN#*:}"
  fi
  TOKEN_SOURCE="environment GHCR_TOKEN"
elif command -v kubectl >/dev/null 2>&1; then
  B64="$(kubectl -n "$NS" get secret ghcr-pull -o jsonpath='{.data.\.dockerconfigjson}' 2>/dev/null || true)"
  if [ -n "$B64" ]; then
    PARSED="$(node -e '
      const cfg = JSON.parse(Buffer.from(process.argv[1], "base64").toString());
      const a = cfg.auths && cfg.auths["ghcr.io"];
      if (!a) {
        const keys = Object.keys(cfg.auths || {});
        process.stderr.write((keys.includes("https://ghcr.io")
          ? "auths is keyed \"https://ghcr.io\" — the kubelet matches the image registry (\"ghcr.io\") against this key, finds no match, and silently ignores the secret (anonymous pull). Rebuild it with the key \"ghcr.io\".\n"
          : "no \"ghcr.io\" entry in auths (found: " + (keys.join(", ") || "(none)") + ").\n"));
        process.exit(3);
      }
      let user = a.username || "", pass = a.password || "";
      if (!pass && a.auth) {
        const c = Buffer.from(a.auth, "base64").toString();
        const i = c.indexOf(":");
        user = user || c.slice(0, i);
        pass = c.slice(i + 1);
      }
      if (!pass) { process.stderr.write("the ghcr.io entry carries no usable credential\n"); process.exit(4); }
      process.stdout.write(user + "\n" + pass);
    ' "$B64")" || {
      echo "ERROR: the $NS/ghcr-pull secret cannot be used to pull from ghcr.io." >&2
      exit 2
    }
    GHCR_USER="${PARSED%%$'\n'*}"
    GHCR_TOKEN="${PARSED#*$'\n'}"
    TOKEN_SOURCE="cluster secret ghcr-pull (namespace $NS)"
  fi
fi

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
    printf '%s\n' "$1" | grep -E '^[[:space:]]+image:' | sed -E 's/^[[:space:]]+image:[[:space:]]*//; s/[[:space:]]+$//' | tr -d "'\"" | grep -vE '^[{[:space:]]'
  fi
}

# Images are whatever the chart renders with the operator's overlay — the
# exact set the upgrade will try to pull.
RENDERED="$(helm template chargermap "$ROOT/charge-map-chart" -n "$NS" "${VALUES[@]}")"
IMAGES="$(parse_images "$RENDERED" | grep -E '^[a-z0-9.-]+/')"

if [ -z "$IMAGES" ]; then
  echo "ERROR: no image refs found in the rendered chart" >&2
  exit 2
fi

UNIQUE="$(printf "%s\n" "$IMAGES" | sort -u)"

echo "Pull preflight — credential: $TOKEN_SOURCE"
echo "Images from rendered chart:"
printf '%s\n' "$UNIQUE" | sed 's/^/  /'
echo

check_one() {
  HPCM_USER="$GHCR_USER" HPCM_TOKEN="$GHCR_TOKEN" node -e '
    const pkgTag = process.argv[1];
    const [full, tag] = [pkgTag.slice(0, pkgTag.lastIndexOf(":")), pkgTag.slice(pkgTag.lastIndexOf(":") + 1)];
    const pkg = full.replace(/^ghcr\.io\//, ""); // scope/paths use owner/name, no registry host
    const user = process.env.HPCM_USER || "";
    const tok = process.env.HPCM_TOKEN || "";
    // Whole-scope encoding: ":" -> %3A, "/" -> %2F. (A naive replace of "/"
    // with "%3A" turns the scope into a nonsense name the registry refuses.)
    const enc = (s) => s.replace(/:/g, "%3A").replace(/\//g, "%2F");
    const scope = "repository:" + pkg + ":pull";
    (async () => {
      const exchange = async (mode) => {
        const url = "https://ghcr.io/token?" +
          (user ? "account=" + encodeURIComponent(user) + "&" : "") +
          "scope=" + enc(scope) + "&service=ghcr.io";
        const headers = { Authorization: mode === "basic"
          ? "Basic " + Buffer.from(user + ":" + tok).toString("base64")
          : "Bearer " + tok };
        const r = await fetch(url, { headers });
        const body = await r.text();
        if (r.status !== 200) return { ok: false, status: r.status, body: body.slice(0, 120) };
        let t = "";
        try { t = JSON.parse(body).token || ""; } catch {}
        return { ok: !!t, token: t };
      };
      const manifest = async (pulltok) => {
        const m = await fetch("https://ghcr.io/v2/" + pkg + "/manifests/" + tag, {
          headers: { Authorization: "Bearer " + (pulltok || "none"), Accept: "application/vnd.oci.image.index.v1+json" },
        });
        return m.status;
      };
      if (tok) {
        // Real pulls (docker/buildah/kubelet) present credentials as Basic
        // user:token with ?account=user; the endpoint rejects Bearer for
        // classic PATs, so that form is first and Bearer only a fallback.
        let e = user ? await exchange("basic") : await exchange("bearer");
        if (!e.ok && user) e = await exchange("bearer");
        if (!e.ok) { console.log("FAIL " + pkg + ":" + tag + "  (token exchange HTTP " + e.status + ": " + e.body + ")"); process.exit(1); }
        const code = await manifest(e.token);
        console.log((code === 200 ? "OK   " : "FAIL ") + pkg + ":" + tag + (code === 200 ? "" : "  (manifest HTTP " + code + ")"));
        process.exit(code === 200 ? 0 : 1);
      }
      const code = await manifest("");
      console.log((code === 200 ? "OK   " : "FAIL ") + pkg + ":" + tag + (code === 200 ? " (anonymous)" : "  (manifest HTTP " + code + " — no credential configured)"));
      process.exit(code === 200 ? 0 : 1);
    })();
  ' "$1"
}

FAIL=0
while IFS= read -r img; do
  [ -z "$img" ] && continue
  check_one "$img" || FAIL=1
  sleep 1   # be gentle with the token endpoint's rate limits
done <<< "$UNIQUE"

echo
if [ "$FAIL" -ne 0 ]; then
  cat <<'EOF'
PRE-FLIGHT FAILED — do not run `helm upgrade` yet.
For each FAIL above:
  - "token exchange HTTP 401" with a known username+token => check the token
    is not expired/revoked, or that its account can read the package.
  - "manifest HTTP 404" => the tag does not exist under that name (wrong
    owner case, or the CI push has not landed yet).
  - "manifest HTTP 403" with a valid exchange => the package is private and
    this credential lacks read on it (make it public or grant read).
EOF
  exit 1
fi
echo "All images resolvable — safe to helm upgrade."
