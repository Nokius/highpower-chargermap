package main

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/redis/go-redis/v9"
)

var rdb *redis.Client
var cache []byte
var cacheTS time.Time

// securityHeaders are applied to every API response (issue-029 / QA S2) so
// the Go API is hardened even when served without the nginx edge. HSTS is
// intentionally absent: it belongs on the TLS-terminating edge.
var securityHeaders = map[string]string{
	"Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
	"X-Frame-Options":         "DENY",
	"Referrer-Policy":         "strict-origin-when-cross-origin",
	"X-Content-Type-Options":  "nosniff",
	"Permissions-Policy":      "geolocation=(), camera=(), microphone=()",
}

func applySecurityHeaders(w http.ResponseWriter) {
	for k, v := range securityHeaders {
		w.Header().Set(k, v)
	}
}

func main() {
	redisURL := os.Getenv("REDIS_URL")
	if redisURL == "" {
		redisURL = "redis://localhost:6379"
	}
	opt, err := redis.ParseURL(redisURL)
	if err != nil {
		log.Fatalf("redis url parse: %v", err)
	}
	rdb = redis.NewClient(opt) // v9 (redis/go-redis/v9)

	go subscribeRefresh()

	http.HandleFunc("/api/chargers", chargersHandler)
	http.HandleFunc("/api/status", statusHandler)
	http.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) })

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	log.Printf("API listening on :%s", port)
	log.Fatal(http.ListenAndServe(":"+port, nil))
}

func chargersHandler(w http.ResponseWriter, _ *http.Request) {
	applySecurityHeaders(w)
	if cache == nil {
		buildCache()
	}
	w.Header().Set("Content-Type", "application/json")
	w.Write(cache)
}

func statusHandler(w http.ResponseWriter, _ *http.Request) {
	applySecurityHeaders(w)
	ctx := context.Background()
	meta, _ := rdb.HGetAll(ctx, "metadata:refresh").Result()
	sources := map[string]map[string]string{}
	if srcKeys, err := rdb.Keys(ctx, "metadata:sources:*").Result(); err == nil {
		for _, k := range srcKeys {
			m, err := rdb.HGetAll(ctx, k).Result()
			if err != nil || len(m) == 0 {
				continue
			}
			sources[strings.TrimPrefix(k, "metadata:sources:")] = m
		}
	}
	resp := buildStatusResponse(meta, sources, cacheTS)
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}

// buildStatusResponse assembles the /api/status body from raw Redis state. It
// is a pure function of its inputs so the shared status contract can be
// unit-tested without a running Redis (issue-032).
//
//	meta      = the "metadata:refresh" hash (cc -> last refresh ts)
//	sources   = per-source hash maps, keyed by the redis key suffix (cc)
//	cacheBuiltAt = when the in-memory charger cache was last built
func buildStatusResponse(meta map[string]string, sources map[string]map[string]string, cacheBuiltAt time.Time) map[string]any {
	type countryInfo struct {
		Country   string `json:"country"`
		Refreshed string `json:"refreshed,omitempty"`
	}
	resp := map[string]any{
		"cacheBuiltAt": cacheBuiltAt.UTC().Format(time.RFC3339),
		// Two-tier refresh cadence (mirrors app/source-meta.js in the
		// single-container server) so the data-sources page can label each
		// source and test staleness against its own window.
		"tiers": map[string]any{
			"live":  map[string]any{"label": "live feed · refresh every 6 h", "intervalMs": 6 * 3600 * 1000},
			"daily": map[string]any{"label": "daily register · refresh once a day", "intervalMs": 24 * 3600 * 1000},
		},
	}
	var list []countryInfo
	for cc, ts := range meta {
		list = append(list, countryInfo{Country: strings.ToUpper(cc), Refreshed: ts})
	}
	if list == nil {
		list = []countryInfo{}
	}
	resp["countries"] = list

	// Per-source freshness (who publishes, when we last fetched, when the data
	// was published, tier, counts, and any error) for the data-sources page.
	// Rows keep their raw redis key suffix as the key: the owner provider uses
	// the country code ("GB") and a secondary provider of the same country
	// uses its own name ("gb-mfg", issue-067) — both must reach the client
	// unchanged (no ToUpper: the client's country/flag lookup upper-cases
	// itself, and the secondary's name must match the provider string).
	// The countries list above is built from metadata:refresh, which only ever
	// holds owner keys, so a country with several sources still lists once.
	srcOut := map[string]map[string]any{}
	for key, m := range sources {
		if len(m) == 0 {
			continue
		}
		row := make(map[string]any, len(m))
		for k, v := range m {
			if v == "" {
				row[k] = nil // "" means absent/no-error -> null in JSON
			} else {
				row[k] = v
			}
		}
		srcOut[key] = row
	}
	if len(srcOut) > 0 {
		resp["sources"] = srcOut
	}
	return resp
}

func buildCache() {
	ctx := context.Background()
	keys, _ := rdb.Keys(ctx, "chargers:*").Result()
	var all []json.RawMessage
	for _, k := range keys {
		vals, _ := rdb.HVals(ctx, k).Result()
		for _, v := range vals {
			all = append(all, json.RawMessage(v))
		}
	}
	b, _ := json.Marshal(all)
	cache = b
	cacheTS = time.Now()
}

func subscribeRefresh() {
	ctx := context.Background()
	sub := rdb.Subscribe(ctx, "chargers:refresh")
	ch := sub.Channel()
	for msg := range ch {
		log.Printf("Refresh from %s – invalidating cache", msg.Payload)
		cache = nil
	}
}
