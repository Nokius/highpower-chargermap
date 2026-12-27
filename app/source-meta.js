/**
 * Source registry — single source of truth for the human-facing data-source
 * info shown on the in-app "Data sources" page and in /api/status:
 *   which country each provider serves, who publishes the data, the public
 *   data URL, a short description, and the refresh tier.
 *
 * Tiers drive the refresh policy (server.js / helm / compose):
 *   frequent – the source is refreshed every 30 min (live OCPI feeds; the
 *              k8s worker pulls each provider when its own tier says it is
 *              due — issue-149/#223)
 *   live   – the source is refreshed at least every 6 h (live / very frequent)
 *   daily  – the source is refreshed once a day
 * All tiers are "regular"; the difference is only the interval. Every source
 * here is refreshed at least daily — none is fetched less often. A country
 * can mix tiers per provider (GB: four 30-min OCPI feeds plus two daily
 * rate-limited feeds).
 *
 * Keep the `name` keys in sync with the provider registry in app/merge.js.
 */

export const TIERS = {
  frequent: { label: "live feed · refresh every 30 min", intervalMs: 30 * 60 * 1000 },
  live: { label: "live feed · refresh every 6 h", intervalMs: 6 * 3600 * 1000 },
  daily: { label: "daily register · refresh once a day", intervalMs: 24 * 3600 * 1000 },
};

export const SOURCES = {
  "swiss-ocpi": {
    country: "CH",
    publisher: "BFE / swisstopo (EnergieSchweiz)",
    source: "ich-tanke-strom.ch",
    url: "https://ich-tanke-strom.ch",
    format: "OCPI",
    desc: "Public OCPI API, live status for all charge points",
    license: "No license published",
    tier: "live",
  },
  "finland-afir": {
    country: "FI",
    publisher: "Digitraffic (Finnish Transport Infrastructure Agency)",
    source: "AFIR national access point",
    url: "https://www.digitraffic.fi/en/road-traffic/afir/",
    format: "GeoJSON",
    desc: "Charging-network API (locations + live statuses)",
    license: "No license published",
    tier: "live",
  },
  "ndw-ocpi": {
    country: "NL",
    publisher: "NDW (Nationaal Datacentrum), Rijkswaterstaat",
    source: "opendata.ndw.nu",
    url: "https://opendata.ndw.nu/",
    format: "OCPI",
    desc: "Charging point locations (OCPI snapshot with status), ~90k sites",
    license: "No license published",
    tier: "daily",
  },
  "be-eco-nap": {
    country: "BE",
    publisher: "Eco-Movement (Belgian AFIR access point, transportdata.be)",
    source: "Belgium DATEX II API",
    url: "https://developers.eco-movement.com/v5/docs/belgium-datex-ii",
    format: "DATEX II",
    desc: "The Belgian AFIR register via the Eco-Movement NAP: static infrastructure plus each EVSE's live status and ad-hoc price (DATEX II v3, AFIR Energy Infrastructure profile), 1,000-site pages, CC BY 4.0",
    license: "CC BY 4.0",
    tier: "live",
  },
  "dk-danish-nap": {
    country: "DK",
    publisher: "Eco-Movement (Danish NAP)",
    source: "Danish national access point (Dataudveksler), served by Eco-Movement",
    url: "https://nap-dk.eco-movement.com/datex2/v1/locations",
    format: "DATEX II",
    desc: "One Bearer token (free, on request) unlocks the whole Danish register — static sites plus each EVSE's live status and ad-hoc price, paginated in 1,000-site pages (issue: Danish NAP token). Replaces the old SSO-gated du-portal path.",
    license: "CC BY 4.0",
    tier: "live",
  },
  "ie-tii": {
    country: "IE",
    publisher: "Transport Infrastructure Ireland (TII)",
    source: "National OCPI service",
    url: "https://data.gov.ie/dataset/dxp-ocpi-api-service-ev-charging-infrastructure-data",
    format: "OCPI",
    desc: "All CPOs' registered locations (ESB ecars, IONITY, …)",
    license: "CC BY 4.0",
    tier: "live",
  },
  "fr-irve": {
    country: "FR",
    publisher: "Ministère de la Transition écologique",
    source: "Base nationale des IRVE",
    url: "https://transport.data.gouv.fr/datasets/base-nationale-des-points-de-recharge-pour-vehicules-electriques-en-france-irve",
    format: "CSV",
    desc: "Live availability (6 h, re-joined onto the register) + static structure (locations, power, operator, re-pulled daily) — decoupled cadence (issue-016)",
    license: "Open Licence 2.0",
    tier: "live",
  },
  "pl-eipa": {
    country: "PL",
    publisher: "UDT — General Directorate for Waterways and Land Transport",
    source: "EIPA — national charging-point register (EIP-POD)",
    url: "https://eipa.udt.gov.pl/",
    format: "HTML",
    desc: "National register with map service, live point states",
    license: "No license published",
    tier: "daily",
  },
  "lt-vialietuva": {
    country: "LT",
    publisher: "Vialietuva (Lithuanian Roads Bureau)",
    source: "Elektromobilių įkrovos stotelės (dataset 1854 on data.gov.lt, served as DATEX II)",
    url: "https://ev.vialietuva.lt/",
    format: "DATEX II",
    desc: "EV charging stations (public-data XML table + live status)",
    license: "CC BY 4.0",
    tier: "daily",
  },
  "de-bundesnetz": {
    country: "DE",
    publisher: "Bundesnetzagentur (federal network agency)",
    source: "Ladesäulenregister",
    url: "https://www.bundesnetzagentur.de/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenkarte/start.html",
    format: "CSV",
    desc: "National register (public CSV, per-connector power)",
    license: "CC BY 4.0",
    tier: "daily",
  },
  "se-nobil": {
    country: "SE",
    countryLabel: "Sweden",
    publisher: "NOBIL — national charging register (CC BY 4.0)",
    source: "NOBIL charging stations (nobil.no, datadump API, API key)",
    url: "https://info.nobil.no/api",
    format: "JSON",
    desc: "Sweden's national register, operated by NOBIL — the same register service as Norway's (issue-142). It carries live availability and per-point vehicle classification, so the heavy-transport mark works straight from the register. It replaced an earlier test-labelled feed that had no live status.",
    license: "CC BY 4.0",
    tier: "daily",
  },
  "cy-traffic4cyprus": {
    country: "CY",
    publisher: "Ministry of Energy (Department of Electrical and Mechanical Services)",
    source: "Electric-vehicle chargers (DATEX II) — no human dataset page exists; this IS the publication (issue-014)",
    url: "https://fixcyprus.cy/gnosis/open/api/nap/datasets/electric_vehicle_chargers/",
    format: "DATEX II",
    desc: "EV charger register of the road/network operator, published as a raw DATEX II feed",
    license: "No license published",
    tier: "daily",
  },
  "pt-mobie": {
    country: "PT",
    publisher: "Mobi.e (national charging operator)",
    source: "MOBI.Data (national access point)",
    url: "https://data.mobie.pt/mapas/rede-total-disponivel",
    format: "JSON",
    desc: "All public charging stations, live socket status",
    license: "No license published",
    tier: "live",
  },
  "es-ripree": {
    country: "ES",
    publisher: "MITECO (Ministerio para la Transición Ecológica)",
    source: "RIPREE national register (datos.gob.es)",
    url: "https://datos.gob.es/es/catalogo/e05068001-puntos-de-recarga-de-vehiculos-electricos",
    format: "CSV",
    desc: "Full national register of all charging points (daily batch export, no live status)",
    license: "CC BY 4.0",
    tier: "daily",
  },
  "gr-ypfahi": {
    country: "GR",
    publisher: "Ministry of Infrastructure & Transport (Greece)",
    source: "Μ.Υ.Φ.Α.Η. — national e-mobility register",
    url: "https://data.gov.gr/dataset/dimosios-prosvasima-simeia-fortisis",
    format: "OCPI",
    desc: "Static register (structure) + live status overlay republished every ~10 min; the static file's own statuses are frozen, so status comes from the overlay (issue-015)",
    license: "CC BY 4.0",
    tier: "live",
  },
  "mt-rews": {
    country: "MT",
    publisher: "REWS / Climate Action Authority",
    source: "REWS “Charge My Ride” register",
    url: "https://www.rews.org.mt/services/ev-charging-pillars-map/",
    format: "KML",
    desc: "National charging pillar register (243 pillars; none ≥300 kW yet)",
    license: "No license published",
    tier: "daily",
  },
  "at-ladestellen": {
    country: "AT",
    publisher: "E-Control (federal energy regulator)",
    source: "E-Control Ladesäulenregister",
    url: "https://www.ladestellen.at/#/electric",
    format: "XLSX",
    desc: "Full national register export (42,000+ charge points, live status)",
    license: "No license published",
    tier: "daily",
  },
  "tr-epdk": {
    country: "TR",
    publisher: "EPDK (Energy Market Regulatory Authority)",
    source: "Şarj İstasyonları (charging-station registry API)",
    url: "https://www.epdk.gov.tr/Detay/Icerik/1-3428/enerji-donusumuserbest-erisim-platformu--sarj@tr",
    format: "JSON",
    desc: "National register: 17,000+ stations, per-socket power and type",
    license: "No license published",
    tier: "daily",
  },
  "gb-eco-movement": {
    country: "GB",
    countryLabel: "United Kingdom (Eco-Movement)",
    publisher: "Eco-Movement",
    source: "Eco-Movement PCPR (open-chargepoints.com), OCPI 2.2, per-CPO tokens",
    url: "https://open-chargepoints.com/",
    format: "OCPI",
    desc: "Each token is scoped to one charge-point operator, so UK coverage grows per CPO (IONITY, evyve and Shell Recharge live; ~149 sites ≥300 kW). More tokens are added per CPO (issue-066/071/089).",
    license: "No license published",
    tier: "frequent",
  },
  "gb-mfg": {
    country: "GB",
    countryLabel: "United Kingdom (MFG)",
    publisher: "MFG EV Power",
    source: "MFG charge points (opendata.motorfuelgroup.net, OCPI 2.2)",
    url: "https://opendata.motorfuelgroup.net/locations",
    format: "OCPI",
    desc: "MFG's ~127 UK chargers ≥300 kW (300–600 kW CCS2/CHAdeMO); a second, keyless source for GB (issue-067). The feed ignores limit/offset and rate-limits, so it is pulled once a day and backs off on 429.",
    license: "No license published",
    tier: "daily",
  },
  "gb-fastned": {
    country: "GB",
    countryLabel: "United Kingdom (Fastned)",
    publisher: "Fastned UK",
    source: "Fastned UK (uk-public.api.fastned.nl, OCPI 2.2, token-gated)",
    url: "https://uk-public.api.fastned.nl/uk-public/ocpi/cpo/2.2.1/locations",
    format: "OCPI",
    desc: "Fastned's own UK API (custom-header auth, header name + value issued by Fastned) — the UK half of the Fastned operator (the NL fleet comes from the NDW register; the two merge into one CPO in the app). Contributes markers only when GB_FASTNED_HEADER_KEY/GB_FASTNED_HEADER_VALUE are set (issue-069).",
    license: "No license published",
    tier: "frequent",
  },
  "gb-be-ev": {
    country: "GB",
    countryLabel: "United Kingdom (Be.EV)",
    publisher: "Be.EV",
    source: "Be.EV charge points (api.fuuse.io/opendata, OCPI 2.2)",
    url: "https://api.fuuse.io/opendata/b1a1caa4-44f8-44b7-8147-17288e5164d4/location",
    format: "OCPI",
    desc: "Be.EV's network (be-ev.co.uk), keyless via Fuuse. Mostly AC; the ~20 DC ≥300 kW sites (300 kW CCS2/CHAdeMO) are what the map shows. Pulled once a day — the proxy rate-limits hard (issue-070).",
    license: "No license published",
    tier: "daily",
  },
  "gb-osprey": {
    country: "GB",
    countryLabel: "United Kingdom (Osprey)",
    publisher: "Osprey Charging",
    source: "Osprey Charging charge points (apigw.ospreycharging.co.uk, OCPI 2.2.1, Bearer auth)",
    url: "https://apigw.ospreycharging.co.uk/portal/backend/opendata/ocpi221/locations",
    format: "OCPI",
    desc: "Osprey Charging's own OCPI 2.2.1 open-data API (ospreycharging.co.uk), token-gated — a Bearer token issued against a username/password (issue-073). Pulled once a day.",
    license: "No license published",
    tier: "frequent",
  },
  "gb-gridserve": {
    country: "GB",
    countryLabel: "United Kingdom (Gridserve)",
    publisher: "Gridserve",
    source: "Gridserve charge points (api.gridserve.com, OCPI 2.2, ec-subscription-key auth)",
    url: "https://api.gridserve.com/ocpi/v1/locations",
    format: "OCPI",
    desc: "Gridserve's own OCPI open-data API (PCPR, api.gridserve.com), key-gated — a single `ec-subscription-key` header (GB_GRIDSERVE_API_KEY). Contributes markers only when the key is set; the other UK sources run either way. Pulled once a day.",
    license: "No license published",
    tier: "frequent",
  },
  "no-nobil": {
    country: "NO",
    countryLabel: "Norway",
    publisher: "Enova SF — NOBIL national charging register (CC BY 4.0)",
    source: "NOBIL charging stations (nobil.no, datadump API, API key)",
    url: "https://info.nobil.no/api",
    format: "JSON",
    desc: "NOBIL is the Norwegian national register (operated by Enova SF, the state's green-transition company); key requested via info.nobil.no/api (issue-074). Full-country dump once a day; NOBIL dropped DK/FI/IS from the feed in Oct 2025, so it is Norwegian stations only.",
    license: "CC BY 4.0",
    tier: "daily",
  },
};

/** Provider name -> its source info (or null if unknown). */
export function sourceForProvider(name) {
  return SOURCES[name] || null;
}

/** Provider name -> its tier object (defaults to `daily`). */
export function tierForProvider(name) {
  const src = SOURCES[name];
  return TIERS[(src && src.tier) || "daily"] || TIERS.daily;
}
