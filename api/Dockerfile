# Ultra-light Go API (distroless, no shell, ~10 MB).
# Build context is the api/ directory (see the -api CI job and docker-compose):
#   docker build -f api/Dockerfile api/
FROM golang:1.22-alpine AS builder
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . .
RUN CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o /app/api ./main.go

FROM gcr.io/distroless/static
COPY --from=builder /app/api /api
ENTRYPOINT ["/api"]
