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
FROM nginx:alpine
COPY --from=$BASE_IMAGE /app/public/ /usr/share/nginx/html/
COPY nginx.conf /etc/nginx/conf.d/default.conf
