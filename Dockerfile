FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY run-sync.sh ./
COPY app ./app
COPY public ./public
RUN chmod +x ./run-sync.sh

ENV PORT=8080
# Headroom: the NL snapshot is ~224 MB raw JSON (~1 GB transient while
# parsing). 2 GB keeps the container safe on a 2 GB+ VPS while leaving
# room for the OS — the merge itself runs flat at ~600 MB.
ENV NODE_OPTIONS=--max-old-space-size=2048
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1

CMD ["node", "app/server.js"]
