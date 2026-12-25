/**
 * Sweden provider — NOBIL national charging register (Svea Vägen).
 *
 * Sweden's national charging register is run by NOBIL — the same operator
 * and the same datadump API as Norway's register (the Energimyndigheten
 * "Utvecklare" page points at NOBIL for the Swedish register). One `POST`
 * with countrycode=SWE returns the whole Swedish register:
 *
 *   Endpoint: https://www.nobil.no/api/server/datadump.php  (POST form)
 *     apikey=<NO_NOBIL_API_KEY>  countrycode=SWE  fromdate=YYYY-MM-DD  format=json
 *
 * The SAME key as Norway (NO_NOBIL_API_KEY) covers both countries — a single
 * credential. The response is the identical typed-attribute schema the
 * Norwegian register uses (csmd + attr.conn, one object per connector), so
 * this provider is a thin wrapper over the shared NOBIL core (no-nobil.js
 * `makeNobil`), configured for Sweden: countrycode=SWE, Land_code SWE,
 * ids prefixed `se:nobil:`, provider "se-nobil".
 *
 *   Verified 2026-12-25 with the shared key: 10,741 stations (Land_code
 *   SWE, all of them), updated through 2026-12-25 — i.e. the live national
 *   register, with an "Availability" attribute on every station and
 *   per-EVSE "Vehicle type" (so the heavy-transport mark works out of the
 *   box, issue-095 E).
 *
 * This replaces the old `se-trafficdata` feed (Trafikverket's Eco-Movement
 * "TEST … Static" snapshot), which had no live status and ~16 markers. The
 * register is real and live, so the "test data" flag on /sources is gone.
 *
 * License: CC BY 4.0 — the data-sources page credits "NOBIL (Svea Vägen)"
 * (issue-142).
 */

import { makeNobil } from "./no-nobil.js";

const SE_CONFIG = {
  country: "SE",
  countrycode: "SWE",
  landCode: "SWE",
  provider: "se-nobil",
  source: "NOBIL national charging register (Svea Vägen)",
  idPrefix: "se:nobil:",
  label: "Sweden",
};

export const { load, toCharger } = makeNobil(SE_CONFIG);
