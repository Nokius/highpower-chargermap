/**
 * Source registry — single source of truth for the human-facing data-source
 * info shown on the in-app "Data sources" page and in /api/status:
 *   which country each provider serves, who publishes the data, the public
 *   data URL, a short description, and the refresh tier.
 *
 * Tiers drive the refresh policy (server.js / helm / compose):
 *   live   – the source is refreshed at least every 6 h (live / very frequent)
 *   daily  – the source is refreshed once a day
 * Both tiers are "regular"; the difference is only the interval. Every source
 * here is refreshed at least daily — none is fetched less often.
 *
 * Keep the `name` keys in sync with the provider registry in app/merge.js.
 */

export const TIERS = {
  live: { label: "live feed · refresh every 6 h", intervalMs: 6 * 3600 * 1000 },
  daily: { label: "daily register · refresh once a day", intervalMs: 24 * 3600 * 1000 },
};

export const SOURCES = {
  "swiss-ocpi": {
    country: "CH",
    publisher: "BFE / swisstopo (EnergieSchweiz)",
    source: "ich-tanke-strom.ch",
    url: "https://ich-tanke-strom.ch",
    desc: "Public OCPI API, live status for all charge points",
    tier: "live",
  },
  "finland-afir": {
    country: "FI",
    publisher: "Digitraffic (Finnish Transport Infrastructure Agency)",
    source: "AFIR national access point",
    url: "https://www.digitraffic.fi/en/road-traffic/afir/",
    desc: "Charging-network API (locations + live statuses)",
    tier: "live",
  },
  "ndw-ocpi": {
    country: "NL",
    publisher: "NDW (Nationaal Datacentrum), Rijkswaterstaat",
    source: "opendata.ndw.nu",
    url: "https://opendata.ndw.nu/",
    desc: "Charging point locations (OCPI snapshot with status), ~90k sites",
    tier: "daily",
  },
  "be-roadio": {
    country: "BE",
    publisher: "transportdata.be (Belgian NAP, road.io)",
    source: "Road Public Charging Network",
    url: "https://transportdata.be/",
    desc: "OCPI snapshot with live status via the Belgian NAP",
    tier: "live",
  },
  "ie-tii": {
    country: "IE",
    publisher: "Transport Infrastructure Ireland (TII), via data.gov.ie",
    source: "National OCPI service",
    url: "https://data.gov.ie/",
    desc: "All CPOs' registered locations (ESB ecars, IONITY, …)",
    tier: "live",
  },
  "fr-irve": {
    country: "FR",
    publisher: "Ministère de la Transition écologique (transport.data.gouv.fr)",
    source: "Base nationale des IRVE",
    url: "https://transport.data.gouv.fr/",
    desc: "Static (locations, power, operator) + dynamic (availability)",
    tier: "daily",
  },
  "pl-eipa": {
    country: "PL",
    publisher: "UDT — General Directorate for Waterways and Land Transport",
    source: "EIPA — national charging-point register (EIP-POD)",
    url: "https://eipa.udt.gov.pl/",
    desc: "National register with map service, live point states",
    tier: "daily",
  },
  "lt-vialietuva": {
    country: "LT",
    publisher: "data.gov.lt → ev.vialietuva.lt (road-operator EV platform)",
    source: "Elektromobilių įkrovos stotelės",
    url: "https://data.gov.lt/datasets/1854/",
    desc: "EV charging stations (DATEX2 table + live status)",
    tier: "daily",
  },
  "de-bundesnetz": {
    country: "DE",
    publisher: "Bundesnetzagentur (federal network agency)",
    source: "Ladesäulenregister",
    url: "https://www.bundesnetzagentur.de/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/Ladesaeulenkarte/start.html",
    desc: "National register (public CSV, per-connector power)",
    tier: "daily",
  },
  "se-trafficdata": {
    country: "SE",
    publisher: "Trafikverket, via TrafficData.SE (Eco-Movement)",
    source: "Public charging infrastructure (DATEX II, AFIR)",
    url: "https://trafficdata.se/",
    desc: "Live resource resolved via the TrafficData.SE catalogue",
    tier: "daily",
  },
  "cy-traffic4cyprus": {
    country: "CY",
    publisher: "Traffic4Cyprus / fixcyprus.cy",
    source: "Electric-vehicle chargers (DATEX II)",
    url: "https://fixcyprus.cy/",
    desc: "The national open-data publication",
    tier: "daily",
  },
  "pt-mobie": {
    country: "PT",
    publisher: "Mobi.e (national charging operator)",
    source: "MOBI.Data (national access point)",
    url: "https://data.mobie.pt/",
    desc: "All public charging stations, live socket status",
    tier: "live",
  },
  "gr-ypfahi": {
    country: "GR",
    publisher: "Ministry of Infrastructure & Transport (data.gov.gr)",
    source: "Μ.Υ.Φ.Α.Η. — national e-mobility register",
    url: "https://data.gov.gr/dataset/dimosios-prosvasima-simeia-fortisis",
    desc: "Public charging points (OCPI-style JSON)",
    tier: "daily",
  },
  "mt-rews": {
    country: "MT",
    publisher: "REWS / Climate Action Authority",
    source: "REWS “Charge My Ride” register",
    url: "https://www.rews.org.mt/services/ev-charging-pillars-map/",
    desc: "National charging pillar register (243 pillars; none ≥300 kW yet)",
    tier: "daily",
  },
  "at-ladestellen": {
    country: "AT",
    publisher: "E-Control (federal energy regulator) / ladestellen.at",
    source: "E-Control Ladesäulenregister",
    url: "https://www.ladestellen.at/#/electric",
    desc: "Full national register export (42,000+ charge points, live status)",
    tier: "daily",
  },
  "tr-epdk": {
    country: "TR",
    publisher: "EPDK (Energy Market Regulatory Authority)",
    source: "Şarj İstasyonları (charging-station registry API)",
    url: "https://apigateway.epdk.gov.tr/sarjIstasyonlari/",
    desc: "National register: 17,000+ stations, per-socket power and type",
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
