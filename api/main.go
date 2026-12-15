package main

import (
    "context"
    "encoding/json"
    "log"
    "net/http"
    "os"
    "strings"
    "time"

    "github.com/go-redis/redis/v9"
)

var rdb *redis.Client
var cache []byte
var cacheTS time.Time

func main() {
    redisURL := os.Getenv("REDIS_URL")
    if redisURL == "" {
        redisURL = "redis://localhost:6379"
    }
    opt, err := redis.ParseURL(redisURL)
    if err != nil {
        log.Fatalf("redis url parse: %v", err)
    }
    rdb = redis.NewClient(opt)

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
    if cache == nil {
        buildCache()
    }
    w.Header().Set("Content-Type", "application/json")
    w.Write(cache)
}

func statusHandler(w http.ResponseWriter, _ *http.Request) {
    ctx := context.Background()
    meta, _ := rdb.HGetAll(ctx, "metadata:refresh").Result()
    type countryInfo struct {
        Country   string `json:"country"`
        Refreshed string `json:"refreshed,omitempty"`
    }
    resp := map[string]any{
        "cacheBuiltAt": cacheTS.UTC().Format(time.RFC3339),
    }
    var list []countryInfo
    for cc, ts := range meta {
        list = append(list, countryInfo{Country: strings.ToUpper(cc), Refreshed: ts})
    }
    resp["countries"] = list
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(resp)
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
