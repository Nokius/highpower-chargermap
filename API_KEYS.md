# API keys — request list

The app is **fully functional without any of these keys** (keyless open data
for CH, FI, NL, BE, IE). The countries below need a **free** key or account;
once you have one, add the value to `docker-compose.yml` `environment:` (or
`.env`) and the provider activates. No code changes.

| Country | What to request | Where (copy/paste) | Env var to set | Notes |
|---|---|---|---|---|
| 🇦🇹 Austria | ✅ none needed (ladestellen.at XLS/XLSX feeds) | N/A – public download per state | N/A | Provider `at-ladestellen` uses public Excel files; no API key required. |
| 🇩🇰 Denmark | ✅ none needed (du-portal data) | https://du-portal-ui.dataudveksler.app.vd.dk/data/1170/overview | N/A | Provider `dk-du-portal` uses public data; no API key required. |
| 🇩🇪 Germany | ✅ none needed (Bundesnetzagentur Ladesäulenkarte) | Public download / API via Bundesnetzagentur website | N/A | Provider `de-bundesnetz` uses public data; no API key required. |
| 🇸🇪 Sweden | ✅ none needed (TrafficData.SE – Eco‑Movement DATEX‑II XML) | https://trafficdata.se/dataset/public-charging-infrastructure-datex-ii-afir-from-eco-movement | N/A | Provider `se-trafficdata` uses public XML feed; no API key required. |

## How to add a key

```yaml
# docker-compose.yml
environment:
  AT_ECONTROL_API_KEY: "..."
  DK_DISTRIBUTION_TOKEN: "..."
  DE_BNA_API_KEY: "..."
```

## Status

- [ ] Austria — E-Control key (register at admin.ladestellen.at)
- [ ] Denmark — NAP distribution token (Transport Agency SSO)
- [ ] Germany — BNA register feed key (mobilithek.info subscription)

When you send me the values (or confirm you registered), I wire the matching
provider into `app/providers/` and the ownership map — each key unlocks exactly
one country, and the ownership rules guarantee no duplicates.

## Deliberately not using keys for

- CH, FI, NL, BE, IE — keyless open data (live).
- FR, PL, LT, CY, SI — keyless sources exist; we just need to resolve their
  endpoints (no account required).
- chargecloud — dropped as a source (redundant once the national registers
  are in place; see CHANGELOG).
