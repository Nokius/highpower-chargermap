FROM node:22-alpine

WORKDIR /app

COPY package.json ./
COPY app ./app
COPY public ./public

ENV PORT=8080
# Headroom: the NL snapshot is ~224 MB raw JSON (≈1.5 GB while parsing).
# 4 GB keeps the container comfortable on a 2 GB+ VPS.
ENV NODE_OPTIONS=--max-old-space-size=4096
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1

CMD ["node", "app/server.js"]
