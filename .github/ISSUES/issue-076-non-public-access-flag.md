# Issue 076 — Non-public access flag in the marker popup (generic; NOBIL feeds it)

> **GitHub:** #135 — mirrors this file (imported 2026-12-24).

**Status:** FIXED (implemented 2026-12-23) · **Milestone:** 0.7.3 · **Requested by:** user

## What

The sources page (issue-074) notes that the NOBIL register also includes
non-public locations (fleet, depot and truck chargers). This issue takes that
a step further: **show it per-charger, in the Leaflet marker popup**
(`.leaflet-popup-content-wrapper`) — and do it in a way **any other
country/provider can reuse later** when their register carries similar data.

## Data source (verified against the live NOBIL dump, 2026-12-23)

NOBIL carries a typed `Availability` attribute per station. Value
distribution over a recent full pull (stations updated since 2026-06-01):

| `Availability` value | stations | public? |
|---|---|---|
| `Public` | 3 339 | yes |
| `By appointment` | 45 | **no** |
| `Visitors` | 7 | **no** |
| `Employees` | 30 | **no** |
| (attribute absent) | — | unknown → not flagged |

So the earlier "the dump carries no public/private flag" assumption was
**wrong** — the flag exists; the provider just wasn't reading it.

## Design

A single **generic `access` field** on the charger object. Any provider may
set it; the client renders it without knowing where it came from:

```js
{
  …charger,
  access: { public: false, note: "Employees" }   // omitted when public/unknown
}
```

- **Provider side (NOBIL):** `availability(rec)` in
  `app/providers/no-nobil.js` reads the typed attribute; `Public` (or absent)
  → no field, anything else → `{ public: false, note: <register value> }`.
- **Client side (all countries):** `popupHtml()` in `public/js/app.js` shows
  an amber `Access: <note>` badge in the marker popup when
  `c.access && c.access.public === false`. New `.popup-access` style in
  `style.css`. No other country is affected (none set the field today).
- **Reuse contract for future providers:** set `access` exactly as above when
  your source can tell you a site isn't open to the general public
  (access codes, "company only" flags, depot/truck designations). Nothing
  else needs to change — the popup is already generic.

## What changed

- `app/providers/no-nobil.js` — new exported `availability()` + `access`
  field on mapped chargers (omitted for public sites, so the payload and the
  other countries are unchanged).
- **`app/httputil.js` — a real bug found while verifying this:**
  `fetchWithRetry()` forwarded only `headers` into `fetch()`, silently
  dropping the caller's `method` and `body`. NOBIL's datadump is a **POST
  whose `apikey` lives in the body**, so every request arrived bodyless and
  NOBIL answered `401 "Get a valid api-key at NOBIL.no"` — which is what
  kept Norway empty. (Repro: bodyless request → 401, same request with the
  body → 200 + full 51 MB dump.) The helper now forwards `method`/`body`
  verbatim. Only NOBIL uses POST through it; the other 21 call sites pass
  headers only and are unaffected (all providers re-fetched fine after the
  change). Pinned by `test/httputil.test.mjs` (local echo server that 401s
  when the body is missing — no network needed).
- `public/js/app.js` — `popupHtml()` renders the access badge (generic,
  country-agnostic).
- `public/css/style.css` — `.popup-access` (amber badge, distinct from the
  status colours so it reads as a property of the site, not its live state).
- `test/fixtures/nobil-nor.json` — one mappable station now carries
  `Availability: "Employees"` (a real register value) so the mapping is
  pinned end-to-end without the live key.
- `test/nobil-mapping.test.mjs` — the fixture test now asserts exactly one
  of the 9 mappable stations is flagged (`Employees`), and a new
  `availability()` unit test pins all four register values
  (Public/absent → null; By appointment/Visitors/Employees →
  `{public:false, note}`).
- `test/httputil.test.mjs` — pins the method/body forwarding with a local
  echo server (no network).

## Verified

- `npm test` 31/31 (was 28; +`availability()` unit test, tightened fixture
  test, +2 httputil tests).
- Live pull of the `Availability` distribution above taken directly from the
  dump with the real key (2026-12-23).
- Badge rendering verified in a real browser against a station carrying the
  field (see commit / screenshots on request).

## Open

- When other registers expose access data (e.g. an AFIR "access" field, or
  OCPI's access-control semantics), set the same `access` field from those
  providers — no client changes needed.
- Optional: if NOBIL ever adds finer values, only `availability()`'s value
  mapping needs extending.
- ~~NO contributes 0 markers on this box~~ — the httputil fix should let the
  normal sync pull the full dump again; the local egress also truncates
  large bodies, so the date-chunk fallback may still be needed here (a
  healthy deploy does not). Verified working: one full 51 MB dump with the
  real key → 817 stations ≥300 kW, 95 flagged non-public.
