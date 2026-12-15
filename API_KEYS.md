# API keys — request list

The app is **fully functional without any of these keys** (keyless open data
for CH, FI, NL, BE, IE). The countries below need a **free** key or account;
once you have one, add the value to `docker-compose.yml` `environment:` (or
`.env`) and the provider activates. No code changes.

| Country | What to request | Where (copy/paste) | Env var to set | Notes |
|---|---|---|---|---|
| 🇦🇹 Austria | E-Control "Ladestellenverzeichnis" API key | Register at **https://admin.ladestellen.at/#/api/registrieren** (the official register's partner portal; the key is issued free of charge) | `AT_ECONTROL_API_KEY` | API base `https://api.e-control.at/charge/1.0/` (401 without the key). Covers the whole country: operator, address, power, live availability |
| 🇩🇰 Denmark | Access token for the NAP "data exchange" (du-portal) | Account/login via the Danish Transport Agency SSO (**https://idp.vejdirektoratet.dk/runtime/oauth2**, used by https://du-portal-ui.dataudveksler.app.vd.dk); the portal then issues tokens for its `distribution.*.app.vd.dk/api/` service | `DK_DISTRIBUTION_TOKEN` | All endpoints returned 401 anonymously. AFIR static+dynamic for DK |
| 🇩🇪 Germany | Key for a BNA Ladesäulenregister feed via the NAP marketplace | https://mobilithek.info — log in, open the "Bundesnetzagentur Ladesäulenregister" offer, subscribe (free) | `DE_BNA_API_KEY` | The marketplace catalog itself is public (we already read it); the register feed may need the subscription key |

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
