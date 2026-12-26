# Field-availability matrix (CPO enrichment — S0)

What each provider **extracts today** vs what its **upstream API carries** that
we discard or don't have. This is the source of truth for the enrichment
decisions (S1 audit, S2 connector extraction, S3 pricing).

Legend per cell:
- **S** = extracted into the charger object today
- **R** = present in the raw payload, currently discarded (low-hanging)
- **N** = not present in the API (a UI would have to say "not provided")
- **?** = not verified yet (provider file not read in this pass)

Charger fields surveyed: **cc** = connector count · **ct** = connector types
· **cp** = per-connector power · **pr** = adhoc/dynamic pricing · **av** =
live availability/occupancy · **lu** = last-updated/last-used.

| provider | CC | upstream (shape) | tier | cc | ct | cp | pr | av | lu |
|---|---|---|---|---|---|---|---|---|---|
| gb-eco-movement | GB | Eco-Movement PCPR (OCPI 2.2) | live* | R | S | R | N | S | N |
| gb-mfg | GB | MFG open data (OCPI 2.2) | live | R | S | R | N | S | R |
| gb-fastned | GB | Fastned UK (OCPI 2.2, `/tariffs` endpoint) | live | R | S | R | **R — verified live**: `{currency:"GBP", elements:[{price_components:[{type:"ENERGY",price:0.6583,vat:20}]}]}` | S | R |
| gb-be-ev | GB | Be.EV via Fuuse proxy (OCPI 2.2) | live | R | S | R | N | S | R |
| gb-osprey | GB | Osprey (OCPI 2.2.1 bulk dump, `tariffs:[…]` array) | live | R | S | R | **R** — tariffs array in the payload we already fetch | S | R |
| gb-gridserve | GB | Gridserve (OCPI 2.2, `/tariffs` documented) | daily | R | S | R | R | S | R |
| de-bundesnetz | DE | BNetzA register (versioned CSV, 6 connector slots) | daily | R | S | R | N | **N** (no live state in the register) | N (pub date in filename) |
| fr-irve | FR | IRVE: static CSV + dynamic CSV (per-PDC `etat_pdc`, `occupation_pdc`) | live+daily | R | S | R | N | **S** (~67% of PDCs covered) | N |
| se-nobil | SE | NOBIL register (typed attrs) | daily | R (EVSE UID / Connector ID per group) | S | R (Charging capacity, Voltage, Amperage) | N | **R** (Connector status, timestamp, Power consumption attrs) | R (csmd.Updated) |
| no-nobil | NO | NOBIL register (same core) | daily | R | S | R | N | R | R |
| swiss-ocpi | CH | ich-tanke-strom (OCPI, keeps a status map in `retained`) | live | ? | S | ? | ? | likely S | ? |
| ndw-ocpi | NL | RWS open data (OCPI, `party_id:loc.id`) | daily | ? | S | ? | ? | ? | ? |
| be-eco-nap | BE | Eco-Movement BE NAP (DATEX II v3) | live | ? | ? | ? | ? | ? | ? |
| dk-danish-nap | DK | Eco-Movement DK NAP (DATEX II v3) | live | ? | ? | ? | ? | ? | ? |
| lt-vialietuva | LT | Vialietuva (DATEX2 publication) | daily | ? | ? | ? | ? | ? | ? |
| cy-traffic4cyprus | CY | fixcyprus (DATEX-II XML) | daily | ? | ? | ? | ? | ? | ? |
| finland-afir | FI | Digitraffic AFIR NAP (OCPI) | live | ? | S | ? | ? | ? | ? |
| ie-tii | IE | TII OCPI service | live | ? | S | ? | ? | ? | ? |
| pl-eipa | PL | UDT EIPA register | daily | ? | ? | ? | ? | ? | ? |
| es-ripree | ES | MITECO RIPREE (daily export) | daily | ? | S | ? | ? | ? | ? |
| gr-ypfahi | GR | ΜΥΦΑΗ register | daily | ? | ? | ? | ? | ? | ? |
| pt-mobie | PT | MOBI.Data NAP | live | ? | ? | ? | ? | ? | ? |
| mt-rews | MT | REWS register | daily | ? | ? | ? | ? | ? | ? |
| tr-epdk | TR | EPDK register | daily | ? | ? | ? | ? | ? | ? |

\* eco-movement: per-CPO tokens; the bulk pull carries no per-record
`last_updated` (`publishedAt: null` in the sync log).

## Verified directly in this pass (evidence, not inference)

1. **Fastned UK `/tariffs`** — called live with the project credential:
   returns OCPI Tariff objects: `currency: "GBP"`, `elements[].price_components[]`
   with `type: "ENERGY"`, `price: 0.6583`, `vat: 20.0` — i.e. **£0.6583/kWh +
   20 % VAT** adhoc price. The `locations` objects also carry a
   `last_updated` we currently fold into `publishedAt` only.
2. **NOBIL (SE full dump, 10,741 stations)** — every connector group carries
   the attributes: `Connector`, `Charging capacity`, `Voltage (V)`,
   `Amperage (A)`, `EVSE UID`, `EVSE ID`, `Connector ID`, `Connector status`,
   `Connector Error status`, `Connector sensor status`, `Power consumption`,
   `timestamp`, `Manufacturer`, plus station-level `Updated`, `Vehicle type`,
   `Accessibility`, `Payment method`, `Reservable`, `Charge mode`,
   `Fixed cable`, `Energy carrier`. **No price attribute anywhere** → pricing
   is **N** for NO/SE. `Connector status` + `timestamp` + `Power consumption`
   are the raw material for the later "last used / offline frequency" ideas
   (S5).
3. **FR IRVE** (read in full) — per-PDC `etat_pdc` (en/hors service) +
   `occupation_pdc` (libre/occupe/reserve) extracted as `status`, ~67 %
   coverage; per-PDC power present in raw; `city`/`postal_code` left empty
   (a cheap name-side enrichment in itself).
4. **DE BNetzA** (read in full) — six fixed connector slots
   (`Steckertyp1..6`, `Nennleistung Stecker1..6`, `EVSE-ID1..6`): connector
   count + per-connector power are all in the raw CSV; the mapper keeps the
   site max + type set only. No live availability in the register (hardcoded
   `status: "unknown"`), no pricing.

## Consequences for the stages

- **S2 connector count + breakdown** is a mapper-side change in ~10
  providers (all the **R** cells in cc/cp): keep the strongest-connector
  rule, *plus* record `n_connectors`, `n_evse` and a `connectors[]` breakdown
  `[{type, kw}]`. Nothing upstream changes; no new fetch. DATEX-family cells
  get resolved when their files are read (marked **?**).
- **S3 adhoc pricing** has three ready feeds **in the UK** (Fastned verified,
  Osprey tariffs-in-payload, Gridserve `/tariffs`) — all daily/live tier,
  small payload. NO/SE are **N** (register has no price) — the UI must show
  "no public adhoc price" there, and DE likewise. Pricing therefore ships
  per-provider with an explicit capability flag, never a guessed number.
- **Availability** is already S for the OCPI family + FR; **R** for NO/SE
  (unused today); **N** for DE and the static registers. This is the axis
  where *higher frequency* actually pays (S5) — the static registers cannot
  gain liveness no matter how often we poll.
- **Historical ideas** (S5, tracked not built): `timestamp`/`Power
  consumption` in NOBIL and `last_updated` in OCPI feeds allow
  "last used at site X" and "hours out of order" once we retain N snapshots.
  That needs a small time-series store (or ring buffer in Redis) and a
  policy on what to keep — deliberately out of scope for S2/S3.
