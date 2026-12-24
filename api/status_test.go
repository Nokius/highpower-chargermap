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
	meta := map[string]string{"AT": "2025-01-01T00:00:00Z", "DE": "2025-01-01T06:00:00Z", "GB": "2025-01-01T06:00:00Z"}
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
		// GB has two sources (issue-067): the owner row is keyed by the
		// country code, the secondary provider keeps its own (lowercase,
		// provider-name) key so both show on /sources as separate rows.
		"GB": {
			"provider":    "gb-eco-movement",
			"country":     "GB",
			"publisher":   "Eco-Movement (UK national access point)",
			"source":      "Public Charge Point Register (PCPR), OCPI 2.2",
			"url":         "https://open-chargepoints.com/",
			"desc":        "operator fleets via per-CPO tokens",
			"tier":        "daily",
			"fetchedAt":   "2025-01-01T06:00:00Z",
			"publishedAt": "",
			"fetched":     "94",
			"kept":        "88",
			"error":       "",
			"format":      "ocpi",
		},
		"gb-mfg": {
			"provider":    "gb-mfg",
			"country":     "GB",
			"publisher":   "MFG EV Power (own open-data publication, no access key)",
			"source":      "MFG charge points (opendata.motorfuelgroup.net, OCPI 2.2)",
			"url":         "https://opendata.motorfuelgroup.net/locations",
			"desc":        "second, keyless source for GB",
			"tier":        "daily",
			"fetchedAt":   "2025-01-01T06:00:05Z",
			"publishedAt": "2024-12-31T12:00:00Z",
			"fetched":     "608",
			"kept":        "127",
			"error":       "",
			"format":      "ocpi",
		},
	}

	resp := buildStatusResponse(meta, sources, time.Date(2025, 1, 1, 6, 0, 0, 0, time.UTC))

	// Top level: sources + tiers must be present.
	// Top level: sources + tiers must be present. resp["sources"] is a map
	// of rows (key -> map), so the assertion must match that exact dynamic
	// type — the earlier map[string]any assertion could never hold (a Go map
	// type assertion requires the element type to match) and made this test
	// fail on every run.
	if _, ok := resp["sources"].(map[string]map[string]any); !ok {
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
		// intervalMs is a JSON number; buildStatusResponse stores it as a Go
		// int (the Node shape is a JS number). Both marshal to a JSON number,
		// so accept either — the earlier .(float64) assertion could never
		// hold against the Go int and made the whole test fail.
		switch tm["intervalMs"].(type) {
		case int, float64:
		default:
			t.Errorf("tiers.%s.intervalMs must be a number", tk)
		}
	}

	// Per source: the shared fields must be present; structural ones non-null;
	// tier must map into tiers; fetchedAt/publishedAt strings when present.
	srcs, _ := resp["sources"].(map[string]map[string]any)
	if len(srcs) == 0 {
		t.Fatal("resp[\"sources\"] must not be empty when sources exist")
	}
	for cc, row := range srcs {
		if row == nil {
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
