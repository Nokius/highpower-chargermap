> **GitHub:** #187 — mirrors this file.

# Issue 119 — sync worker prints an empty error when a provider loads fine but keeps 0 chargers

* Status: resolved (shipped in v0.7.4)
* Owner: Nokius
* Area: `app/sync-country.js`

## Context

Discovered while debugging issue-117. When a provider's `load()` **succeeds**
(returns chargers, no exception) but **none** of them pass the dataset rule
(`c.country === COUNTRY && passesDataRule(c)` → `p.final.length === 0` —
exactly Malta's situation: 32 pillars, strongest 60 kW, `MIN_KW = 300`), the
worker's failure branch fires:

```js
const good = perProvider.filter((p) => !p.error && p.final.length);
...
if (!good.length) {
  console.error(`Sync ${COUNTRY} failed (all providers): ${perProvider.map((p) => p.error).join(" | ")}`);
  ...
  process.exit(1);
}
```

Since no provider actually threw, every `p.error` is `null` and the message
prints as `Sync MT failed (all providers):` — **empty**. Operators then chase
a phantom network/upstream failure (this took a full in-cluster probe to
disprove) instead of seeing the obvious: loaded 32, kept 0, strongest 60 kW.

The same empty string lands in the `metadata:sources:*` `error` field via
`error: p.error || ""`, and `fetchedAt`/`publishedAt` are blanked for a
provider that did fetch — so the sources page would show "no data, errored"
instead of "fetched, nothing qualifies".

## What to do

In `app/sync-country.js` (and a small side-effect-free helper, so tests don't
import the worker and its Redis connect-at-import-time):

1. Distinguish "provider threw" from "provider loaded, 0 kept" in the
   `!good.length` branch. The log line joins a per-provider reason instead of
   the raw `p.error` (`null`): threw → `<name>: <err>`; loaded but 0 kept →
   `<name>: loaded N chargers, none above 300 kW DC (the map's minimum)`;
   loaded 0 from source → `<name>: loaded 0 chargers from the source`.
2. The `metadata:sources:*` `error` field deliberately stays
   `p.error || ""`: a healthy-but-empty provider must NOT show a red
   "outdated" badge on the freshness table (that would be a lie about the
   feed). The kept=0 explanation lives in the log line and, for MT, in the
   sources-page note (issue-118).
3. A unit test covers all three branches.

## Decision already made (issue-117)

`kept=0` countries (currently only MT) are **expected** and the worker keeps
exiting non-zero for them (so a genuinely broken MT still alerts) — but the
log and metadata must say exactly why. Changing MT to exit 0 is explicitly
**not** part of this issue.

## Close conditions

* No sync worker run can produce a `failed (all providers):` line with an
  empty reason.
* A loaded-but-kept-0 provider's log line states the load count and the
  threshold.
* Tests cover the three branches; full suite green.
* CHANGELOG entry + PR.
