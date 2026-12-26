import { RateLimitError } from '../errors.js';
/**
 * Turkey provider — source: the EPDK (Enerji Piyasası Düzenleme Kurumu)
 * national charging-point registry, exposed as a keyless REST API on the
 * regulator's API gateway.
 *
 * Verified 2026-12-16: GET https://apigateway.epdk.gov.tr/sarjIstasyonlari/
 * with an empty JSON body returns the whole country in one call
 * (~17,400 stations, per-socket power + connector type, WGS84 coords).
 * 503 stations carry a DC socket of >=300 kW (Electrip [formerly ZES], Astor, Doğuş, Trugo,
 * Eşarj, BoreNco, OTOJET, Shell & Turcas, AKSA, WAT, …).
 *
 * Quirks worth knowing (so nobody "simplifies" it back to broken):
 *  - The gateway is an Oracle API Gateway route that validates a JSON body on
 *    the request. A bare request with no body -> 400 "JSON Schema Validation
 *    policy failed". You must send `Content-Type: application/json` + `{}`.
 *  - Node's `fetch` (undici) rejects a GET/HEAD with a body, so the call goes
 *    through the raw `https` module (curl sends GET+body fine).
 *  - The row array is under `data` (the `result` field is null).
 *  - Power is in **kilowatts** already (soketGucu "60" = 60 kW).
 *  - The gateway rate-limits: a burst of calls -> 429. Exponential backoff
 *    (1s, 2s, 4s, 8s... capped at 5min) and up to 4 retries avoid repeated hits.
 *
 * Country ownership: TR (see merge.js).
 */

import https from "node:https";

const URL =
  process.env.TR_EPDK_URL ||
  "https://apigateway.epdk.gov.tr/sarjIstasyonlari/";
const FETCH_TIMEOUT_MS = 60_000;
// The gateway rate-limits per IP (429). One call a day normally never hits
// that, but a retry budget with exponential backoff survives a busy window.
const RETRIES = 4;

// EPDK socket type -> our normalised connector names (see merge.js).
const SOCKET_TYPES = {
  DC_CCS: "ccs2",
  DC_CHADEMO: "chademo",
  AC_TYPE2: "type2",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Rate-limit backoff: 5 hours in milliseconds. */
const RATE_LIMIT_BACKOFF_MS = 5 * 60 * 60 * 1000;

/** Exponential backoff: 2^(attempt) seconds, capped at 300s (5 min). */
function backoffDelay(attempt) {
  const base = 2 ** attempt; // 1, 2, 4, 8, ...
  const capped = Math.min(base, 300); // cap at 5 minutes
  return capped * 1000;
}

/** One GET-with-body; resolves { status, body } (raw). */
function rawGet(url, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: "GET",
        headers: {
          "content-type": "application/json",
          accept: "application/json",
          "user-agent": "highpower-chargermap/0.4",
          "content-length": Buffer.byteLength(body),
        },
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString("utf8") }));
        res.on("error", reject);
      },
    );
    req.on("error", reject);
    req.setTimeout(FETCH_TIMEOUT_MS, () => req.destroy(new Error(`timeout after ${FETCH_TIMEOUT_MS} ms`)));
    req.write(body);
    req.end();
  });
}

/**
 * One pull of the whole country. Returns the parsed document.
 * The gateway requires a JSON body on the request; transient 429/5xx get a
 * backoff-retry with exponential delay (1s, 2s, 4s, 8s... capped at 5min).
 * Persistent 429 after retries throws a rate-limit error with expiry time.
 */
async function fetchStations() {
  let out;
  for (let attempt = 0; ; attempt++) {
    try {
      out = await rawGet(URL, "{}");
    } catch (e) {
      // Network error (timeout/DNS). Same retry budget as HTTP failures.
      if (attempt + 1 >= RETRIES) throw e;
      const delay = backoffDelay(attempt);
      console.log(`EPDK request failed (${e.message}), retry in ${delay / 1000} s`);
      await sleep(delay);
      continue;
    }
    if (out.status >= 200 && out.status < 300) break;
    if (out.status === 429 || out.status >= 500) {
      if (attempt + 1 >= RETRIES) {
        if (out.status === 429) {
          // Persistent rate limiting: throw with RATE_LIMIT prefix for backoff logic.
          throw new RateLimitError('tr-epdk', 60000);
        }
        throw new Error(`GET ${URL} -> ${out.status} after ${RETRIES} tries`);
      }
      const delay = backoffDelay(attempt);
      console.log(`EPDK gateway -> ${out.status}, retry in ${delay / 1000} s`);
      await sleep(delay);
      continue;
    }
    throw new Error(`GET ${URL} -> ${out.status} ${out.body.slice(0, 120)}`);
  }
  const doc = JSON.parse(out.body);
  const rows = doc?.data;
  if (!Array.isArray(rows)) throw new Error("unexpected EPDK answer (no `data` array)");
  return doc;
}

/**
 * @param {Object} opts
 * @param {Object} opts.retained  unused; the snapshot is complete per fetch
 * @returns {Promise<{chargers: Array, retained: Object}>}
 */
export async function load() {
  const doc = await fetchStations();
  const rows = doc.data;

  const chargers = [];
  for (const r of rows) {
    const lat = Number(r.enlem);
    const lon = Number(r.boylam);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

    const cpo = r.sarjAgiIsletmecisiUnvan || r.sarjIstasyonuIsletmecisi || "unknown";
    const sokets = Array.isArray(r.soketler) ? r.soketler : [];
    if (!sokets.length) continue;

    const connectors = new Set();
    let best = 0;
    let hasDC = false;
    for (const s of sokets) {
      const kw = Number(s.soketGucu) || 0; // already in kW
      if (kw > best) best = kw;
      const pl = SOCKET_TYPES[s.soketTuru];
      if (pl) connectors.add(pl);
      if (String(s.soketTipi || "").toUpperCase().includes("DC")) hasDC = true;
    }
    if (!hasDC) continue; // dataset rule: at least one DC connector

    // "… YAKUTIYE / ERZURUM" -> city is the last "… / CITY" segment.
    const adres = String(r.adres || "");
    const slash = adres.lastIndexOf("/");
    const city = slash >= 0 ? adres.slice(slash + 1).trim() : "";

    chargers.push({
      id: `tr:epdk:${r.sarjIstasyonuNo}`,
      name: r.sarjIstasyonuAdi || String(cpo),
      cpo,
      address: slash >= 0 ? adres.slice(0, slash).trim() : adres,
      postal_code: "",
      city,
      country: "TR",
      lat,
      lon,
      max_kw: best,
      status: "unknown", // registry carries no live availability
      connectors: [...connectors],
      evse_ids: sokets.map((s) => s.soketNo).filter(Boolean),
      provider: "tr-epdk",
      source: "EPDK sarj istasyonu kayıt (api gateway)",
    });
  }

  return { chargers, retained: {} };
}
