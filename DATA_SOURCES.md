# Data-source subtasks (M2 alternative path)

Context: chargecloud OAuth key not obtainable after account creation (no
developer onboarding). This doc tracks alternative sources for the
≥500 kW charger set. Each item is verified with real probes (2026-12-15).

## Verified findings

| Source | Status | Notes |
|---|---|---|
| chargecloud Core API | ✗ blocked | Needs API key created in chargecloud OS; not granted to our account |
| chargecloud OCPI (app.chargecloud.de) | ⚠️ partial | No auth, but per-EVSE only; location list variants (near/search/count) all fail/timeout — cannot enumerate |
| **Open Charge Map (OCM)** | ✓ best candidate | API v3/v4, free self-service API key (register at openchargemap.org). One feed covers EU incl. IONITY, Electra, Tesla, CPO, kW **and availability** |
| Tesla (tesla.com/superchargers JSON) | ⚠️ maybe | 403 from this server (Akamai); browser/residential network may work. No live availability |
| IONITY | ✗ public API | Site is client-rendered; api.ionity.eu 403; no public dev program found |
| Electra | ✗ public API | SPA site, no public API found |
| Hubject | ✗ unreachable | API host did not resolve from this network |

## Subtasks

- [ ] **ST1 — Register OCM API key** (user): free account at
  openchargemap.org → API key. No support ticket, self-service.
- [ ] **ST2 — Integrate OCM as primary data source**:
  - [ ] ST2a `app/ocm.js`: `GET https://api.openchargemap.io/v4/pocs`
        (key in `x-api-key` header), DACH bbox filter
  - [ ] Map OCM fields → charger model: `NetworkName` → cpo, `PowerkW` →
        max_kw, availability fields → status, `AddressInfo`/geo
  - [ ] Server: OCM primary, chargecloud Core API stays as secondary
        (auto-enables when CHARGECLOUD_* env vars appear)
- [ ] **ST3 — Verify coverage**: count of ≥500 kW points per CPO in DACH
  from OCM (IONITY, Tesla, Electra, …) — confirms the map won't be empty
- [ ] **ST4 — IONITY/Electra live status**: optional. OCM already carries
  availability for many of them; only dig into their app-internal APIs if
  OCM availability proves stale. (Descope if not needed.)
- [ ] **ST5 — Tesla JSON (bonus)**: try `all_superchargers_v3.json` from a
  residential network; if it works, merge Tesla-only data with OCM.
  Drop if it stays 403.
- [ ] **ST6 — Docs**: README source section → OCM primary + attribution

## Decision point for user
1. Register the free OCM API key (ST1) → I implement ST2/ST3/ST6
2. Or keep waiting on chargecloud / pick another CPO with a dev program
