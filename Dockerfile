FROM node:22-alpine

WORKDIR /app

COPY package.json ./
COPY app ./app
COPY public ./public

ENV PORT=8080
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1

CMD ["node", "app/server.js"]
