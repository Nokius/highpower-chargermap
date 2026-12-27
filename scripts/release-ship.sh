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

# --- 0. GHCR pull credentials (explicit env wins; else read the cluster) ----
# The probe reads a small JSON credential file and parses it in node. The
# previous version printed "user\n token" to stdout and split it in bash
# (${PARSED%%$'\n'*}) — but inside a single-quoted bash line the JS string
# "\n" is a literal backslash+n, NOT a linefeed, so the split never happened,
# the "user" became the whole garbage string and every probe 401'd: the wait
# loop spun its full 15 minutes with the images sitting on GHCR (the v0.7.7
# ship, 2026-12-25; issue 138's sibling). No string-splitting = no failure.
GHCR_CRED_FILE="$(mktemp)"
trap 'rm -f "$GHCR_CRED_FILE"' EXIT
if [ -n "${GHCR_TOKEN:-}" ]; then
  # explicit env: "user:token" (a bare token = empty username)
  node -e 'const [u,t]=process.argv[1].includes(":")?process.argv[1].split(":"):["",process.argv[1]];require("fs").writeFileSync(process.env.HPCM_CRED,JSON.stringify({auths:{"ghcr.io":{username:u,password:t}}}))' "$GHCR_TOKEN" HPCM_CRED="$GHCR_CRED_FILE"
else
  # a missing KUBECONFIG in the invoking shell makes this read fail *silently*
  # (kubectl falls back to ~/.kube/config, which is not the hpcm cluster),
  # which then looks like "no token". Fail at the door instead.
  if ! kubectl -n "$NS" get secret ghcr-pull >/dev/null 2>&1; then
    echo "✗ kubectl cannot read the '$NS/ghcr-pull' secret."
    echo "  Is KUBECONFIG set for this shell? (kubectl silently falls back to"
    echo "  ~/.kube/config, which may not be the hpcm cluster.)"
    exit 1
  fi
  kubectl -n "$NS" get secret ghcr-pull -o jsonpath='{.data.\.dockerconfigjson}' 2>/dev/null | base64 -d > "$GHCR_CRED_FILE"
fi
[ -s "$GHCR_CRED_FILE" ] || {
  echo "✗ no GHCR credentials — set GHCR_TOKEN or create the cluster's ghcr-pull secret."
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
  HPKG_CRED="$GHCR_CRED_FILE" HPCM_PKG="$1" HPCM_TAG="$2" node -e '
    const pkg = process.env.HPCM_PKG.replace(/^ghcr\.io\//, ""), tag = process.env.HPCM_TAG;
    // The credential comes from a JSON file (parsed here, not split in bash —
    // see the token-source note above): {"auths":{"ghcr.io":{"username","password"}}},
    // the dockerconfigjson the ghcr-pull secret / the kubelet use.
    const creds = JSON.parse(require("fs").readFileSync(process.env.HPKG_CRED, "utf8"));
    const a = creds.auths?.["ghcr.io"] || {};
    const user = a.username || "", tok = a.password || "";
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

# --- 6b. kick the daily syncs -------------------------------------------------
# A release that changes what a provider WRITES (new fields, renames, new
# providers) leaves the cache in the previous release's shape until each
# country's next scheduled run — for the daily tier that is up to ~24h of
# stale-shape data (v0.7.9's dots sat off because the GB sync had run as
# v0.7.8 minutes before the upgrade; issue-153/#230). Kick every DAILY
# cronjob (schedule "0 3 * * *") now: the new pods write the new shape
# within ~3 min. The 6-hourly live feeds keep their own cadence — they
# re-run within the hour and their consumers tolerate either shape for a
# while. Job names carry the tag so repeats and history are readable.
if [ "${HPCM_NO_SYNC_KICK:-0}" != "1" ]; then
  echo "Kicking the daily syncs so the new code writes the new data shape…"
  # daily tier = schedule "0 3 * * *" (the 6-hourly live feeds are "0 3/6…"
  # and re-run within the hour on their own)
  #
  # Read line-by-line (issue-156/#235): the first version used
  # `for cj in $(kubectl … jsonpath 'name\tsched\n')` — but command
  # substitution is word-split on IFS, and the tab is an IFS separator, so
  # each iteration received ONLY the name; `sched` was always empty and
  # every row silently skipped. The kick created zero jobs on every run
  # (v0.7.9 and v0.7.10) and printed nothing.
  created=0
  while IFS=$'\t' read -r name sched; do
    [ -n "$name" ] || continue
    [ "$sched" = "0 3 * * *" ] || continue
    cc=$(echo "$name" | sed 's/.*sync-//')
    # k8s names are DNS-1123 (no dots): v0.7.9 → v079
    tagshort="${TAG//./}"
    job="sync-${tagshort}-${cc}"
    if kubectl -n "$NS" create job "$job" --from=cronjob/"$name" >/dev/null 2>&1; then
      echo "  ✓ $job"; created=$((created+1))
    else
      echo "  ! could not create $job (already running? skipping)"
    fi
  done < <(kubectl -n "$NS" get cronjob -o jsonpath='{range .items[*]}{.metadata.name}{"\t"}{.spec.schedule}{"\n"}{end}' 2>/dev/null)
  # Countries that just MOVED onto a faster tier (frequentCountries in the
  # chart) were not in the daily list above — kick them too, or their stale
  # metadata rows (tier, fetchedAt) sit at the old cadence until their next
  # fast tick. (v0.7.11: GB moved daily->frequent; the 03:00 worker had
  # already written the daily rows.)
  frequent_ccs=$(sed -n -E '/^  frequentCountries:/,/^[[:space:]]{2}[a-z]/p' charge-map-chart/values.yaml 2>/dev/null | grep -oE '[A-Z]{2}$')
  [ -n "$frequent_ccs" ] && {
    for cc in $frequent_ccs; do
      cj="charge-map-sync-${cc,,}"
      if kubectl -n "$NS" get cronjob "$NS-$cj" >/dev/null 2>&1; then
        kubectl -n "$NS" create job "sync-${TAG//./}-${cc,,}" --from=cronjob="$NS-$cj" >/dev/null 2>&1 \
          && echo "  ✓ sync-${TAG//./}-${cc,,} (frequent tier)" \
          || echo "  ! could not create sync-${TAG//./}-${cc,,}"
      fi
    done
  }
  [ "$created" -gt 0 ] || echo "  ⚠ created NO sync jobs — check the cronjob list/schedules before relying on this kick"
  echo "  verify in a few minutes: kubectl -n $NS get jobs | grep ${TAG//./}"
  echo "  (HPCM_NO_SYNC_KICK=1 skips this step when a kick is unwanted)"
fi

echo
kubectl -n "$NS" get pods -o wide
echo
echo "Live smoke: open https://hpcm.nokius.net/sources.html → 'What's new $TAG' under Support the project."
echo "Done: v${VERSION} is live."
