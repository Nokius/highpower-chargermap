package main

import (
	"testing"
	"time"
)

// The shared /api/status contract (issue-032): the fields the front end
// reads off /api/status. Both deployment shapes (the Node single-container
// server and this Go API) must carry these, so the data-sources page and the
// version footer work in both. The Node side is checked by test/
// status-contract.mjs; this test checks the Go side through the same lens.
//
//   - contractPerSourcePresent: key must exist (error may be null when there
//     is no error; the key must still be present).
//   - contractPerSourceRequired: must be present AND non-null (structural).
//     tier must also map into the tiers object so the freshness page's
//     tiers[s.tier] lookup can't miss.
//   - fetchedAt/publishedAt: present; when non-null they must be strings.
var contractPerSourcePresent = []string{"country", "tier", "fetchedAt", "publishedAt", "error"}
var contractPerSourceRequired = []string{"country", "tier"}

// TestBuildStatusResponseContract feeds buildStatusResponse representative
// Redis state (one live + one daily source) and asserts the shared contract
// holds. It does not need a running Redis because buildStatusResponse is a
// pure function of its inputs.
func TestBuildStatusResponseContract(t *testing.T) {
	meta := map[string]string{"AT": "2025-01-01T00:00:00Z", "DE": "2025-01-01T06:00:00Z"}
	sources := map[string]map[string]string{
		"AT": { // live-tier source
			"provider":    "ich-tanke-strom.ch",
			"country":     "AT",
			"publisher":   "E-Control",
			"source":      "ich-tanke-strom",
			"url":         "https://ich-tanke-strom.at",
			"desc":        "live feed",
			"tier":        "live",
			"fetchedAt":   "2025-01-01T00:00:00Z",
			"publishedAt": "2024-12-31T00:00:00Z",
			"fetched":     "1200",
			"kept":        "950",
			"error":       "",
			"format":      "ocpi",
		},
		"DE": { // daily-tier source
			"provider":    "bundesnetzagentur",
			"country":     "DE",
			"publisher":   "Bundesnetzagentur",
			"source":      "de-chargemap",
			"url":         "https://www.bundesnetzagentur.de",
			"desc":        "daily register",
			"tier":        "daily",
			"fetchedAt":   "2025-01-01T06:00:00Z",
			"publishedAt": "2024-12-31T00:00:00Z",
			"fetched":     "22000",
			"kept":        "18000",
			"error":       "",
			"format":      "xml",
		},
	}

	resp := buildStatusResponse(meta, sources, time.Date(2025, 1, 1, 6, 0, 0, 0, time.UTC))

	// Top level: sources + tiers must be present.
	if _, ok := resp["sources"].(map[string]any); !ok {
		t.Fatal("resp[\"sources\"] must be an object when sources exist")
	}
	tiers, ok := resp["tiers"].(map[string]any)
	if !ok {
		t.Fatal("resp[\"tiers\"] must be an object")
	}
	for _, tk := range []string{"live", "daily"} {
		tm, ok := tiers[tk].(map[string]any)
		if !ok {
			t.Fatalf("tiers.%s must be an object", tk)
		}
		if _, ok := tm["label"].(string); !ok {
			t.Errorf("tiers.%s.label must be a string", tk)
		}
		if _, ok := tm["intervalMs"].(float64); !ok {
			t.Errorf("tiers.%s.intervalMs must be a number", tk)
		}
	}

	// Per source: the shared fields must be present; structural ones non-null;
	// tier must map into tiers; fetchedAt/publishedAt strings when present.
	srcs, _ := resp["sources"].(map[string]any)
	if len(srcs) == 0 {
		t.Fatal("resp[\"sources\"] must not be empty when sources exist")
	}
	for cc, rowAny := range srcs {
		row, ok := rowAny.(map[string]any)
		if !ok {
			t.Fatalf("sources.%s must be an object", cc)
		}
		for _, f := range contractPerSourcePresent {
			if _, present := row[f]; !present {
				t.Errorf("sources.%s missing %q", cc, f)
			}
		}
		for _, f := range contractPerSourceRequired {
			if v, ok := row[f]; !ok || v == nil {
				t.Errorf("sources.%s.%s must be present and non-null", cc, f)
			}
			if f == "tier" {
				tierKey, _ := row["tier"].(string)
				if _, ok := tiers[tierKey]; !ok {
					t.Errorf("sources.%s.tier %q is not a known tier", cc, tierKey)
				}
			}
		}
		for _, f := range []string{"fetchedAt", "publishedAt"} {
			if v, ok := row[f]; ok && v != nil {
				if _, isStr := v.(string); !isStr {
					t.Errorf("sources.%s.%s must be a string when present", cc, f)
				}
			}
		}
	}
}
