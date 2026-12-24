# Issue 088 — Rebrand to "HighPowerChargerMap" and move to hpcm.nokius.net

> **GitHub:** #150 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (2026-12-23) · **Milestone:** 0.7.3 · **Reported 2026-12-23 (user)**

## What

Rename the product **HighPowerMap → HighPowerChargerMap** and the public
URL **highpowermap.nokius.net → hpcm.nokius.net**, keeping SEO and all
related metadata consistent.

## Scope (all in-repo, no secrets touched)

- **Brand string** `HighPowerMap` → `HighPowerChargerMap` everywhere it is
  user-facing: `<title>`, `og:title`, `og:site_name`, `twitter:title`, the
  `<h1>` brand, JSON-LD `name` + `alternateName`, and the German legal
  pages (impressum / datenschutz / disclaimer — title, description, body
  mentions, "c/o HighPowerChargerMap").
- **URLs** `highpowermap.nokius.net` → `hpcm.nokius.net`: `og:url`,
  `og:image`, `twitter:image`, and the `<link rel="canonical">` on all five
  pages.
- **`robots.txt`** — header comment + the `Sitemap:` URL. **The old
  `highpowermap.github.io` domain (stale — the site never lived there) is
  replaced by `hpcm.nokius.net`.**
- **`sitemap.xml`** — all five `<loc>` URLs (also off the stale
  `highpowermap.github.io`); `lastmod` bumped to the rename date.
- **Helm ingress placeholder** — `chargemap.example.com` → `hpcm.example.com`
  so the deploy example matches the new host (the real host is still set at
  deploy time).
- **README** — the H1 title.

## Deliberately NOT changed (would break or is historical)

- **GHCR image names** `ghcr.io/nokius/highpower-chargemap*` — the container
  registry path is tied to the GitHub repo name; renaming the repo (and
  re-tagging every image) is a separate, higher-risk operation not covered
  here. CI, docker-compose, values.yaml and the release script keep the
  existing image path.
- **The GitHub repo name** `Nokius/highpower-chargemap` — same reason; a
  rename there would break existing links/clones until redirects settle.
- **`package.json` `name`** — npm-style internal name; not user-visible.
- (Initially left as-is:) the operator's email in impressum. **Resolved the
  same day per the user:** the impressum contact is now
  `highpowerchargermap [ät] nokius.net` (all three references on the page).
  Operator task: make sure the mailbox exists / forwards from the old one.
- **Issue-020's archived German email** — a historical report already sent.
- The `GB_OSPREY_USERNAME` credential in `.env` (git-ignored) — a
  dedicated project mailbox, already on the new spelling, untouched.

## Post-merge (out of repo — operator tasks)

- Point the `hpcm.nokius.net` DNS record / ingress to the app (deploy-time
  value; the repo only carries the `hpcm.example.com` placeholder).
- If the old `highpowermap.nokius.net` is live, add a 301 redirect
  `highpowermap.nokius.net → hpcm.nokius.net` to preserve any existing links
  / search ranking.
- Submit the new URL in Search Console (or change the domain there).
