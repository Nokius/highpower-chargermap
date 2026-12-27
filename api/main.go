package main

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"sort"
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

	mux := http.NewServeMux()
	mux.HandleFunc("/api/chargers", chargersHandler)
	mux.HandleFunc("/api/status", statusHandler)
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(200) })

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	// M1 (issue-101): explicit timeouts so a slow/idle client cannot pin a
	// connection on the CPU-limited API pods (slowloris-style pressure).
	srv := &http.Server{
		Addr:         ":" + port,
		Handler:      mux,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 30 * time.Second, // /api/chargers is a multi-MB response
		IdleTimeout:  60 * time.Second,
	}
	log.Printf("API listening on :%s", port)
	log.Fatal(srv.ListenAndServe())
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
	// M5 (issue-101): enumerate the per-source hashes via SCAN, not KEYS —
	// KEYS is O(N) over the whole keyspace and blocks Redis while it runs,
	// and /api/status is polled on every page load. The output is keyed by
	// the key suffix ("GB", "gb-mfg", …) exactly as before (status contract,
	// issue-032), so the response shape is unchanged.
	resp := buildStatusResponse(meta, sourceKeys(ctx), hdvHistory(ctx, meta), cacheTS)
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(resp)
}

const sourceKeyPrefix = "metadata:sources:"

// hdvSample is one per-country heavy-duty-transport sample (issue-095 F):
// how many of that country's >=300 kW sites are designed for HDV and on which
// UTC day, as written by the sync workers (app/hdv-history.js) into the
// hdv:history:<CC> hash (field = "YYYY-MM-DD", value = this JSON object).
type hdvSample struct {
	D     string `json:"d"`
	Hdv   int    `json:"hdv"`
	Total int    `json:"total"`
}

// hdvHistory reads the per-country HDV series. It is intentionally small:
// each hash holds at most ~400 fields (daily, capped by the sync worker), so
// these HGETALLs on top of /api/status are the same order as the existing
// per-source reads. A corrupt sample is skipped — one bad field must never
// make /api/status fail. Countries with no series yet are simply absent, and
// the field is omitted from the response when nothing at all is present, so
// an old sync-worker fleet (pre-F) keeps the pre-F /api/status shape.
func hdvHistory(ctx context.Context, meta map[string]string) map[string][]hdvSample {
	out := map[string][]hdvSample{}
	for cc := range meta {
		vals, err := rdb.HGetAll(ctx, "hdv:history:"+strings.ToUpper(cc)).Result()
		if err != nil || len(vals) == 0 {
			continue
		}
		samples := make([]hdvSample, 0, len(vals))
		for d, raw := range vals {
			var s hdvSample
			if json.Unmarshal([]byte(raw), &s) != nil {
				continue
			}
			if s.D == "" {
				s.D = d // the hash field is authoritative
			}
			samples = append(samples, s)
		}
		sort.Slice(samples, func(i, j int) bool { return samples[i].D < samples[j].D })
		if len(samples) > 0 {
			out[strings.ToUpper(cc)] = samples
		}
	}
	return out
}

func sourceKeys(ctx context.Context) map[string]map[string]string {
	var cursor uint64
	out := map[string]map[string]string{}
	for {
		var keys []string
		var err error
		keys, cursor, err = rdb.Scan(ctx, cursor, sourceKeyPrefix+"*", 100).Result()
		if err != nil {
			break
		}
		for _, k := range keys {
			m, hErr := rdb.HGetAll(ctx, k).Result()
			if hErr != nil || len(m) == 0 {
				continue
			}
			out[strings.TrimPrefix(k, sourceKeyPrefix)] = m
		}
		if cursor == 0 {
			break
		}
	}
	return out
}

// buildStatusResponse assembles the /api/status body from raw Redis state. It
// is a pure function of its inputs so the shared status contract can be
// unit-tested without a running Redis (issue-032).
//
//	meta      = the "metadata:refresh" hash (cc -> last refresh ts)
//	sources   = per-source hash maps, keyed by the redis key suffix (cc)
//	hdv       = per-country HDV series (issue-095 F), empty when nothing stored
//	cacheBuiltAt = when the in-memory charger cache was last built
func buildStatusResponse(meta map[string]string, sources map[string]map[string]string, hdv map[string][]hdvSample, cacheBuiltAt time.Time) map[string]any {
	type countryInfo struct {
		Country   string `json:"country"`
		Refreshed string `json:"refreshed,omitempty"`
	}
	resp := map[string]any{
		"cacheBuiltAt": cacheBuiltAt.UTC().Format(time.RFC3339),
		// Three-tier refresh cadence (mirrors app/source-meta.js in the
		// single-container server) so the data-sources page can label each
		// source and test staleness against its own window.
		"tiers": map[string]any{
			"frequent": map[string]any{"label": "live feed · refresh every 30 min", "intervalMs": 30 * 60 * 1000},
			"live":     map[string]any{"label": "live feed · refresh every 6 h", "intervalMs": 6 * 3600 * 1000},
			"daily":    map[string]any{"label": "daily register · refresh once a day", "intervalMs": 24 * 3600 * 1000},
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
	// Optional presence: absent while no sync worker has written a sample yet
	// (e.g. during the first hours after a deploy); strict shape when present
	// (test/status-contract.mjs pins the same rule in both deployment shapes).
	if len(hdv) > 0 {
		resp["hdvHistory"] = hdv
	}
	return resp
}

// maxCacheEntries is the sanity cap for the in-memory charger cache (M2,
// issue-101). The live dataset is ~13k chargers; the API pods are limited to
// 256 MiB, so an unbounded read of every `chargers:*` hash would be invisible
// until a corrupted sync (or a bug) multiplies the keys. The Node server
// keeps equivalent defensive limits in its provider layer; the Go side now
// has its own.
const maxCacheEntries = 100000

// loadChargerKeys enumerates the per-charger hashes via SCAN (the old KEYS
// call blocked Redis on the full keyspace) and stops at maxCacheEntries.
func loadChargerKeys(ctx context.Context) []string {
	var cursor uint64
	var out []string
	for {
		var keys []string
		var err error
		keys, cursor, err = rdb.Scan(ctx, cursor, "chargers:*", 1000).Result()
		if err != nil {
			break
		}
		out = append(out, keys...)
		if cursor == 0 || len(out) >= maxCacheEntries {
			break
		}
	}
	if len(out) > maxCacheEntries {
		return out[:maxCacheEntries]
	}
	return out
}

func buildCache() {
	ctx := context.Background()
	keys := loadChargerKeys(ctx)
	if len(keys) >= maxCacheEntries {
		// Guard tripped: keep serving the last good cache instead of building
		// a possibly-corrupt unbounded one, and make the problem visible.
		log.Printf("buildCache: %d charger keys found (cap %d) — keeping previous cache; check the sync workers", len(keys), maxCacheEntries)
		return
	}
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
	// go-redis v9's PubSub auto-reconnects and re-subscribes on network
	// errors: a 3s health-check ping (or the next failed read) detects a
	// dropped connection, reconnect() re-issues SUBSCRIBE for the tracked
	// channel, and this same channel keeps delivering — the channel is only
	// closed on an explicit Close(), never on a network blip. Do NOT add a
	// re-subscribe watchdog here: a second PubSub would double-deliver and
	// leak, and re-subscribing this one is a no-op the library already does.
	ctx := context.Background()
	sub := rdb.Subscribe(ctx, "chargers:refresh")
	ch := sub.Channel()
	for msg := range ch {
		log.Printf("Refresh from %s – invalidating cache", msg.Payload)
		cache = nil
	}
}
