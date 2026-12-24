# Front-end image: nginx serving the app's static assets.
#
# The assets are baked in from the app image (which carries public/ at
# /app/public) so the static files are version-locked to the same tag as
# the rest of the stack — no ConfigMap size limits, no separate staging
# step. Set BASE_IMAGE to the matching app image, e.g.:
#   docker build --build-arg BASE_IMAGE=ghcr.io/nokius/highpower-chargermap:0.7.3 .
#
# The /api proxy target is NOT baked in here: the Helm chart mounts
# templates/nginx-configmap.yaml over conf.d/default.conf with the
# release-specific API service name. The fallback below (host "api")
# matches the docker-compose service name for local runs.
ARG BASE_IMAGE=nginx:alpine
# BuildKit does not expand variables in --from, so the app image is imported
# through an intermediate stage (FROM with a global-scope ARG) and the static
# assets are copied from that stage name. Local builds without --build-arg
# import nginx:alpine as a placeholder (the mkdir keeps the COPY below valid
# even though the placeholder carries no assets); CI always passes the real
# app image.
FROM ${BASE_IMAGE} AS app-base
RUN mkdir -p /app/public
FROM nginx:alpine
COPY --from=app-base /app/public/ /usr/share/nginx/html/
# The sitemap ships with placeholder lastmod values; a (re)build is a content
# change for the crawlers' purposes, so stamp today's date in at build time.
RUN sed -i "s|<lastmod>[^<]*</lastmod>|<lastmod>$(date -u +%Y-%m-%d)</lastmod>|g" /usr/share/nginx/html/sitemap.xml
COPY nginx.conf /etc/nginx/conf.d/default.conf
# Baked version fallback for the footer: the (Go) API shape carries no
# version/commit fields, so the footer reads /version.json instead
# (issue-124). CI passes the tag/commit/build date as BAKED_VERSION_JSON,
# validated as parseable JSON on the runner before the build (this image is
# nginx:alpine — no node at build time). A build without the arg writes a
# neutral "dev" marker so the copy stays valid.
ARG BAKED_VERSION_JSON={"version":"dev","commit":"","buildDate":""}
RUN printf '%s' "$BAKED_VERSION_JSON" > /usr/share/nginx/html/version.json
