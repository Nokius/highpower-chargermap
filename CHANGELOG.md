# Changelog

## [Unreleased]

## [0.7.12] - 2026-12-27 — sync kick no longer crash-loops on fresh data
- **Fix** a deploy kick that left every feed within its refresh window was
  reported as a total sync failure and retried into a crash loop (seen in
  the v0.7.11 kick of the daily countries — no data was ever lost, but the
  jobs red-alerted). "Nothing due" is now a clean success: the run skips
  the redundant rewrite and just signals the cache (issue-158/#237).
- **Fix** the freshness canary false-alarmed for the first few minutes
  after each sync slot: while a slot's job is still running (up to its 15-min
  cap + controller lag), the data legitimately reflects the previous slot,
  so the budget tolerates that window — without it, a healthy feed read as
  "6 h old, over budget" three minutes after its own refresh ran
  (issue-158/#237).
- **Tooling** the release sync kick also kicks countries on the 30-min
  (frequent) tier, so a country that just moved to a faster cadence refreshes
  its metadata at deploy time instead of on its next fast tick.

### For users
- **Nothing to do — and no change to your data.** This is a fix for an
  operational false alarm: after a release, the automatic data refresh could
  report "sync failed" for countries whose data was in fact up to date, and
  retry in a loop. Your chargers were never affected; now the quiet,
  everything's-fresh case simply stays quiet.
- **United Kingdom:** the 30-minute refresh of the live feeds (Eco-Movement,
  Fastned, Osprey, Gridserve) is running on the live site as of v0.7.11 —
  the sources page shows "30 min" for them, and MFG/Be.EV stay daily.


## [0.7.11] - 2026-12-27 — S4 30-min GB cadence, honest feed errors
- **Diagnostics** when an upstream feed's TLS certificate expires (as MFG's
  did on 2026-12-26), the sources page now says so in plain terms instead of
  the generic "fetch failed" — and the retry log stops calling it a rate
  limit (issue-157/#236).
- **S4 (CPO enrichment)** GB availability now refreshes every **30 min** —
  the sources page says "30 min" instead of "24 h" for the four live OCPI
  feeds (Eco-Movement, Fastned, Osprey, Gridserve). `frequent` is a new
  per-provider tier: one 30-min cron per frequent country, and the worker
  pulls each provider when its *own* tier is due — MFG and Be.EV stay daily
  (their rate limits). Skipped providers re-serve last-good data, and the
  freshness table / canary / Go API all know about the tier. The "24 h" label
  users saw was the old daily tier: S4 simply never shipped (issue-149/#223).
- **Tooling** `release-ship.sh`: the post-deploy sync kick silently created
  zero jobs (a word-split swallowed the schedule, and the `--from=cronjob=`
  form is rejected by current kubectl clients). The loop now reads the
  cronjob list line-by-line, uses the supported `--from=cronjob/name` syntax,
  and warns loudly if a kick creates nothing (issue-156/#234). Shipped to the
  operator's machine; reaches `main` with the next release.

### For users
- **United Kingdom: the live feeds are back to a 30-minute cadence.** Eco-Movement,
  Fastned, Osprey and Gridserve now refresh twice the hour — the data-sources
  page says "30 min" instead of "24 h". MFG and Be.EV stay daily: their
  rate limits forbid faster polling.
- **Honest errors when a feed is down.** If a feed's TLS certificate expires
  (as MFG's did on 2026-12-26) the sources page now says so in plain words
  instead of "fetch failed". Your data is never blanked by this — the last
  good chargers keep showing until the feed recovers.
- **Behind the scenes:** the post-deploy sync kick in the release tooling
  actually kicks the sync jobs now (it silently created zero before).

## [0.7.10] - 2026-12-26 — iOS map fix, readable release notes, post-deploy sync kick
- **Fix** "What's new" on the sources page: release bodies written as wrapped
  lines rendered one bullet per physical line (~20 fragments for the v0.7.9
  notes). Lines now fold into logical blocks — a wrapped bullet is one item
  again (issue-153/#230).
- **Fix (iOS)** zooming in to individual chargers could freeze the whole
  browser: the disc stage added every matching marker (14k+) in one go, and
  every marker's popup HTML was pre-built at page load. The disc stage is
  now viewport-culled — only what's on screen lives in the DOM, pans swap
  the delta — and popup content builds on first open. Verified with an
  iPhone 13 profile: the freeze scenario (overview → city zoom) now peaks
  at a handful of marker nodes instead of fourteen thousand; desktop
  behaviour is unchanged (issue-153/#230).
- **Release tooling** `release-ship.sh` kicks the daily sync jobs after an
  upgrade so a release that changes the data shape writes fresh data in
  minutes instead of waiting for the next 03:00 UTC run (the v0.7.9 dots
  sat off for the same reason; issue-153/#230).
- **Panel** the persistent "Live availability" legend card is gone from the
  filter panel — the one-line legend inside each dot popup is the legend
  (it sits where you're looking), and the panel is real estate (issue-154/#232).
- **Fix (map)** zooming in sat on the old badges/clusters for a second (and
  briefly went blank) because the disc stage built its ~1,000 icons in one
  synchronous pass after each zoom. The first chunk now lands in the same
  frame the old stage clears — no blank — and the rest streams in over
  following frames; stage transitions always land correctly, on desktop and
  mobile (issue-155/#233).
- **CPO logos** Q1 (rebranded domain), Flensburger, Ignitis and Team Energie
  now show their current marks — four icons added/fixed, manifest regenerated.

### For users
- **iPhone: the map no longer freezes when you zoom in to the chargers.**
  Deep zooms now draw only what fits on screen, so Safari stays responsive;
  desktop looks and behaves exactly as before.
- **The "What's new" list on the sources page is readable again** — one
  bullet per point, instead of one per wrapped line.

## [0.7.9] - 2026-12-26 — Per-socket availability in map popups (UK first)
- **144/#221** Map popups now show availability **per connector** for the
  enriched feeds: one mark per socket next to each connector type — full dot
  free, half-moon in use, cross broken/offline, ring "no live state from this
  source". The shape carries the state, colour is a bonus, so the display
  reads in grayscale and for red-green colour-blind users. Up to 6 marks per
  row; anything beyond that becomes a `+N` chip carrying the same mark, so
  dots + chips always sum to the site's socket total. A legend is shown in
  every popup that uses the display, plus a persistent one in the filter
  panel. Sites whose source carries no per-socket state keep the old display.
- **144/#221** Rollout is **opt-in per provider** (`S2_PROVIDERS`): the six UK
  OCPI feeds ship it (they report real free/in-use/broken per socket); NOBIL
  (NO/SE) and the German register keep the old display for now — Germany in
  particular would render as walls of hollow "no data" marks, which is noise.
  Widening the rollout is one line in that set once a source is proven.
- **144/#221** The providers that ship it now report per-socket state
  (`available` / `in_use` / `faulted` plus a `status_known` counter) instead
  of a single site-wide number — honest about which sockets the source can
  actually see. The popup also states the freshness: when we last pulled the
  source and, when the publisher stamps it, when the publisher last updated.
- **152/#228** Türkiye: the EPDK register renamed the **ZES** network to
  **Electrip**; the map follows the register, a `zes → electrip` alias keeps
  any pre-rebrand value on the one current key, the dead logo is pruned by
  the manifest generator, and docs are corrected.
- **Sources page** tidied: the Sweden note is gone (the table row already
  names the publisher), the Norway note keeps its non-public-locations line,
  and the table was regenerated — the Sweden row still showed the retired
  Trafikverket/DATEX II feed and the GB Gridserve row was missing.
- **DEPLOY.md** post-v0.7.8 corrections: install step 4 no longer justifies
  the forced job name via the removed `job-name` label (that rationale was
  the exact mechanism the issue-151 fix deleted), the object count reads 30,
  and the first-run notes explain why the job-history limits matter on small
  nodes.
- **Enrichment tooling**: `tools/cpo-enrichment-audit.mjs` (per-provider
  coverage report over the field matrix, with a `--patch` mode) and the
  field-matrix research note — the basis for the remaining pipeline stages
  (S3 ad-hoc pricing, S4 higher-frequency pulls, S5 historical series).
- **Release tooling** `release-ship.sh` now fails loudly at the door when
  `kubectl` cannot reach the cluster (missing `KUBECONFIG` in the invoking
  shell): before, the ghcr-pull read failed silently behind a `2>/dev/null`
  and the script exited with the misleading "no GHCR token" message after
  nothing had been done — exactly what the v0.7.7 ship hit.
- **Images**: the S2 design mockups (`public/mockup-*.html` + their CSS/JS)
  stay out of the shipped image via `.dockerignore` — dev carries them for
  design review, the public image carries only the finished app.

### For users
- **UK fast-charging stations now tell you what's free, per socket.** Open a
  station's popup and each connector type shows one small mark per socket: a
  green dot is free, a blue one is in use, a red one is out of order, and a
  hollow one means the operator's feed doesn't report that socket's state. If
  a station has more than six sockets of a type, the rest are shown as a
  small "+number" — the exact count is never hidden.
- **You can always tell how fresh the numbers are.** The popup states when we
  last pulled the data and, where the operator stamps it, when the operator
  last updated it — so a freshly pulled but stale feed reads honestly.
- **Truck marks are explained, not guessed.** The filter panel carries a
  small legend for the availability marks, and every popup that uses them
  repeats it, so nothing is left to guessing.
- **The UK feeds lead the rollout on purpose.** Other countries show the new
  display only once their source reliably reports per-socket state; until
  then they keep the familiar "N free" line.
- **Turkey's ZES is now Electrip.** The operator rebranded in the national
  register; the map followed, and the old name no longer appears as its own
  entry.

## [0.7.8] - 2026-12-26 — Hotfix: the data refresh stopped after a cluster upgrade
- **151/#226** After the hosting cluster moved to Kubernetes v1.36, every sync
  job was rejected at creation time: the chart set a static `job-name` label in
  the pod template, and the new API validation requires it to equal the Job's
  full name — which cron jobs carry with a schedule suffix a static value can
  never match. No pod started, no log was written, and the freshness canary
  only sees data age, so the breakage sat silent until data was ~28 h old.
  The chart no longer sets the label, and `test/chart-render.test.mjs` now
  fails on any reintroduction — the bug is caught at chart-test time, not at
  03:00 the next morning.
- **151** Finished sync jobs are reaped promptly
  (`successfulJobsHistoryLimit: 1`, `failedJobsHistoryLimit: 1`): the sync
  pods request 2 GiB and k8s kept the last 3 finished jobs, so their requests
  piled up on the small nodes and the next dense sync window could not
  schedule (every new job stuck Pending). Found while recovering the missed
  runs — the live backfill hit exactly this.

### For users
- **Your map data will stop going quietly stale.** The hosting cluster was
  upgraded, and the upgrade broke the daily data refresh in a way that looked
  healthy — no error, no failed sync, just numbers that slowly aged. It is
  fixed now, and a test guards against it coming back silently.
- Nothing about the map changed. This release only repairs the refresh
  pipeline behind the data; the markers, the HDV view and the sources page
  are exactly as before.

## [0.7.7] - 2026-12-25 — Sweden national register (NOBIL), UK Gridserve, HDV truck detection, volume canary
- **142** Sweden now pulls the **real national register**, not test data:
  the Energimyndigheten developer page shows the Swedish charging
  register is run by **NOBIL** (Svea Vägen) — the same operator, API and
  key as Norway's register. `no-nobil.js` became a shared per-country core
  (`makeNobil(cfg)`); Norway keeps its exact config, and new `se-nobil.js`
  wraps the same core with `countrycode=SWE`. One `NO_NOBIL_API_KEY` covers
  both countries. The old `se-trafficdata` provider (Trafikverket's
  Eco-Movement feed, catalogue-labelled “TEST … Static”, ~16 markers, no
  live status) is deleted. Verified live 2026-12-25 with the shared key:
  10,741 stations (10,631 marked public), updated through today —
  1,106 DC ≥300 kW markers (max 1,300 kW), re-counted independently
  from the raw dump. `Vehicle type` is present on every station, so
  the heavy-transport mark works from the register itself.
  The “test data” hint on /sources is replaced; docs and the Go status
  fixture follow.
- **143** SE CPO identity: the NOBIL register spells several Swedish
  operators in forms that fragment the CPO rows — `bev_r` (its own
  operator, bevr.se — **not** Z-kW), `lir` (the register's spelling of
  Z-kW, "LIR Teknik AB / Z-kW"), `heavy` ("Heavy Duty OKQ8 SE" = Q8's
  truck arm, one row with DK's Q8H), `eon` (one site), and 11 operators
  whose names carry HTML entities (`re&amp;go` — 230 stations). A shared
  `decodeEntities` in the NOBIL parser fixes the new writes; aliases cover
  the pre-decode caches. 20 operator icons added from the operators'
  websites (Virta, Preem, Z-kW, GITO, Einride, …).
- **143/volume canary** `tools/canary-volume.mjs` (in `live-canary.yml`,
  state via `actions/cache`): records each country's marker and HDV counts
  per version — a country serving **fewer** markers than the previous
  version (or a country vanishing) fails the run; an HDV drop warns. The
  freshness canary (136) sees stale data; this one sees a deploy that
  quietly changes what the map shows.
- **095 (HDV continued)** GITO (`hdv: only`, grade A — "laddstationer där
  tunga transporter behöver dem", 20 stations all DC, 18 ≥300 kW, zero AC)
  and Einride (100% truck company, 4 sites ≥300 kW) added to
  `hdv-cpos.json`; Erinion deliberately excluded (general fleet telematics,
  on-site plant charging). SE HDV 103 → 125. The name detector now catches
  the Swedish `lastbil*` family (`lastbilar`, `lastbilsladdning`,
  `lastbilsladdare` — the old `\b(lastbil)\b` matched only the singular):
  23 more Swedish truck-charger sites marked, 0 false positives on the
  car-name test set.
- **DEPLOY.md** documents the volume canary and the marker-shape deploy
  ramp (a marker-shape change lands per country on its next sync; the
  volume check distinguishes that ramp from a regression).
- **140/#214** New UK source: **Gridserve's own OCPI open-data API**
  (PCPR, `api.gridserve.com/ocpi/v1`), gated by a single
  `ec-subscription-key` header (`GB_GRIDSERVE_API_KEY`). Reuses the shared
  OCPI mapper (it can't drift from the other four UK OCPI feeds), reads
  the `{locations:[…]}` envelope, registered as a sixth GB source (daily
  tier). Until the key is supplied it fails cleanly and the other UK
  sources run. Verified live (2026-12-25, maintainer key): 225 locations,
  102 DC ≥300 kW markers, 300–400 kW — 98 under CPO **Gridserve** (the
  feed stamps operator "GRIDSERVE-GRD"/"Gridserve Electric Freightway";
  one alias merges them) plus a handful of partner-operated chargers
  (GXO, Yusen, Nissan) kept under their own CPOs. Compose/chart
  passthrough, the usual docs, and a token-free mapping contract test
  included.
- **139** The "What's new" section on the sources page lost its
  "Full changelog" footer link on the real v0.7.6 notes: the
  renderer suppresses the link when the notes already mention the
  changelog, and the test guarded the *word* in the text while the
  actual notes said "…with a link to the full changelog." in plain
  prose. The guard now checks for the `CHANGELOG.md` path in the raw
  body (the only real duplicate), so the link always renders and
  points at the deployed tag's changelog.
- **138/#210** Release tooling: first live run (v0.7.6) exposed two
  defects, now fixed. `build-image.yml` passed `--verify` to
  `gh release create` — a flag the runner's gh does not have, so the
  `create-release` job aborted and the v0.7.6 release was created by
  hand; the flag is dropped (the `gh release view` below it was already
  the verification). `scripts/release-ship.sh`'s image-wait probe sent
  the GHCR token straight as `Authorization: Bearer <pat>` on the
  manifest endpoint — a form GHCR answers with 404 (the kubelet
  exchanges it first), so the wait timed out although all three images
  were present; the probe now performs the same token dance as
  `tools/preflight-pull.sh`. Next release ships unaided end-to-end.

### For users
- **Sweden is now real data.** The Swedish part of the map comes from the
  national charging register (NOBIL, the same operator and key as
  Norway's register) — 10,000+ stations replacing the old test feed.
- **Swedish operators read right.** 230 stations that said "RE&GO" now
  show their proper names, operators are grouped the way they brand
  themselves, and 20 Swedish operators got their logos.
- **More truck chargers in the Heavy-duty view.** The Swedish truck-charging
  names ("lastbilar", "lastbilsladdning", "lastbilsladdare") are now
  recognised, and two more truck-only operators — GITO and Einride — are in
  the view.
- **New UK source: Gridserve's truck fast-charging network** (own open-data
  API; shows up once its access key is configured server-side — the other
  five UK sources are unaffected either way).
- **A quieter safety net:** the deploy check now also records how many
  chargers each country shows per version, so any release that would shrink
  a country's map is flagged immediately instead of by eye.
## [0.7.6] - 2026-12-25 — HDV view, license column, release tooling
- **136** Sync CronJobs now pin `timeZone: UTC` (chart 0.3.13). Without it
  the control plane used its own local time — on IONOS mk8s that is
  Europe/Berlin, which shifted every slot one hour off its UTC label (the
  "03:00" sync ran at 02:00 UTC). The canary also no longer misses stale
  data: a new `tools/canary-freshness.mjs` step in `live-canary.yml`
  asserts each source's last fetch is within its own tier's window for the
  current time of day (schedule-aware, so healthy daily registers never
  false-alarm). Live-tier breach → red run; daily-tier breach → warning.
  Built after the running site was found serving 6-hourly feeds ~9.5h old
  (one sync slot had produced no data) — a state the old canary, which only
  counts stations, could not see.
- **135/#206** Sources page: a **"What's new"** section (below
  "Support the project") shows the user-facing release notes for the
  deployed version. The notes live in `CHANGELOG.md` under each release's
  "For users" subsection — the single source of truth; at tag time
  `build-image.yml` creates the GitHub Release from those lines, and
  `public/js/release-notes.js` fetches the release body at page load and
  renders it (CSP allows `api.github.com`). No notes → the section stays
  hidden. The map app stays uncluttered: no popup, footer untouched
  (decided with the user 2026-12-25).
- **134** Fix: the `sources.html` meta description (the search-engine
  snippet) still said "18 europäische Länder" — now 20, matching the page
  and the registry. The only remaining stale country count (GH #205).
- **133** Fix: in the Heavy-duty CPO view, clicking a country badge no longer
  shows non-HDV sites — the `is_truck` gate now holds through the country
  drill (was 373 German stations, now the 20 HDV ones). Back from a country
  drilled in from the truck view returns to the truck view; the chip reads
  "Germany · Heavy-duty CPO" (GH #204).
- **132/#203** The "Heavy-duty CPO" checkbox now selects **every operator
  with at least one HDV-marked EVSE** — the exact set whose rows wear the
  per-row truck icon (box and chips now agree; 52 operators / 143 sites
  instead of 11 / 71). QA confirmed no car sites leak (the `is_truck` gate
  holds for all operators at every slider band) and unchecking is unchanged
  (all CPOs, identical to the Top 20 box).
- **131** Sources page: the "Live countries" table's **Link** column is
  replaced by a **License** column (issue #202). 24 sources audited: 9 now
  carry a recorded license (DE/IE/ES/GR/LT/BE/DK/NO = CC BY 4.0, FR =
  Open Licence 2.0, SE = CC Attribution); the rest read "No license
  published" — never guessed, muted in the UI. The source URL remains in
  the cell's tooltip.


### For users
- **New: the Heavy-duty view.** Every fast charger a truck, bus or van can actually use — 52 operators, 143 sites — marked from fleet intent, not guesswork. One click from the CPO list.
- **Truck view holds up under focus:** pick any country while it's active and the map shows only that country's truck-capable chargers — the truck filter now follows you, and the operators listed are exactly the ones marked with the truck icon.
- **The sources table now shows each register's license** — CC BY, open licence, or "no license published" — so you can see at a glance which national data you're allowed to reuse.
- **New: a "Support the project" section on the sources page** — how this map is funded (spoiler: it isn't — no ads, no tracking; donations are welcome and optional).
- **New: this "What's new" section** — the release notes live on the sources page, with a link to the full changelog.
## [0.7.4] - 2026-12-24 — live (v0.7.3) deployment hardening, part 2 (chart 0.3.12)

### 🖥 Live-vs-dev UI comparison follow-ups (issues 121–122, 124–125)
- **121** "sample data" badge on the Go-API shape — shape-agnostic derivation
  in `public/js/status-badge.js` (Node-shape labels unchanged).
- **124** Footer showed `dev` on tagged release images: the Go shape has no
  `version` field. `version-footer.js` now prefers `/api/status` values and
  falls back to a `version.json` **baked into the front-end image at build
  time** (CI build arg, validated as JSON; no Go toolchain needed). `index.html`
  uses the shared script (the inline copy in `app.js` is gone). One
  implementation serves the map page and all four static pages.
- **125** Live CPO Top 20 was effectively empty: the k8s sync path wrote RAW operator names ("Circle K", "Q8H") to Redis while the Node merge normalized them ("circle", "q8") — and the Go API serves Redis verbatim. `normalizeCPO` is now shared from `merge.js` and applied at write time in `sync-country.js`, so both shapes carry the same keys. The curated top-20 list now carries `powerdot` (was `power`, which normalization never produces) — the Node build was missing the Powerdot row too.
- **122** (no code) Live `GB_ECO_MOVEMENT_TOKENS` secret is not a JSON array;
  operator fixes the value, runbook in the vault.

### 🛠 Helm chart fixed for real clusters (issues 108–113)
Five latent faults surfaced by the first live deployment (IONOS mk8s), each
individually plausible-looking and only fatal in combination:
1. `values.yaml` carried Go template strings as image repository values —
   values files are never evaluated, so every image ref rendered as the
   literal `{{ … }}` text (`InvalidImageName`). Registry is now composed in
   the templates.
2. The documented `sync.envFrom` shape was the kustomize form
   (`- secretRef: name`); the pod spec needs `secretRef: {name: …}`.
   Runbook + values hint corrected.
3. The per-country CronJob loop emitted **no `---` between documents**, so
   all 20 cronjobs parsed as one mangled object (helm applied 1 of 20).
4. Nine template files lacked trailing newlines — the same class of join
   bug at the file level.
5. The sync command pointed at `/run-sync.sh` (and the wrapper at
   `/app/sync-country.js`) while the image layout puts both under `/app/` —
   exit 127 / MODULE_NOT_FOUND with an empty log. The wrapper is now
   deleted (option B): chart and compose run `node app/sync-country.js`
   directly, matching the server's proven convention.
**A CI render gate** (`helm template` + real YAML parse + image-ref regex +
entrypoint-path check) now runs on every PR — it fails on all five of the
above; `helm lint` and grep catch none of them.

### 🛠 CI: the helm render gate no longer scrapes the releases API (issue 126)
- Helm v4\u2019s \u201clatest\u201d release publishes only signature files as assets (binaries moved to get.helm.sh), so the gate\u2019s asset filter came up empty and every PR failed at \u201cInstall Helm\u201d. The workflow now pulls a pinned helm 3.21.0 from the official mirror, with the archive path explicit. Verified against the pinned binary: 3/3.

### 📚 Runbook & repo hygiene (issues 109, 110, 112, 114)
- `deploy/` (the local values overlay) is now git-ignored; the stray
  `kubectl.sha256` is gone (`*.sha256` ignored).
- `DEPLOY.md` reworked around what the real deployment hit: how to find
  your IngressClass (wrong class = silently empty ADDRESS = 404s), GHCR
  **package** visibility vs repo visibility, the pull-secret pairing rule
  (a listed-but-missing secret fails *all* pulls), secret recreation after
  a namespace wipe (the empty-log `CreateContainerConfigError`), and the
  `create job --from=cronjob` naming quirk. The credential section now
  matches the providers: Osprey's token mode vs the three-variable login
  mode (the URL is required for the latter), the BE/DK NAP fallback
  aliases, and the correct "eight variables, five countries" count —
  mirrored in `SECRETS.example.md`.

### 🐛 Norway sync fixed (issue 116)
The NOBIL dump completeness check had its predicate inverted: a complete
body ends in `]}` — the array closes **before** the wrapper object — so the
check that tested the opposite rejected *every* valid dump as "truncated"
and Norway synced zero markers on every deployment. `parseDump` now accepts
complete bodies and still rejects truncated or wrong-shape ones (hermetic
test covers both).

### 🇲🇹 Malta: the "sync failure" explained, sources page annotated (issues 117–119)
- **Issue 117** — the first-deploy MT job failure was neither a network
  outage nor a user-agent block (a one-shot pod with the provider's own
  client confirmed the REWS KML fetch is healthy from inside the cluster
  under *both* UAs). It is expected behaviour: Malta has no charger ≥ 300 kW
  (strongest DC ~60 kW), so the dataset rule keeps 0 of the 32 pillars and
  the worker reports the country as failed. Decision: live with 0 Malta
  markers for now — a ≥ 300 kW charger appears automatically when the
  register gains one.
- **Issue 118** — the sources page now explains this directly below the
  Live countries table (outside the generated block, so the table generator
  can't clobber it).
- **Issue 119** — the worker could no longer print an empty failure reason:
  a provider that loaded fine but kept nothing below the dataset minimum now
  logs `mt-rews: loaded 32 chargers, none above 300 kW DC (the map's
  minimum)` instead of `failed (all providers):` with nothing after it. The
  freshness table's `error` field still reserves red for genuine fetch
  failures, so healthy Malta is not shown as "outdated".

### 🇳🇱 Netherlands sync: the 63-minute zombie explained and fixed (issue 120)
The NL job hung at 0 CPU with an empty log. The `/proc` walk inside the pod
proved the fetch had **finished** — the full 17.48 MB gzip body was received
and the NDW socket was already closed — but the close had been signalled as
a stream **error** (a TCP reset instead of a clean FIN), and
`Readable.fromWeb(…).pipe(createGunzip())` never propagates that into the
piped reader, so the parser waited forever. Fixed at every layer:
- `ndw-ocpi.js`: body consumption is now `consumeGzippedJson()`, which
  answers a source error deterministically — all `content-length` bytes in
  hand → end the gunzip and **keep the full dataset** (verified in-pod: 100%
  recovered); incomplete → fail loudly. Stage logging plus a 30 s byte
  heartbeat make the next stall a one-line diagnosis.
- `fr-irve.js`: the same latent hang class (131 MB body) is closed — its
  guard now destroys the reader on a source error and heartbeats every 30 s.
- `redis-client.js`: `commandTimeout: 30 s` — node-redis v4 otherwise waits
  indefinitely on a dropped reply.
- cronjobs: `activeDeadlineSeconds: 900` — a stuck worker is killed and the
  job reports Failed instead of blocking the next run.
- `test/ndw-stream-error.test.mjs`: three hermetic tests drive the real
  consumer with a synthetic response (recover / reject / happy path);
  mutation-checked against the pre-fix handler.

### 🏷 Live site no longer mislabels itself "sample data" (issue 121)
A live-vs-dev comparison (Playwright, Go-API shape vs Node shape) caught the
index badge showing **"sample data" on the production site**. `app.js`
switched on `status.mode`, which the Node server emits but the **Go API does
not** — so every visitor to `hpcm.nokius.net` saw the sample-data badge while
the real registers were serving. The badge derivation now lives in
`public/js/status-badge.js` and handles both shapes from the shared-contract
fields (per-source `fetchedAt` + `tier`); the Node labels are unchanged and
the fix is tested against the recorded Go fixture.

The same comparison also found **issue 122** (no code change): the live UK
owner fleet is dark because the cluster `GB_ECO_MOVEMENT_TOKENS` secret is a
list of objects **without the enclosing `[ ]`** — invalid JSON at runtime.
The provider is correct; the stored value needs brackets (operator fix,
runbook in the issue).

## [0.7.3] - 2026-12-24 - 2026-12-24

### 🐳 CI image build repaired (three latent faults, all in the image pipeline)
The `build-image.yml` workflow had been **parser-broken** — every run since
the chart fix recorded a jobless failure (no jobs, no logs) and, because of
the repo rename, the new GHCR package had **no images at all**. Three
faults, each only reachable once the previous one was fixed:
1. `steps.meta.outputs.tags | split('\n') | first` in the frontend job's
   `BASE_IMAGE` arg is rejected by the workflow *parser* (pipeline filters
   aren't valid there) — the whole workflow failed to parse. Now picked in
   the shell, mirroring the metadata action's `tag` / `sha-<short>` format.
2. `frontend/Dockerfile` used `COPY --from=$BASE_IMAGE`, which BuildKit
   rejects (no variable expansion in `--from`) — now an intermediate
   `FROM ${BASE_IMAGE} AS app-base` stage.
3. The frontend job built with context `./frontend`, so `COPY nginx.conf`
   (repo root) could never resolve — now built from the root context with
   `file: frontend/Dockerfile`; `nginx.conf` un-ignored for that purpose.
Verified end-to-end: a dispatch builds and pushes all three images to the
renamed package; the frontend pulls the matching app image. The `vX.Y.Z`
tag event yields images tagged exactly `vX.Y.Z` (what the chart references).


> 65 fixes and features landed on `dev` since 0.7.2 (tracked as issues
> 004–107), plus a pre-public hardening pass — full detail in the entries
> below and in the .github/ISSUES/ records.

### 🔒 Pre-public readiness (issue-103 follow-up)
Before the repository could go public, the pre-launch security detail that
lived in the issue records was scrubbed from the repo and the GitHub issue
bodies (full versions kept in a local, git-ignored vault): which historical
commits carried credential values, the credential inventory of the leak
audit, and the unauthenticated auth-mechanism probe against a third-party
charging API. The standing rule (AGENTS.md): sensitive findings are vaulted;
repo and issue UI carry only the scrubbed form.

### 🎨 Liberapay button now matches the official widget
The inlined donate button (kept inlined on purpose — no third-party JS, no
CSP change) was built with our own spacing and font, so it did not read as
the official Liberapay button. It now ports the official `button.js`
widget's exact metrics (Helvetica Neue 14px, 22px line, the 7px-anchored
mark, 19px label offset) and is verified pixel-identical next to the real
widget.

### 🚒 Heavy-duty CPO filter — a master box for the truck-oriented operators
The CPO card's master row (`All` / `Top 20`) gains a third box: the
truck glyph + **'(beta)'** (the full "heavy-duty CPO" name is in its tooltip
and back chip — the row is tight). Checking it is a view toggle, exactly like Top 20: the map shows
only the truck-oriented operators — the CPOs wearing the truck chip because a
large share of their ≥300 kW fleet is named truck pads (today milence, evn,
g&v; the set re-derives with every sync, so new flags join automatically).
List mirrors the selection, the back chip reads "← Heavy-duty CPO · all operators",
and unchecking it (or the chip, or any box edit) returns to ALL CPOs. Wired
into the existing focus engine (snapshot/restore, the issue-042/045/046
back-button rules) so it composes with the Top 20 view and single-CPO focus
instead of fighting them. Headless-verified (check → exactly the truck set
on, chip + meta correct; uncheck and chip-click restore all).

### ⚡ Performance + ops quick wins — gzip, OSM tile load-balancing, Dependabot, data hygiene
The highest-leverage public-readiness items, one commit:
- **Gzip everywhere** (the big one): nothing in the stack compressed, so the
  ~6.6 MB `/api/chargers` payload went to every visitor uncompressed. Now ~1.1 MB
  on the wire (−83%). The Node single-container form gzip-compresses both the API
  JSON and its own static assets (js/css/html/svg) when the client sends
  `Accept-Encoding: gzip` (small bodies stay plain; `Vary: Accept-Encoding` keeps
  the ETag/304 revalidation correct per encoding). The compose + k8s forms set
  `gzip on` in the nginx that fronts the Go API. Verified: `/api/chargers` 954 KB,
  `js/app.js` 30.5 KB (was 96 KB).
- **OSM tile load balancing**: the page preconnected a/b/c.tile.openstreetmap.org
  but the layer only hit the main host, so the preconnects were dead. Added the
  `{s}` placeholder + `subdomains: "abc"`, and widened the CSP `img-src` to the
  a/b/c hosts (all three copies in sync) so the subdomain loads aren't blocked.
  Verified in a real browser: tiles now arrive from a/b/c with no CSP img errors.
- **Dependabot** (`.github/dependabot.yml`): npm, the Go module, and GitHub Actions.
  Updates target `dev` (not the default branch) to respect the release-only-`main`
  rule; weekly for runtime deps, monthly for CI actions.
- **Data hygiene**: removed two CPOs (`5sarj`, `fortisis`) that were orphaned
  top-level duplicates of their `cpoMap` entries in `tools/research/cpo-rest.json`;
  the canonical copies are unchanged.
- **API documented in the README**: both public endpoints (`/api/chargers`,
  `/api/status`) now have a short section with a real response sample, the status
  enum, gzip behaviour and the rate limits, pointing to DATA_SOURCES.md for the
  per-source license terms.

### 🧪 Deployment-safety tests — UI smoke (CI) + live canary (scheduled)
Closes the gap between "the data shape is right" and "the public site actually
works". Two new, independent guards:
- **UI smoke test in CI** (`test/ui-smoke.spec.mjs`, new `ui-smoke` job in
  `test.yml`): boots the real server against a seeded scratch cache (no network,
  no real data) and drives it with headless Chromium — asserts the page loads
  without a JS throw, the Leaflet map initialises, the view engine renders
  markers, the header count matches the served dataset, and the CPO filter
  narrows the shown set. Catches the change a data-shape test never sees: a CSS
  edit that collapses the panel, a boot-time JS error, an empty map.
- **Live canary** (`.github/workflows/live-canary.yml`): runs the same spec
  against `https://hpcm.nokius.net` every 30 min + on push to `main` + manual
  dispatch. Requires a populated dataset (≥1000 stations) so a deployed-but-empty
  site (sync jobs never ran) fails. A pre-flight skips the full run until the
  URL actually serves this app, so it can be merged before the first deploy
  without a false alarm.
- `@playwright/test` added as a devDependency (Chromium only); both suites are
  hermetic in CI.

### 🔐 Helm chart: opt-in cert-manager TLS (Let's Encrypt, auto-renewal)
- New `certManager` block in the chart (off by default; inert unless enabled):
  enabling it renders an ACME `Issuer` (Let's Encrypt HTTP-01 via the
  ingress) plus a `Certificate` that writes the key pair into the same
  Secret the ingress `tls` block references. Deploy with
  `certManager.enabled: true` + your contact email + the host, and the
  certificate is provisioned and **renewed automatically** in-cluster —
  nothing certificate-shaped is ever committed to the repo (private key
  stays in the k8s Secret; the public cert is not committed either, since
  it rotates every 90 days). Option A (manual cert + `kubectl create
  secret tls`) remains in DEPLOY.md for setups without cert-manager.

### 🛡️ Public API hardened — rate limiting, timeouts, no more Redis-blocking reads (issue-101 M1/M2/M5/M6/M7)
- **Rate limiting on `/api`** in both deployment shapes (issue-101 M7):
  nginx now carries two per-IP `limit_req_zone`s (`/api/` 10 r/s,
  `/api/status` 4 r/s, `nodelay` → 429 on excess) in the Helm chart and the
  compose config; the single-container Node server carries an equivalent
  in-process per-IP limiter (capped IP store, never fails closed). A real
  page load is never touched; a scripted loop of the ~6.6 MB dataset is
  throttled. Closes the main public-abuse surface of the open read-only API.
- **Go API server timeouts** (M1): explicit `http.Server` with
  `ReadTimeout` 15 s / `WriteTimeout` 30 s / `IdleTimeout` 60 s — slowloris-style
  connection pinning on the CPU-limited pods is closed.
- **`buildCache()` cap** (M2): key enumeration now stops at 100k entries and
  keeps the last good cache if the cap is hit, instead of building an
  unbounded one.
- **`/api/status` reads via SCAN, not KEYS** (M5): Redis is no longer blocked
  on the full keyspace per page load. The response shape is unchanged (the
  issue-032 status contract still passes on both the Go and Node sides).
- M3/M4 (Redis TLS knobs; `ClusterIP` default vs the bare-LoadBalancer
  default) remain deploy-time choices documented in DEPLOY.md. M6
  ("refresh subscription never recovers") was re-verified against the
  go-redis v9 source: **false finding** — v9's PubSub auto-reconnects and
  re-subscribes on network errors (3 s health-check ping + reconnect path;
  the message channel is only closed by an explicit `Close()`), so the API
  never needs a watchdog. A guard comment at the subscribe site documents
  this to keep the fix from being "added" as a regression. **Issue-101 is
  fully resolved.**

### 🛡️ Public-secrets hardening — leak audit, Sweden token removal, gitleaks tripwire (issue-103)
- **Pre-public hardening:** a fingerprint sweep of the full git history found
  two credentials in history — the Austria key (hardcoded fallback in
  `at-ladestellen.js`, still reachable from `main`) and a rotating Eco-Movement
  token committed as the Sweden "fallback URL" — plus the Osprey API login
  quoted in issue-088. All other credentials verified absent from history.
- **`se-trafficdata.js` no longer stores any credential:** the token fallback
  is removed; the trafficdata.se catalogue is the sole resource-URL source and
  a catalogue failure falls back to the last good cache (standard path).
- **New gitleaks tripwire (`.gitleaks.toml` + CI):** every push/PR scans the
  working tree **and full history**, with custom rules for the two historical
  leak shapes (UUID key in code, token in a URL). A leaked secret now fails CI
  before it ships.
- **Internal credential register:** `SECRETS.example.md` documents where each
  credential lives (`.env` / CI secrets / k8s Secret) and tracks rotations;
  the per-machine copy (`SECRETS.md`) is git-ignored. `API_KEYS.md` updated to
  point at it (and corrected: 20 countries, DK live, SE keyless).
- Tree cleanups: Osprey username no longer quoted in issue-088; the Helm chart
  maintainer placeholder is a real address.
- **Still to do before the repo goes public** (tracked in the issue): the
  one-time `git filter-repo` history scrub + force-push (`tools/public-scrub.sh`,
  rehearsed and verified). Re-verification downgraded the "rotate first" step:
  the two leaked tokens are public data (the site's own web key; the public
  catalogue token) and need no invalidation — an issued Austria key is being
  requested from E-Control as a robustness upgrade, not a blocker.

### 🇪🇸 Spain — MITECO RIPREE national register live, keyless (issue-099)
- Spain joins the map from the **MITECO RIPREE national register**
  (datos.gob.es dataset e05068001) — a new `es-ripree` provider that POSTs
  once to the MITECO export endpoint and receives the **whole register in one
  ~46 MB UTF-16LE bulk CSV** (one row per charging point, 43,800 rows /
  12,200 sites). **Keyless** — no account, no token — so it sits in the
  **daily tier** (the register is a batch export, and its `ESTATUS` field is a
  static "OPERATIVO" flag, not live availability; markers show the neutral
  `unknown` state, never a false green).
- The export format needed a bespoke parser: coordinates arrive
  Excel-formula-escaped (`="38.3466000"`), power is `350,00 kW` (comma
  decimal + unit), and the file mixes genuinely-quoted fields with unquoted
  fields that contain literal quotes. A whole-stream quote toggle swallowed
  line breaks (only ~7,961 of 43,824 rows parsed); the fix is a per-field
  (RFC 4180) parser that treats a field as quoted only when it *starts* with
  `"`. All 43,824 rows now parse.
- Result: 5,421 DC sites → **238 DC ≥300 kW** (202 after the coordinate
  backstop), max **1.0 MW**, incl. **3 Canary sites** (the plausibility box
  spans mainland + Balearics + Canaries, like the PT box holds the Azores).
  Top operators: CHARGING TOGETHER (IBERDROLA) 46, IONITY 43, IBERDROLA 22,
  ENDESA 22, Wenea 15, Zunder 12, Repsol 5.
- **Operator identity:** the register spells IBERDROLA's retail fleet
  "IBERDROLA CLIENTES" (key `iberdrola`) and its BP-Pulse arm "CHARGING
  TOGETHER" (key `charging`) — one company. `iberdrola` is folded into the
  already-branded `charging` entry ("IBERDROLA | BP PULSE") via
  `CPO_ALIASES`, so the filter shows one row with one logo/site link. "(ZUNDER)
  …" is unwrapped in the provider so it lands on the existing `zunder` key.
- **CPO branding** for the new Spanish operators: Endesa (site favicon),
  Wenea (its "W" mark), Repsol (favicon) and Remo (favicon) get logos + their
  real domains (endesa.com, wenea.com, repsol.com, me-remo.com). The register's
  "CHARG-ELECTRA SPAIN SL" is the Electra brand — a `charg-electra → electra`
  alias folds it onto the existing Electra row (logo + go-electra.com).
  "IBERDROLA | BP PULSE" is one CPO across ES (RIPREE) and PT (Mobi.e) — its
  site is per-country (`iberdrola-bppulse.es` / `iberdrola-bppulse.pt`), resolved
  from the charger's country in the detail card (the Eviny pattern). **Q8**
  became a two-country CPO the same way (DK from the Danish NAP; 53 more
  sites from the Belgian NAP) and carries the same per-country `domains` map
  (`q8.dk` / `q8.be`). IONITY / Zunder / Fastned / Cepsa already had logos.
- Coverage prose bumped for the new EU member: **15→16 EU, 19→20 countries**
  (tagline, /sources lead, app.js comment, README) — guarded by the
  coverage-strings test; the "Not live yet" list drops from 12 to 11 EU
  countries.
- Deploy wiring: `ES` added to the Helm `countries` list (daily cadence) and
  a `sync-es` service to docker-compose. Keyless — **nothing to add to the
  deploy Secret**.

### 🇧🇪 Belgium now runs on the official Eco-Movement NAP — 33 → 709 chargers (issue-098)
- Belgium's source is now the **Eco-Movement Belgian NAP**
  (`nap-be.eco-movement.com`, DATEX II v3, AFIR Energy Infrastructure profile)
  — the AFIR Article 20 register published for transportdata.be. One Bearer
  token (`BE_ECO_MOVEMENT_TOKEN`) unlocks the whole register: static sites +
  each EVSE's live status and ad-hoc price, 1,000-site pages (the provider
  follows the `Link: rel="next"` header — a single call returns only page 1).
- It replaces the keyless road.io OCPI snapshot, which carried mostly AC
  workplace chargers (33 DC ≥300 kW sites). The AFIR register has the
  rapid-charge CPOs in it: **709 DC ≥300 kW sites** now map (Electra 136,
  Sparki 102, MobilityPlus 68, Allego 64, Fastned 62, Q8 53, Spirii 42,
  IONITY 30, …), max **1.5 MW**, 708 with live status. Dataset total
  12,329 → 13,005.
- A missing/placeholder token is treated as a *failure* (last-good data kept
  and the error surfaced on the sources page), so Belgium can never blank to
  zero while the token is absent. The merge layer also prunes `sourceInfo`
  entries for providers that no longer exist in the registry, so a source
  rename leaves no ghost row on the data-sources page.
- All the BE CPOs the register surfaced that had no logo are now branded from
  their own sites' favicons (32×32): **Sparki, MobilityPlus, G&V, EasyCharger,
  Gabriëls, DATS 24, NovoEco, Blink, Plugin, Deconinck, Powerdot** — G&V uses a
  dual manifest key (`g&v` raw / `g-v` normalised). Only one-off CPOs with no
  resolvable site (Castle Energy, PMO) keep a letter badge.
- **Powerdot is one company across four registers.** The BE NAP spells it
  "Powerdot" (key `powerdot`); the PT/FR/PL registers spell it **"Power Dot"**
  (a space → first word `power`), so the first-word normalizer had split it into
  two filter rows. An alias `power → powerdot` in `CPO_ALIASES` (same mechanism
  as bilkraft→eviny) folds them into one row — 20 stations (12 PT, 6 FR, 1 PL,
  1 BE). Distinct `power`-prefixed operators (powercharge, powergo, powerpal,
  powerup) are untouched (different first words).

### 🇸🇪 Sweden flagged as test data on the sources page (issue-097)
- The Sweden feed is labelled by Trafikverket itself as “TEST – Eco-Movement
  Charging infrastructure data – Static” (a snapshot, no live status). The
  `/sources` page now says so in a note beside the UK and Norway ones, and
  the dataset docs mark the feed “live (test data)” instead of a plain live
  source.

### 🔗 Milence: dead domain fixed (issue-096)
- The manifest linked **milence.fr**, which does not resolve. The live site
  is **milence.com** ("Charging the future of road transport"). The shipped
  logo matches the live site's favicon, so only the URL changed (manifest +
  research mirror).

### 🚚 Truck orientation: 73 truck pads marked, truck-heavy CPOs chipped (issue-095, phase 1)
- The sources flag trucks only in the site name, so the client detects truck
  pads from a per-language name list (truck/LKW/Lastbil/Lasten/Lastwagen/
  Transporter). 73 of the 12,329 chargers match; the detection is re-run on
  every data load, so the marks track the live dataset.
- **Truck pads**: their map popup gets a neutral `truck pad` pill (inlined
  Font Awesome `truck` glyph) beside the status pill.
- **Truck-oriented CPOs**: a truck-glyph chip on the CPO filter row when ≥2
  of its ≥300 kW chargers are truck pads **and** that's ≥25 % of its
  fleet — EVN (12/34) and Milence (12/28) qualify today; Q8 joins once the
  Q8H alias (issue-093) lands. Mixed fleets (Uno-X 18/120, 15 %) get no chip.
- **CPO detail card**: a truck-oriented CPO reads "CPO for heavy-duty
  transport" — no share in the card (it lives in the filter-row chip's
  tooltip); any other CPO with truck sites keeps the plain count ("18 truck
  pads / of 120"), so mixed fleets stay honest. Top-20 CPOs span the stat
  full-width.
- The glyph is the Font Awesome Free `truck` (CC BY 4.0, credited in the
  README): the first attempt used mdi:truck, a stroke icon that fills in as an
  unreadable black blob at 13 px — the FA variant keeps the cab and wheels
  legible.
- `test/truck-detect.test.mjs` pins the shipped regex against known truck and
  non-truck names. Phase 2 (per-country vocabulary, location-context pass,
  feed vehicle-class fields) is tracked in the issue.

### 🏷️ CPO detail card: one correct website, not a list (issue-094)
- The operator card previously stacked one link per country for CPOs that run
  different sites per country (Eviny showed DE + NO + DK). It is now
  country-aware: opened from a charger's map popup it links **that** country's
  site (a Danish Eviny charger → eviny.dk, a Norwegian one →
  hurtiglading.eviny.no); opened from the CPO filter list (the whole operator)
  it links the operator's main site (eviny.de). Always one link.
- The per-country link row (`.cpd-sites`) is removed; the popup's operator
  name carries the charger's country so the card can resolve it.

### 🇩🇰 Denmark: Q8 logo + Q8H alias (issue-093)
- The Q8 rows in the CPO filter get the Q8 wordmark favicon from q8.dk
  (32×32 PNG).
- The Danish NAP spells one truck station "Q8H" — that's Q8 Danmark A/S, so
  a `q8h → q8` alias folds both keys into one row from the next sync on
  (same mechanism as bilkraft→eviny, issue-075). The manifest keeps a `q8h`
  entry so a stale cache still resolves to the logo in the meantime.

### 🇩🇰 Denmark: CPO branding for Eviny, Spirii and Clever (issue-092)
- **Eviny** now links to **eviny.dk** for its Danish stations (the manifest
  gained a per-country `domains` entry for DK); the logo stays the shared
  company mark. (The detail card's one-link-per-country display was later
  simplified to a single correct link — see issue-094.)
- **Spirii** (27 chargers ≥300 kW) and **Clever** (212 — Denmark's largest
  high-power fleet) get manifest entries with their site favicons as 32×32
  logos (Spirii's 256 px app icon, Clever's vector favicon rasterised) and
  their websites (spirii.com, clever.dk).
- Mirrored into the committed research (`tools/research/cpo-rest.json`) so a
  future manifest regeneration keeps the entries (issue-022 convention).

### 🏷️ Rebrand: HighPowerChargerMap + hpcm.nokius.net (issue-088)
- The product is now **HighPowerChargerMap** (was HighPowerMap) and lives at
  **hpcm.nokius.net** (was highpowermap.nokius.net). The rename is applied
  consistently across all user-facing SEO/branding: page titles (incl. the
  three German static pages that still read "ChargeMap"), the header `<h1>`,
  Open Graph / Twitter cards, JSON-LD, and canonical URLs on all five pages.
  `robots.txt` and `sitemap.xml` also move off the stale `highpowermap.github.io`
  domain. **Not** renamed (tied to the GitHub repo / would break existing
  links): the GHCR image path, the repo name, and the operator's email.
  Post-merge, point DNS/ingress at the new host and 301-redirect the old
  domain.

### ✍️ Sources-page copy: plainer for end users + now self-tracking (issues 078–087)
- The `#meta` line shows **“Norway”**, not the ISO code (the `COUNTRY_NAMES`
  map predated the NO rollout).
- The `/sources` page drops feed-mechanics jargon an end user doesn't need:
  no publisher cell names a proxy/API anymore (Be.EV, Eco-Movement, Cyprus,
  Osprey, Sweden), the UK hint and the “UK coverage” note say simply
  “several official UK sources”, and the Norway hint drops the CC BY 4.0
  line (that stays in the developer docs). All fixed at the source of truth
  (`source-meta.js`) with the table regenerated, so they survive regeneration.
- The `/sources` intro is a fuller paragraph: 18 countries (14 EU +
  Switzerland, UK, Norway, Türkiye), what a marker is (an EVSE), the 300 kW–
  1 MW threshold, the two-tier refresh, and — as the UK equivalent of AFIR —
  the **Public Chargepoint Regulation (PCPR)** register.
- The country count is fixed to **14 EU + Switzerland** (not “15 EU”) in the
  tagline, README and a code comment — and a new **`coverage-strings` test**
  re-derives the set from `source-meta.js` and fails if any hand-written
  coverage string drifts when a country is added.

### 🔗 Eviny: one CPO across DE and NO (issue-075)
- The filter showed **two "Eviny" rows**: the DE register spells the company
  by its pre-rebrand name "**Bilkraft**" (which had the icon + eviny.de),
  while NOBIL (NO) says "**Eviny**" (letter badge, wrong website). They are
  one company, so `CPO_ALIASES` now folds `bilkraft → eviny` (the same
  mechanism as E.ON/EDRI and Eliso/VINCharge): **one row, 194 chargers
  (113 NO + 81 DE)**, the German icon on both, and the detail card links to
  both websites — **🇳🇴 hurtiglading.eviny.no** and **🇩🇪 eviny.de**
  (per-country `domains` in the CPO manifest; largest fleet first).
  Eviny stays in the Top 20 under its real key. New `test/cpo-aliases.test.mjs`
  pins the alias so a normaliser refactor can't re-split the brand.

### 🔒 Non-public access flag in the marker popup (issue-076)
- The NOBIL register carries a typed **`Availability`** attribute per station
  (`Public` / `By appointment` / `Visitors` / `Employees`) — the provider now
  reads it and puts a generic `access: {public:false, note}` on chargers that
  are **not open to the general public**. The marker popup shows an amber
  **`Access: <note>`** badge for those (95 of the 817 NO stations). The field
  is provider-agnostic: any other country can set the same shape later and the
  popup picks it up with no client change.
- **Fixed a real bug found while wiring this up:** `fetchWithRetry()` only
  forwarded `headers` to `fetch()`, silently dropping `method` + `body` — so
  NOBIL's POST (apikey in the body) arrived bodyless and got
  `401 "Get a valid api-key"`, leaving Norway empty. The helper now forwards
  both. Pinned by `test/httputil.test.mjs` (local echo server, no network).
- Sources page: the Norway label drops the "(NOBIL)" suffix (single source)
  and a note below the table discloses that the register includes non-public
  locations (fleet, depot, truck chargers) — all of them are shown.

### 🎨 Norwegian CPO logos: Avinor, SG Supercharge, FastCharge (issue 077)
- Three NO CPOs showed letter badges (or a plain blue dot for FastCharge):
  **Avinor** (airport charging) now uses the site favicon; **SG Supercharge**
  (SG Energi's network, previously unlisted in the CPO manifest) gets its
  lightning-bolt favicon + a real display name; **FastCharge**'s favicon is a
  blank circle, so its icon is the **chevron from the site wordmark** in the
  brand blue. All 32×32 PNGs in `public/logos/`, wired into `cpo-logos.js`
  and pinned in the research manifest (issue-022 convention).

### 🇳🇴 Norway — NOBIL national register live as the first (and owner) NO provider (issue-074)
- New provider `app/providers/no-nobil.js`: NOBIL is the Norwegian national
  charging register, operated by **Enova SF** (the state's green-transition
  company) and licensed **CC BY 4.0** — the /sources row credits it. The feed
  is a **POST-only, whole-country dump** (`datadump.php`,
  `apikey&countrycode=NOR&fromdate&format=json`); the key (requested at
  info.nobil.no/api, issued Mon/Wed/Fri) goes in `NO_NOBIL_API_KEY` — env
  only, never the repo. Since **Oct 2025 the feed is Norwegian-only**
  (DK/FI/IS dropped), so one key unlocks all of NO.
- **~600 chargers ≥300 kW are live** from the first (partial) pull: 603 kept
  after the coordinate backstop, max 1.0 MW — Circle 123, Evinity 113,
  Uno-X 83, Shell Recharge 59, IONITY 36, Kople 26, … (the full 51 MB dump
  will be higher; the provider validates completeness and falls back to
  date-chunked dumps when a body arrives truncated, and skips a throttled
  window rather than failing the run).
- Records are typed attributes (per-connector type + "400 kW DC" strings,
  decimal commas, occasionally comma-decimals in the longitude) — the mapper
  pairs each connector's type with its power, keeps the strongest DC one per
  station, and drops unusable coordinates. A Norway plausibility box is added
  (issue-019 class), so a corrupt point can't zoom the map to the edge of
  the earth.
- Wired as NO's owner: merge.js ownership + provider registry, a new
  `sync-no` compose service / Helm `sync.countries` entry, the sources page,
  the tagline (15 EU + UK + **Norway** + Türkiye), and `npm test` (the new
  `test/nobil-mapping.test.mjs` pins the mapping without the live key).
- **CPO branding:** logos added for Kople, Uno-X, FastCharge, EMES, Posten
  and Asko; official display names for the rest (Eviny, Stella, Avinor,
  Oslo Kommune, Current — badge where no favicon is published). Existing logos
  already cover Circle K, Shell Recharge, IONITY, Fastned (now a six-country
  CPO), St1, Porsche, Tesla and Mer. **Evinity (113) and Kople (26)** join the
  Top-20 list as two of the largest fast-charging networks in Europe now
  served.

### 🇬🇧 United Kingdom — five sources now feed the map (issues 066–073)
- Issue-066 (IONITY via the Eco-Movement PCPR, one token per operator) is
  detailed below; the follow-ups each added one source, all pulled once a
  day and merged under the same GB ownership:
  - **MFG EV Power** (issue-067) — 127 chargers ≥300 kW, keyless open OCPI.
  - **Fastned UK** (issue-069) — 40 chargers; one CPO with the NL fleet.
  - **Be.EV** (issue-070) — 20 chargers via Fuuse's open-data proxy.
  - **evyve** (issue-071) — 8 chargers via its own PCPR token on the same
    provider as IONITY.
  - **Osprey Charging** (issue-073) — 55 chargers, its own API (HTTP Basic).
  GB total: 338 chargers ≥300 kW; the /sources page lists every source.

### 🇬🇧 United Kingdom — IONITY live via the Eco-Movement PCPR, one token per operator (issue-066)
- New provider `app/providers/gb-eco-movement.js`: the UK's charge point
  register as operated by Eco-Movement (`open-chargepoints.com`, OCPI 2.2),
  bulk-pulled once a day and mapped 1:1 onto the NL feed's shape. The API is
  **token-gated and each token is scoped to one charge-point operator**
  (verified live: the IONITY token serves exactly IONITY's 94 sites), so the
  provider is **multi-token**: `GB_ECO_MOVEMENT_TOKENS` is a JSON list of
  `{label, token}` pairs — add a CPO by adding its token, no code change.
  A single `GB_ECO_MOVEMENT_TOKEN` still works for one fleet. A bad token is
  logged and skipped without failing the others.
- **IONITY is in:** 88 UK sites ≥300 kW (400 kW stations across England) on the
  map, with live availability. Coverage now grows per operator as more
  tokens arrive (Shell Recharge, Fastned, …) or a full-register token is
  obtained.
- Charger ids are fleet-scoped (`gb:eco:ionity:<location id>`) so two
  operators sharing a location id can't overwrite each other; the merge-layer
  `ensureUniqueIds` backstop still covers any other provider.
- Tokens are supplied by the deployment (`.env` / compose / a k8s Secret) and
  never committed (AGENTS.md). Until a token is configured, GB contributes 0
  markers and the other 16 countries run normally.
- The /sources page now shows what the UK row actually is: IONITY's fleet via
  the Eco-Movement register, with a note that the UK grows per CPO token.
- `test/gb-mapping.test.mjs` pins both the OCPI→charger mapping and the
  token-list parsing, so regressions are caught in CI without a live token.

### 🔐 No credentials in the repo — the Austria key moves to the environment
- The repo carried a live `apikey` header value for the Austrian
  ladestellen.at export hard-coded as a fallback in
  `app/providers/at-ladestellen.js`. Per the repo's secrets rule it is now
  read **only** from the `AT_LADESTELLEN_API_KEY` environment variable and
  never from source: the provider resolves it lazily at fetch time and, when
  it's unset, fails cleanly so the merge layer serves the last good AT cache.
- The value is supplied by the deployment, not committed: a git-ignored
  `.env` for local / single-container / compose runs (auto-loaded by the new
  `app/env.js`, which never overrides vars the deployment set), docker-compose
  passing it to the `sync-at` worker, and Helm `sync.env` / `sync.envFrom`
  (backed by a k8s Secret) for the micro-service stack. `.env` is added to
  `.gitignore`.
- A new **secrets** rule in `AGENTS.md` makes this permanent: keys, tokens,
  passwords and similar are never committed — code, docs, examples, env or
  compose/Helm files included — and CI references secrets only via the
  `secrets` context.
- Docs corrected (`README.md`, `API_KEYS.md`, `DATA_SOURCES.md`): AT is no
  longer described as keyless, and the keyless-claims no longer imply a
  credential ships in the repo. The already-published value remains in past
  git history (see the issue note); rotation / history scrubbing is a
  separate, deliberate decision — the practical mitigation is to register
  your own key at `admin.ladestellen.at` and point the env var at it.

### 🐛 One CPO no longer renders another's stations — duplicate charger ids fixed (issue-064)
- The IONITY filter showed two Shell Recharge stations in NL. Root cause: the
  Dutch NDW feed numbers location ids **per operator**, not globally (id 19 is
  IONITY's, Shell's, Ubitricity's and Velian's at once — 1,008 such collisions
  in the raw feed). The map keys its markers by charger id, so a collision made
  one station silently overwrite the other (last-write-wins) — and two IONITY
  stations (Apeldoorn-Zuid, Best) were missing from every view.
- Fixed at the source: the NL charger id is now `nl:ndw:<party_id>:<loc.id>`
  (the OCPI party + location number, unique across the whole feed).
- Added a provider-agnostic backstop (`ensureUniqueIds` in the merge layer,
  both deployment paths): if any provider ever ships colliding ids again, they
  are disambiguated and a warning names the provider — one CPO can never
  render another's stations again. A CI test pins the invariant (unique ids in
  the dataset) and the id scheme.

### 🔧 Country focus survives the kW slider (issue-063)
- With a country selected (badge click), moving the band no longer drops the
  country — it now refines the view **within** it (Germany @ 1 MW shows
  Germany's 1 MW chargers, chip "← Germany · All countries" and list intact)
  instead of falling back to all countries. The same rule CPO focus already
  had (issue-043); only "back", a badge re-click, another country, or a CPO
  box edit ends the country scope. Verified: 1,445 @ 400 kW → **4** @ 1 MW
  (Germany only, was 14 = all countries); full 041–058 regression green.

### 🖼️ Logos added for izivia, nanuq, lother (issue-056)
- Three CPOs fell back to the generic initial badge. Each now has its
  official 32×32 mark, sourced from the company's own site: izivia
  (izivia.com, FR), nanuq (nanuq.tech, DE — the "n" was white in the
  original, so it was recolored dark for the white list), and lother
  (lother.de, DE).

### 🏆 Top 20 now means "largest by EVSE count" (issue-060)
- The "Top 20" block used to be a hand-picked "brand awareness" ordering.
  It is now driven by **Europe's largest fast-charging CPOs by EVSE count
  (≥100 kW)** from the ChargeViz treemap (23 European countries): Tesla,
  EnBW, **Powerdot**, IONITY, BP Pulse, Allego, Electra, Shell Recharge,
  Circle K, TotalEnergies, E.ON, Izivia, Fastned, EWE Go, **Eviny**,
  Atlante, Mer, Plenitude, Lidl, **Iberdrola | bp pulse**, Recharge —
  the 21 of the 22 ranked operators we have data for (only InstaVolt, a
  UK operator, is not in the dataset; Powerdot is keyed `power`, Eviny
  is keyed `bilkraft` — its BNetzA legal name — and "Iberdrola | bp
  pulse" is keyed `charging`, the operator string the PT register uses
  for it, incl. its 1 MW Emaús site — issue-062). The block header now
  reads "Top 20 — largest by EVSE count (≥100 kW)".
- The "powerdot" display name is now capitalised to **"Powerdot"**
  (it appeared lowercase in the CPO list and detail card). The data key
  `power` is unchanged.
- **"Shell" now displays as "Shell Recharge"** (issue-061) — the key
  `shell` is the operator Shell Recharge, so the bare brand name was
  misleading. The separate Finnish "Recharge" CPO is unaffected.

### 🇫🇮 K-Auto is now K-Lataus with a real logo (issue-059)
- The Finnish operator keyed `k` was displayed as "K-Auto" with a blurry
  red-circle favicon. It now shows its charging brand name **K-Lataus**
  and the crisp orange "K" mark from the operator's own `k-auto.fi`
  site (the data key is unchanged; the domain is corrected to
  `k-auto.fi`).

### 🏠 "Back" from a spotlight never strands you in an empty view (issue-058)
- Deselecting every CPO and then tapping one spotlights it; "back" used to
  restore the empty pre-state — a blank map with the list still unchecked
  and no way forward. An empty pre-state now restores to the home view
  (all CPOs on, chargers on the map). Non-empty pre-states still restore
  exactly as before.

### 🎚️ Moving the slider during a CPO focus now actually filters it (issue-057)
- Selecting a CPO with nothing in the selected band used to step the band
  down to its next lower one so the map wouldn't be empty — correct, but
  the fallback then kept following the slider: drag to the scale end (1200
  kW) and a 396 kW CPO was still shown. The fallback is now armed only at
  the band the focus was created at; any other slider position is a strict
  filter, so out-of-band chargers disappear and the map can go empty.
  Moving the slider back re-engages the fallback (one state, one number);
  adding/removing CPOs to a focus doesn't re-arm it.

### 🎯 Clicking a CPO now spotlights that CPO (issue-055)
- Clicking a CPO from the default all-selected state used to **un-check**
  it and show the *other* operators — in NL that read as "I picked IONITY,
  why do I see Shell?" (IONITY was excluded, so the complement showed). A
  single tap on a CPO's row now **spotlights** that CPO — the same path as
  the detail card's "N chargers" stat — so the operator you pointed at is
  the one on the map (chip "← IONITY · all operators"). Back or a second
  tap returns to the pre-tap selection. Tapping one CPO when *none* are
  selected spotlights it too; every other gesture (master boxes, edits while
  a focus is up) keeps its existing behaviour.

### 🏢 VINCharge stations now count under Eliso (issue-054)
- The BNetzA register lists eliso's fleet under several legal entities
  (`eliso GmbH`, `VINCharge 1/2/3 GmbH`, `eliso Voltix`, `eliso public`
  GmbH). The first-word chop split it into two operators — and the
  orphaned "vincharge" one carried a foreign icon (vincharge.in, an
  Indian company, dead link) and the wrong domain. A `vincharge → eliso`
  alias (same mechanism as E.ON/EDRI) merges the 35 VINCharge stations
  into the 21 eliso ones (56 total); the CPO list now has 483 operators,
  every station shows the Eliso branding, and the bad logo file is gone.

### 🎯 The Top 20 view now honors the selected power band (issue-053)
- With all operators selected at the 1 MW band the map shows 14 stations;
  checking **Top 20** then showed **611** — the per-CPO band fallback
  (issue-048) was widening every one of the 20 operators down to its own
  largest band, so 607 chargers *below* 1 MW (bp@600, ionity@600, …)
  appeared. The Top 20 view is a strict band filter across its operators:
  a charger shows only if it is at or above the selected band. The
  fallback is reserved for one/few-CPO focus, where an empty map is the
  problem it solves.

### 🎯 The power slider filters correctly for a selected CPO (issue-052)
- The band fallback from issue-048 only reached the disc stage: the badge
  and cluster stages still filtered with the plain selected band, so a CPO
  with nothing in that band showed an empty map at the badge tier, and a
  multi-CPO focus read different counts depending on the zoom (84 vs 86
  for IONITY + VARO at the 400 kW band). All three stages now use the same
  per-CPO band logic — one selection, one number, no empty map — while the
  all-operators and country views are untouched.

### 🎯 Zooming out no longer drops a CPO focus (issue-049)
- Picking a CPO and then zooming out to the country-badge tier used to
  **silently discard the focus**: the back chip vanished while the CPO list
  still showed the operator selected — a narrowed view with no way back
  (exactly the class of bug issue-045 fixed for every other path). A focus
  now survives zooming out: the badge tier shows the counts of the current
  selection, the chip stays, and "back" flies to the captured overview as
  before.

### 🎚️ The power card tells one story (issues 050, 051)
- **The slider thumb now matches the kW readout in "strongest"** (050).
  The readout and aria said 600 kW while the thumb sat on its old stop —
  one card, two numbers. Entering strongest moves the thumb to the band
  matching the CPO's max kW, so value, thumb, aria and bars all agree;
  the pre-strongest position is restored on every non-slider exit (back
  chip, box/master, search, chained strongest), and leaving it by *moving
  the slider* keeps the user's new position instead of snapping back.
- **The meta count no longer depends on the zoom level** (051). The
  cluster stage (zoom 6) reported only the chargers inside the viewport,
  so the same selection read a different total depending on where the
  user was looking (2403 vs 2926 at the 400 kW band). The headline now
  reports the full filtered total at every zoom — only the little cluster
  *labels* stay viewport-scoped, as they must (their counts cover exactly
  the stations on screen). The 400 kW default band is unchanged: the load
  value "2926 of 10688" is the correct count for that band.

### 🔌 "Top 20" is now a view toggle, and leaving it returns to all CPOs (issue-046)
- The **Top 20 box is unchecked by default** (all 484 CPOs are shown either
  way; a checked box read as a phantom filter). Checking it shows exactly
  the top 20 — with the back chip "← Top 20 · all operators"; **unchecking
  it (or the chip) shows all CPOs again**, no matter what was selected
  before the check. It is a *view* toggle, never a selection edit — the
  old "restore the pre-check snapshot" behaviour is gone, because in the
  common case (uncheck all → check Top 20 → back) that snapshot is the
  empty selection and the map came back blank.
- The fix also covers every way out of the Top 20 view: the back chip,
  unchecking the box, the "All" master, and editing a row down to empty —
  all land on the full list, and a row edited *while* the view is up simply
  reshapes it (e.g. top 20 + one more = "← 21 operators").

### 🔌 The power card's readouts follow the slider out of "strongest" (issue-047)
- Entering "strongest" (e.g. IONITY @ 600 kW) points the power card at the
  strongest's kW; exiting (back chip, box/master, search, chained
  strongest) previously left `#kw-value` and the slider's `aria-valuetext`
  stuck on 600 kW while the map showed the 400 kW band. Every exit path
  now re-syncs the readouts (value, aria, active bars) to the slider's
  actual position — the 400 kW default when the slider was untouched.

### 📉 Focusing a CPO with no charger in the selected band no longer shows an empty map (issue-048)
- 241 of the 484 CPOs have a max power below the default 400 kW band
  (varo 396, kia 396, mick-e 375, kaufland 365, …). Selecting one of them
  — via the list or the detail card — rendered **zero stations** with a
  back chip pointing at the void. A CPO focus now uses a per-operator
  effective band: when the CPO has no charger in the selected band, it is
  shown at the **next smaller band in which it has chargers** (varo at the
  400 kW band → its 300 kW chargers). The fallback is scoped to the CPO
  focus — the all-operators and country views keep the band as a plain
  filter (verified: the home view's count matches the plain-filter count
  exactly) — and the slider/readout are never touched.

### 🧭 Back button is now always present (and correctly labelled) in any narrowed view (issue-045)
- **The rule:** unless ALL operators are shown, the map shows the back button.
  Previously three interactions broke it: unchecking a large block (e.g.
  "Top 20" → 464/484 shown, no way back — issue-042's minority gate),
  "strongest" from a plain selection (1/484 on screen, no chip), and the
  country chip read a raw ISO code ("← DE") instead of the country name.
- **Any non-empty proper subset is now a focus** (chip + list mirror +
  restore snapshot), so unchecking "Top 20" or a single box gives a back
  button ("← 464 operators · all operators") instead of silently leaving you
  in a narrowed view.
- **Country focus is labelled by name** — "← Germany · All countries" (the
  meta line matches); `COUNTRY_NAMES` gains the missing Cyprus entry.
- **"Strongest" always shows the back button**, and it names the place it
  returns *to* — the captured focus when one was taken in (a chained
  "strongest" still points at the first capture), the operator otherwise. A
  new `setChip()` is the single source of truth for the chip; exiting a
  plain-selection strongest flies back to the pre-strongest view and the chip
  re-hides once all operators are shown again.

### 🧭 The "← CPO · all operators" chip is now the way back from "strongest" (issue-044)
- Re-report of the "chip gone after N chargers → strongest" bug: the 0.7.3
  fix (issue-043) restored the chip on *exit*, but **hid it while the
  strongest view was up** — with nothing on screen to prompt an exit, it read
  as a lost button. The chip now **stays visible during the strongest view**
  (labelled with the focused CPO) and **clicking it exits strongest**,
  restoring the CPO focus (selection, list mirror, chip) and flying back to
  the pre-strongest view. Strongest entered without a focus is unchanged.
- The slider-moves-during-focus half of the report was the unfixed 0.7.2
  behavior — that fix (043) is already in this release; both paths now keep /
  restore the chip.

### 🔒 Security, touch & docs sweep (issues 031, 032, 034, 035, 036)
- **Malformed URLs no longer 500** (031): the server now extracts the request
  path safely instead of `new URL(req.url, base)`, which threw on a
  protocol-relative target (`//…`) and surfaced as a 500. Path-form targets
  still serve; everything else is a clean 404, and the traversal guard is
  unchanged.
- **`/api/status` contract test** (032): a zero-dependency `node --test` test
  (`npm test`) pins the subset of fields the front end reads off `/api/status`
  against the live Node shape *and* the documented Go shape, so the two
  deployment shapes can't silently diverge. The Go API's response is now built
  by a pure `buildStatusResponse()` and unit-tested the same way (no Redis
  needed). Both run in a new `test.yml` workflow on PRs.
- **Bigger mobile touch targets** (034/035): in the `≤700px` layout the CPO
  rows are 44px and the name button stretches to fill its row (the detail
  dialog now opens on edge taps, not just the 17px text), the CPO search field
  is 16px/44px (no iOS auto-zoom), and the footer legal links are 13px instead
  of 11px. Desktop is unchanged.
- **"Deployment shapes" docs** (036): the README now has a table spelling out,
  for each of the three shapes (single container, Docker Compose, Helm), who
  serves `/`, who serves `/api/*`, who runs the sync, and the force-refresh
  lever — plus the notes that bite when switching shapes (the two `/api/status`
  shapes, the removed `?refresh=1`, and the security headers set on every
  shape).

### 🗂️ CPO list: selecting CPOs via the list now behaves like the "N chargers" stat (issue-042)
- Selecting CPOs with the checkboxes — instead of giving no way back — now
  creates the same map focus as the detail card's "N chargers" stat:
  uncheck everything except **one** CPO and you get its discs, the fly to its
  footprint, and the shared back chip ("← Tesla · all operators") that
  restores your previous selection. Selecting **several** CPOs focuses the
  group (chip "← N operators · all operators", the normal cluster stage at
  zoom 6 so wide selections stay legible). The back chip restores the state
  from **before** the click that created the focus. (Selecting everything
  but a handful of operators is treated as trimming, not a selection — no
  chip — so a single careless uncheck can't trap you in a "focus".)
- Editing the selection while focused now **composes** it instead of
  discarding it: checking another CPO grows the focus (1→2 flies to the
  union, 2→3 re-mirrors in place), unchecking shrinks it (2→1, 1→0 drops the
  focus), the "Top 20" and "All" masters compose the same way, and back
  still restores the pre-focus state bit-for-bit. (This supersedes
  issue-041's "edits during focus revert the touched box" rule.)
- A slider move while focused drops the focus but keeps your CPO selection.
  Whittling 400+ boxes down one by one does not fly the map on every click
  — it flies only when exactly one CPO is left.

### 🗂️ CPO list: focusing a CPO mirrors the list (issue-041)
- Picking the "N chargers" stat from a CPO's detail card (issue-039's focus)
  now checks **exactly that CPO** in the filter list — everything else and
  both master boxes off — so the list and the map finally agree (previously
  the map showed only the focused CPO while the list still had all 483
  operators checked).
- The pre-focus list state is snapshotted when the focus starts: the back
  chip restores it bit-for-bit. (The original "any edit during focus dismisses
  and reverts the touched box" rule was superseded by issue-042: list edits
  now compose the selection, non-box input drops the focus.) Switching focus
  mid-way keeps the original snapshot. The slider is still never touched by
  focusing.

### 📄 Static pages: /sources.html is scrollable again (issue-040)
- The sources page could not be scrolled at all — everything below the first
  viewport was unreachable. The scrolling override was written as
  `body.sources-page html`, a selector that can never match (`html` is not a
  descendant of `body`), so `html` kept the global `height:100vh;
  overflow:hidden` and clipped the page. `html` is now selected from the
  ancestor (`html:has(body.sources-page)`) and the dead, brace-mismatched
  `.sources` override blocks in `sources.css` are gone. All other static
  pages and the map app are unaffected.


### 🗺️ Map: CPO "isolate" stat now focuses the operator with a back chip (issue-039)
- Clicking the "N chargers in this dataset" stat in a CPO's detail card no
  longer unchecks every other operator — it now **focuses that CPO** on the
  map like a country badge: only its discs, and the shared back chip
  ("← Tesla · all operators") restores the overview. The filter list mirrors
  the focus (issue-041) and the slider is never touched, so "back" is a true
  restore. CPO focus and country focus are mutually exclusive; any filter or
  slider interaction —
  or "strongest" mode — ends the focus cleanly. The old `isolateCpo` (filter
  mutation + slider reset) is deleted.
- Along the way a latent engine bug was fixed: the fly-destination zoom
  (`destZoom`) was never reset after an animation, which pinned the zoom
  ladder to the destination and made "zoom out drops the focus"
  unreachable — and killed a wide CPO's focus instantly (its natural fit
  sits below the discs floor). The destination is now flight-scoped, and
  wide CPOs clamp to the discs floor exactly like country focus.


### 🗺️ Map: country badges show the flag, not the ISO code (issue-038)
- The zoom ≤5 stage's country bubbles now lead with the **emoji flag** (🇩🇪
  1.4k) instead of the ISO code — recognized in a fraction of a second, with
  the count unchanged. The flag is plain text rendered by the OS emoji font:
  no image, no webfont, no network request, no CSP impact. Badges carry
  `title="Germany (1445 stations)"` for hover/screen readers. Malformed codes
  (anything that isn't two A–Z letters) fall back to the code text, so the
  `??` placeholder can never break a badge. The mockup round caught an off-by-
  one in the regional-indicator math (it rendered Finland as 🇪🇭) — the
  shipped formula is verified for all 14 dataset countries.

### 🔒 Security hardening: headers + strict CSP (issues-028/029/030)
- **`?refresh=1` removed from the public API** — any visitor could trigger a
  full re-fetch of all 16 upstream registers on demand (DoS / upstream-abuse
  vector). Syncs are now purely tier-driven; forcing a full sync means
  restarting the container.
- **Security headers on every response** in all three deployment shapes
  (node server, nginx edge, Go API): strict Content-Security-Policy
  (no inline script/style; only 'self' + the Leaflet CDN + OSM tiles),
  `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`.
  HSTS left to the TLS-terminating edge. The referrer policy is
  `strict-origin-when-cross-origin`, not `no-referrer` — OSM tiles need a
  Referer to attribute traffic to the site (no-referrer made our tile
  pulls anonymous and got them blocked); the browser default sends
  origin-only cross-origin, which is exactly what OSM needs.
- Making the CSP real required moving all six inline `<script>` blocks into
  external files, deleting the server-side version injection (raw string
  concatenation — also the S3 fix) and its dead `GIT_HASH`/duplicate-import
  cruft, replacing the two inline `onerror` logo fallbacks with one
  delegated `error` listener. /sources scroll hack is now plain CSS.
- **CPO letter badges: per-operator hue, restored without touching the CSP
  (issue-037).** The hue that used to live in inline `style="background:hsl(…)"`
  (which the CSP blocks) is now quantized in JS to one of **36 × 10°
  buckets** (`hb-0`…`hb-35`) applied as a class — static CSS carries the
  colour, no inline styles, CSP unchanged. 10° steps are imperceptible on
  a 26 px disc, so the v0.7.2 look is back: muted dark hue per operator,
  white bold letter — on map discs, 404 fallbacks, the filter list, popups
  and the operator detail card. Operators with a logo keep white discs.
- Verified: zero CSP violations and zero page errors on all five pages
  (iPhone 13 / Pixel 5 / desktop); map, filters, /sources table and both
  logo-404 fallbacks still work under the CSP.

### 🖼️ CPO icons & websites for 16 operators, DE/CH batch (issue-026)
- **Eliso** (DE): **eliso.io** + icon. **Stark** (DE): now **Stark Energy** @
  **stark-energy.de** + icon. **Eviny** (DE, key `bilkraft` — the old name): icon
  added (stored as `logos/bilkraft.png`). **Autostrom** (DE): domain corrected
  from the dead `autostrom.de` to **autostrom.plus** (what all 138 stations are
  named after) + icon. **AVIA** (CH/DE/FR): now **AVIA Charge** @ **aviavolt.ch**
  (the group's avia.com is the wrong link) + icon.
- Checked, no change: **Ampeco** — 0 stations in all feeds, not a CPO in the
  data. **K** (FI) — the AFIR register names 27 S-Group store sites (K-Citymarket
  etc.) simply "K"; the key/display/logo are left as-is.

### 🖼️ CPO icons & websites for 11 operators (FI/PL/LT/GR) (issue-026)
- **KSS** (FI) is now **KSS Energia** — the previous domain `kss.fi` is a
different company; corrected to **kssenergia.fi** and given the orange KSS icon.
- **Faast** (FI, 16 stations): display fixed from "FaaSt" to **Faast** (the
  site's own spelling), domain **faast.fi**, icon added.
- **Įkrautas** (LT): **ikrautas.lt** + icon. The research entry had been
  keyed on the raw feed string ("įkrautas,") which never matched — moved to
  the real data key.
- **Ekoen** (PL): **ekoen.pl** + icon. **Electrip** (PL+GR): **electripglobal.com**
  + icon. **Eleport** (PL+LT): icon rasterised from the site's SVG favicon.
- **Arinea** (PL): **arinea.pl** + icon. **Budimex** (PL): now **Budimex Mobility**
  @ **budimexmobility.pl** (the plain budimex.pl domain is the construction group)
  + icon. **Hazel** (PL): **hazel-ev.com** + icon. **Nexet** (PL): **nexet.pl** +
  icon (SVG rasterised, padded square). **Duda-Cars** (PL): **duda-cars.pl**; keeps
  the letter badge (its "DC"-star favicon is available but unused, on request).

### 🧹 CPO filter: fragment names now show the real brand (issue-025)
- A handful of low-count CPO keys rendered a chopped first word — a
  preposition/title/adjective/initial ("Van", "Hohe", "Graf", "Team", "Gebr.",
  "B.", "HS-C.") — instead of a company. Their display names are now corrected
  (Van Mossel, Hohe Mark, Graf Hardenberg, team energie, Gebr. Conrad, B.
  Widmann, HS-C. Hempelmann). `auto` (three different dealers) and `f.`/`a.`
  (brand not in the data) were left alone. The first-word CPO normaliser itself
  was assessed and **left as-is** — it's the dedup that keeps one company in one
  row, and the key is internal.

### 🇱🇹 The LT CPO “In” is really In Balance grid — fixed + logo (issue-024)
- Lithuania's stations list the operator as “In Balance grid, UAB”, but the
  first-word CPO normaliser chopped it to **"In"** — the filter showed a CPO
  named "In" with a letter badge. The display name is now corrected to
  **In Balance grid** and it ships the orange brand icon from
  inbalancegrid.com's favicon. (Key stays `in` — the data is untouched.)

### 🔵 EDP (Portugal) gets its logo (issue-023)
- EDP — the largest CPO in the PT source (26 high-power stations) — had no
  icon and fell back to a letter badge. The manifest now ships the official
  edp.pt favicon (the green/blue EDP spiral, 32×32 PNG with real alpha,
  decoded from the multi-size `.ico` the site serves).

### 🏷️ CPOs "e.on" and "edri" merged into one: **E.ON Drive** (issue-021)
- EDRI is E.ON's EV-charging brand (edri.com); the Polish register's
  "EDRI Poland Sp. z o. o." had split off as a second CPO row next to E.ON.
  The merge layer now aliases `edri → e.on`, so the CPO filter shows a single
  **E.ON Drive** entry (109 stations) instead of two. The CPO gets the red
  E.ON Drive logo (official mark from edri.com) and links to edri.com. The
  generator that builds the CPO manifest was also fixed to emit the manifest
  keyed by the raw data key — brand first-words with a dot (E.ON, E.Leclerc)
  silently showed a letter badge instead of their logo before.

### 🗺️ Map no longer zooms the whole world out (issue-019)
- The initial `fitBounds` was dragged by a single corrupt coordinate in the
  Austrian register — "Parkplatz Kapserkreisel" at 12.4°N 47.4°E
  (Saudi Arabia) — the southernmost *and* easternmost point in the dataset,
  so the view stretched to East Africa and all chargers squashed into a
  corner. A per-country plausibility box in the merge layer now drops
  coordinates that can't belong to their country (generous enough for the
  Azores, Madeira, Greek islands and Istanbul); it removes exactly the one
  bad point (10,670 → 10,669) and the map settles at zoom 4 again. Applies to
  both deployment modes (merge layer + per-country worker). The map code was
  never the bug — it just faithfully fit the garbage.

### 🗂️ Sources table: Data Type column no longer says “REST” (issue-018)
- The “Data Type” column is fed by each source’s `format`, but two rows said
  **REST** — a transport/architecture style, not a data type. Fixed to name
  what the provider actually parses: **PL → HTML** (the register page with an
  embedded JSON array) and **TR → JSON** (the EPDK gateway document). The whole
  column is now one kind of thing: CSV, DATEX II, GeoJSON, HTML, JSON, KML, OCPI,
  XLSX. Verified in the rendered table and in `/api/status`.

### 🔗 Sources table: every link points at the data, not a portal home (issue-017)
- The Link column was inconsistent — some rows went to the dataset itself, a
  few to a generic portal/catalog home page (BE, IE, FR, SE, PT). All five now
  link to the specific page where the data is published (the dataset detail
  page or the register), and all 16 links were re-verified to resolve. The
  label still shows the recognisable hostname; the destination is now uniform.

### 🇫🇷 France's live status now refreshes every 6 h without re-pulling the 131 MB register (issue-016)
- `fr-irve` was on the daily tier, but its `load()` bundles the small live
  status feed (turns over many times a day) with the ~131 MB static register
  under one 24 h cadence — so French availability sat up to a day stale. The
  provider now decouples the two: every 6 h it re-pulls only the small status
  feed and re-joins it onto the last register structure; the big register is
  re-streamed only when it is >24 h old. FR moves `daily → live` (the tier
  window now triggers the cheap path).
- Wiring: `merge.js` passes the previous charger list to providers; the
  per-country worker (`sync-country.js`, used by Helm/compose) now carries the
  providers' previous state and `retained` via Redis — which also fixes CH's
  accumulating status map and PL's retained details being rebuilt from scratch
  on every worker run.
- Fixed a drift while wiring it: the Helm `liveCountries` list never had GR
  (added with FR), so the "GR → live" tier from the Greece fix only applied in
  single-container mode before.

### 📊 Data-source cadence audit (issue-015 investigation)
- `docs/data-source-cadence.md`: what each of the 16 sources actually
  publishes (continuous / daily / monthly / unstamped) and what we consume.
- The sources-table "Cadence" column and `/api/status` tiers now match that
  reality (GR is a live-tier source with a 10-minute status overlay).

### 📱 Static-page header: no more pill/title overlap below ~1136px
- On impressum/datenschutz/disclaimer/sources the back pill (absolute, left
  page edge) and the title (absolute at the content column's left edge) shared
  the same 48px row. The title's column-left position reaches the pill's right
  edge at ~1136px, and the old ≤940px fallback pinned it to the page's left
  edge — directly under the pill, so the title text rendered through the pill.
  At ≤1136px the header now switches to a stacked flex column: pill on row 1,
  title on row 2, both left-aligned to the body column (72px header, same as
  the map header's mobile height). Wide viewports (>1136px) keep the original
  single-row layout, unchanged.

### 🧮 Map footer: version line back to one line
- Fixed a regression from the 0.7.2 CSS cleanup: `body .version-line {
  display: block !important }` (added to stack the version line on static
  pages) also matched the **map-panel** footer, stacking `© 2026 | 0.6.1
  (hash)` into three lines there. Dropped the `display` override (kept the
  width constraint) so the existing `.version-line { display: flex }` wins.
  Both footers now render the version line on one line, as in 0.6.1.

### ♿ Accessibility (ARIA)
- The power slider (`#kw-slider`) now has an `aria-label` and a live
  `aria-valuetext` reading the real power (`400 kW` … `1.2 MW`) — its raw
  value is a 0–9 index, which was meaningless to screen readers.
- The CPO detail dialog (`role=dialog aria-modal`) now moves focus into the
  dialog on open and returns it to the trigger on close (the `aria-modal`
  focus-management contract). No visual change.

### 🧹 CSS: removed dead / malformed rules
- Dropped the unused `.sources-content` rules and two dangling `}` closers
  (the file previously had one more `}` than `{` — a real parse bug). CSS
  is now brace-balanced; `!important` count 135 → 133.
- Note: a full consolidation of the footer `!important` rules is **not** done
  here — each override is load-bearing (suppresses an earlier conflicting
  rule) and a clean rewrite changes rendering; that is tracked as a separate,
  explicitly-approved footer redesign task.

### 📱 Mobile testing documented
- Added `docs/mobile-test-report.md`: viewport sweep (320/375/414/480 px)
  confirms no horizontal scroll and a one-line footer at every width, plus an
  honest list of what headless-Chromium emulation cannot confirm (WebKit,
  touch drag, pinch-zoom, on-device performance) and the still-open
  real-device matrix.

## [0.7.2] - 2026-12-18

### 🎚️ Power slider fixed for Chromium (Chrome/Edge)
- Added `-webkit-appearance: none` to the range input itself (the thumb-only
  reset was not enough) — Chromium was keeping its default track: a grey groove
  with an accent-coloured progress fill that doubled up over our custom bar
  segments, plus a stock accent thumb instead of ours.
- Explicit `::-webkit-slider-runnable-track` (transparent, full height) so only
  the bar layer underneath shows; thumb re-centred with `margin-top: 1px`
  ((24px track − 22px thumb)/2) instead of the old `−11px` offset.
- Firefox path unchanged (`::-moz-range-thumb` only). Verified in Chromium:
  click-to-set, drag, and arrow keys all work; custom segments + white
  accent-ringed thumb render as designed.

### 📄 Static page header (back pill left, title aligned to content, no icon)
- Rebuilt the header on all four static pages (data sources, impressum,
  datenschutz, disclaimer): the **"Back to map" pill sits at the left page edge**,
  the **page title is left-aligned to the content column's left edge** (so it lines
  up with the first word of the body text), and the **hex icon was removed**.
- The header bar stays full-width (background + baseline span the page); only the
  inner content is anchored to the 900px content column.
- Back pill: solid `#1f2833` background, 1px border, 6px radius, 12px label with
  an inline SVG arrow (`aria-hidden`). `:hover` brightens text + border;
  `:focus-visible` shows a 2px accent outline for keyboard users.
- Title is 16px/700; positioned with `calc((100% - 900px)/2 + 20px)` so it tracks
  the content column at every viewport (falls back to `left: 20px` ≤ 940px).
- Removed ~110 lines of dead CSS referencing non-existent `main.impressum` /
  `main.datenschutz` / `main.disclaimer` selectors (the real class is
  `main.static-page`); footer link rules scoped to `footer` only.
- QA: 44/44 static checks + title aligns with body text at 1440/1200/900/800/700px
  on all four pages; map app header unaffected.

### 📏 CPO operator names enlarged (Option B + hairline)
- Operator names 11px → **13px** (weight 500), the readability floor for body text;
  logos and checkboxes 12px → 14px, "top" badge 7px → 8px.
- Rows now carry a **1px `#dee2e6` hairline divider** (gap removed) for table-like
  scannability across 473 entries; the All/Top-20 master row stays out of the
  hairline rhythm.
- Focus ring uses `outline-offset: -2px` so it stays inside the square (unrounded)
  rows. Popups (44px logo) and map markers unaffected.

### 🗂️ Compact CPO filter card (V4)
- Rebuilt the CPO filter list: 12px logos (was 20px), 11px row type (was 14px),
  2px row gaps (was 6px), compact 8px/10px card padding — roughly 50% more rows
  visible per viewport without scrolling.
- Header now reads “Charge Point Operator (CPO)” at 11px uppercase.
- “top” badge tightened (7px, 4px radius); section heads 9px uppercase.
- Search input gained `min-width: 0` + `box-sizing` guards so it can never push
  the card past the 300px panel edge.
- Added hover states and 2px focus rings on rows and the All/Top-20 master
  checkboxes (keyboard users now have a visible focus target).
- All rules scoped under `#panel .cpo-card` — the 44px detail-popup logo and
  26px map-marker logos are untouched. Added a `--hover` design token.

### 🎨 Map app header redesign (Option i1)
- Rebuilt the map app header: brand lock-up (hex logo + wordmark) on the left,
  a hairline-set tagline ("15 EU countries + Türkiye"), and a right-aligned live
  pill showing the ev-station icon + visible/total station count.
- The `mdi-ev-station` icon is decorative (`aria-hidden`); data freshness is shown
  elsewhere on the page, so the header carries no health-signal semantics.
- Count uses tabular numerals; the pill sits on a solid `--panel` background with a
  1px baseline separating chrome from map.
- Responsive: tagline hides ≤ 700px; the hex logo drops ≤ 400px so the wordmark
  keeps its space (verified down to 320px with no clipping).
- All changes scoped to `#app header` — static page headers are untouched.

## [0.6.1] - 2026-12-17

### 🎨 Quality & Security Improvements
- **Core Web Vitals**: Optimized LCP, CLS, and INP with fetchpriority hints
- **Security Headers**: Added 7 security headers (CSP, HSTS, X-Frame-Options, etc.)
- **WCAG 2.2 AA/AAA**: Achieved compliance with skip links, focus states, contrast
- **SEO**: Added Open Graph tags, Twitter Cards, enhanced meta descriptions
- **Anti-AI Slop**: Verified clean design with no gradients, shadows, or AI patterns
- **Brand Guidelines**: Consistent colors, typography, and logo usage
- **Best Practices**: HTML5, ES6+, semantic structure, error boundaries

### 🔒 Security
- Content-Security-Policy configured
- Strict-Transport-Security (HSTS) enabled
- X-Content-Type-Options: nosniff
- X-Frame-Options: DENY
- X-XSS-Protection enabled
- Referrer-Policy configured
- Permissions-Policy limited
- No hardcoded API keys
- Input sanitization verified

### ♿ Accessibility
- Skip-to-content link added
- Enhanced focus indicators (2px solid)
- High contrast focus for footer links
- WCAG 2.2 AA/AAA compliant
- Keyboard navigation fully accessible
- Semantic HTML structure
- ARIA labels on interactive elements

### 🚀 Performance
- fetchpriority=high on critical resources
- Preconnect to third-party origins
- DNS prefetch for tile servers
- Performance monitoring active
- LCP < 2.5s target
- CLS < 0.1 target
- INP < 200ms target

### 🎯 Design Quality
- No gradient abuse
- Minimal shadows
- Consistent 4px radius
- 4px grid spacing
- System font stack
- High contrast (AAA)
- Purposeful whitespace


## [0.6.0] - 2026-12-17

### 🎨 UI/UX Improvements
- **Unified Footer**: All static pages now share identical footer structure with mode badge, legal links, and copyright
- **Header Standard Pattern**: Implemented ergonomic header layout (Back link → Icon → Title) following F-pattern reading flow
- **EV Station Icon**: Added green MDI ev-station icon to meta display (`2,897 of 10,595 🔌`)
- **Hexagon Branding**: Added 28px hexagon icon to all page headers for consistent brand identity
- **Minimal Design**: Removed all box backgrounds from badges, src-links, and mode badge (text-only appearance)

### 🐛 Bug Fixes
- Fixed footer font sizes (unified to 11px across all pages)
- Fixed footer text colors (unified to #8a97a5 gray)
- Removed redundant navigation section from disclaimer page
- Fixed disclaimer page language (English instead of German)
- Fixed back link placement (now on left side for better ergonomics)
- Fixed mode badge rendering (removed background box, text-only with border)
- Fixed header alignment issues on static pages

### 🔧 Technical Changes
- Changed `textContent` to `innerHTML` for proper icon rendering in meta
- Added MDI font CDN (v7.4.47) for icon library
- Updated CSS hashes on all pages for cache invalidation
- Improved flexbox layout with proper order properties
- Standardized gap spacing (12px) across headers

### 📱 Accessibility
- Improved ergonomic flow (back link first, F-pattern)
- Better visual hierarchy in headers
- Consistent footer structure improves predictability
- Icon + text combination for better comprehension

### 🎯 Design Decisions
- **Solution 1** header pattern: Industry standard (GitHub, GitLab)
- **Option 1** icon placement: After numbers for clean look
- Minimal footer: No backgrounds, borders, or visual clutter
- Unified color palette: #8a97a5 for all secondary text

## [0.5.0] — 2026-12-17
### Added
- **Provider backoff system** — When a provider fails persistently (rate-limit 429, 404, 5xx, timeout), the system enters a backoff period instead of retrying on every sync:
  - RATE_LIMIT (429): 5 hours
  - Server error (5xx): 2 hours
  - Not found (404): 24 hours (backend may be gone)
  - Other errors: 2 hours
  - During backoff: cached data is served, error shown in Data Freshness table with time remaining
- **Provider timeout (90s)** — Each provider fetch is wrapped with a 90-second timeout to prevent slow/hanging providers from blocking others in single-container mode
- **Strongest charger UX** — Improved "strongest" stat behavior:
  - Multiple strongest chargers: show ALL with gold rings, no auto-popup
  - Single strongest charger: show gold ring AND auto-open popup
  - Added "Clear" button next to Top 20 filter to clear strongest focus
  - Power slider resets to match max power value
- **Greek CPO corrections**:
  - ZAP → "ZAP Taxi Charge" (zaptaxiclub.gr)
  - Protergia → "Protergia Charge" (protergiacharge.gr)
  - Fortisis: domain fortisis.eu, logo added
  - ΔΕΗ → "DEI Blue" (deiblue.com), logo added
- **Turkish Unicode normalization** — Turkish dotted İ (U+0130) and other accented characters are now properly normalized (NFD decomposition + combining mark removal):
  - Gi̇oev → gioev
  - Doğuş → dogus
  - Eşarj → esarj
  - SÜC → suc
  - Präg → prag
  - Ensures CPO keys match the logo manifest

### Fixed
- **Doğuş logo** — Updated from powersarj.com (32x32 PNG)

### Technical
- Unicode normalization in `normalizeCPO()` handles Turkish and other European characters
- Backoff logic in `merge.js` checks error type and applies appropriate delay
- TR-EPDK provider throws `RATE_LIMIT` errors on persistent 429


## [0.4.1] — 2026-12-17

### Added
- **Türkiye (TR)** — the EPDK national charging-station register is wired in
  as `app/providers/tr-epdk.js`: one keyless API call returns all 17,000+ registered
  stations with per-socket power and connector type. 495 DC ≥300 kW chargers
  (300–720 kW) join the map, across 31 CPOs (ZES, Astor, Doğuş, Trugo, Eşarj,
  BoreNco, OTOJET, Shell & Turcas, AKSA, WAT, …). Logos added for 7 of them
  (the rest get the letter badge). The map now covers **15 EU countries +
  Türkiye** (outside the EU, tracked separately).
  - Gateway quirk: `GET /sarjIstasyonlari/` returns 400 without a JSON body;
    the provider sends `Content-Type: application/json` + `{}` (via raw
    `node:https`, since `fetch` rejects a GET body) and retries 429/5xx with
    10 s/20 s backoff. Daily cadence is plenty — the register updates slowly.

### Fixed
- **CPO search input duplicated on background refresh** — `buildCpoFilter()`
  re-runs when a background sync lands fresh data and was appending a second,
  hidden search input; the slot is now cleared first, so the field is always
  a single, working input.
- **UI test made data-driven** — the banded-slider counts and the
  search-field placement assertions no longer hard-code charger totals or the
  pre-v0.4.0 field position, so the harness (45/45) survives dataset growth.

### Docs
- `sources.html` gains the Türkiye row (live table + flag-name map) and the
  README's live-country count moves 15 → 16.
- `tools/research/future-sources.md` notes that TR has graduated off the
  "future" list, with the gateway quirks for provenance.

## [0.4.0] — 2026-12-16

### Added (UI)
- **"Show only this CPO" from the detail card** — the "N chargers in this
dataset" stat is now a real action: clicking it isolates the operator (all
other CPOs off, filter list and master boxes synced) and zooms the map to
that operator's chargers. Ticking "All" restores the full map.
- **ESB and Applegreen (Ireland) logos** — the operators' official marks,
sourced via the Google favicon service.

### Changed (UI)
- **CPO search field moved out of the list** — it now sits in its own slot
below the scrollable CPO list, so it is visible and usable at any time
instead of scrolling away with the rows.
- **IBERDROLA | BP PULSE (PT)** — the 48 Portuguese "Charging Together"
chargers (Iberdrola's bp pulse, verified via chargingtogether.pt →
iberdrola-bppulse.pt) keep their own row — distinct from "BP Pulse"
(DE/FR) — but now display the official Iberia brand name and the real
Iberdrola bolt icon (replacing a corner-cropped one).

## [0.3.2] — 2026-12-16

### Added (UI)
- **Operator detail view** — clicking a CPO name (in the filter list or in a
  map popup) opens an in-app detail panel: the operator's logo and official
  name, its website, and its footprint in the dataset (charger count, the
  countries it serves, its strongest charger, and whether it's a top-20 brand).
  Closes via the backdrop, the × button, or Escape.
- **Clickable CPO names** — the operator name in the filter list and popups is
  now an affordance (accent colour + pointer) that opens that detail view.
- **Banded power slider** — the minimum-power slider now steps through the real
  product thresholds that exist in the data (300/350/400/450/500/600/700/800/
  1000/1200 kW) instead of a uniform 50 kW step that left ~95% of the track
  above 450 kW empty; one tick per band.
- **CPO search field** — a search box below the “Top 20” block filters the
  operator list by name (data key or official display name) in both sections;
  section headers hide when all of their rows are hidden. Purely visual — it
  never touches the filter state.
- **More official favicons** — **E.ON** (official eon.com mark; the site is
  bot-walled, so it was served via the Google favicon service), **CityWatt**
  (favicon-32 from citywatt.de) and **GP JOULE** (favicon-32 from gp-joule.com)
  now carry their operators' own logos.

### Changed (UI)
- **Top-20 group checkbox** — alongside the “All” box, a “Top 20” box toggles
  the whole brand-awareness set in one click; both master boxes stay in sync
  with the individual rows.
- **Top 20 as a distinct block** — the CPO filter reads as two sections:
  “Top 20 — brand awareness” (each row carries a small “top” chip) above the
  alphabetical “Other operators” list.
- **Top-20 roster** — **Pfalzwerke** (386 stations, DE/AT) replaces **Lidl**
  (24) as the 20th entry.
- **Correct official favicons** — Atlante (black logo from atlante.energy),
  Milence, Zunder, Pevna, MER, **InCharge** (GR) and **Plénitude** now use their operators' own favicon URLs; **Greenway** points at greenwaynetwork.com.
- **Operator names/links** — EWE's e-mobility brand shows as **EWE Go**, the
  data key **GP** shows as **GP JOULE** (gp-joule.com), and **Vincharge** links
  to vincharge.in (the .de domain no longer resolves).
- **Logo hygiene** — every logo in the repo is a true **32×32 PNG** (uniform
  standard, ~0.6–3 KB). Files that were actually ICO bytes / a JPEG / an SVG /
  empty behind a `.png` name — invisible to browsers — are gone; the generator's
  validation rejects any non-PNG reference and a new orphan-prune removes any
  logo no longer mapped, so this can't silently regress.
- **Date badge** — the freshness badge and the data-sources timestamps always
  show the year and are rendered in UTC ("16 Dec 2026", not "16/12"), so the
  display is identical and unambiguous for every viewer regardless of locale.
- Logo count is now **99** of 438 CPOs (the rest keep the letter badge).
- **Detail-view fixes** — the operator's countries are now shown as flag emoji
  and appear exactly once (the redundant bottom row is gone), and the “top-20
  brand” stat is only shown for top-20 operators instead of displaying “no”.
- **Data-sources page** — the “Data status & freshness” table moved below the
  “Live countries” table (above “Not live yet”) and dropped its Publisher/Link
  columns, which duplicated the country table; its legend now sits below the
  table. “Not live yet” now lists all remaining EU countries (DK, SI, SK, ES,
  IT, HR, RO, BG, CZ, LU, EE, LV, HU) with the reason each is on hold. The
  “Data sources” link moved from the header to the panel footer, above the
  freshness badge.

### Fixed
- **CPO de-duplication** — the normaliser now strips trailing commas/semicolons
  from an operator token and re-joins hyphen-split continuations ("mercedes-"
  + "benz" → "mercedes-benz"), so the same operator from different feeds merges
  into one; a guard also keeps an operator named after a country (e.g. "AT").
- **Failed-source recovery** — a provider whose fetch aborts (e.g. the 54k-row
  FR national base losing the bandwidth race when all sources pull at once) is
  retried once in-pass before falling back to its last good copy, so a country
  is no longer dropped from the map until the next scheduled run.
- **Stale-cache detection** — a source that failed (no timestamp) now keeps the
  cache stale so the next request retries it; a transient failure no longer hides
  a country for a full TTL.
- **Detail-view logo** — re-uses the shared logo/badge renderer, which removes
  a broken inline `onerror` attribute that leaked a stray ` />` into the panel.
- **EWE logo survives the rename** — the EWE Go display rename would have
  orphaned the auto-named favicon (the orphan-prune then removed it); the file
  is pinned under the research data so display-name changes never drop a logo.

## [0.3.1] — 2026-12-16

### Changed (UI)
- **CPO branding** — the CPO filter, popups and marker titles now show the
  operator's official brand name (`EnBW`, `IONITY`, `E.ON`, `BP Pulse`,
  `Circle K`, …) instead of the lowercased data key; every one of the 440 CPOs
  has a correct display name.
- **CPO logos** — each CPO in the filter list (and in popups) carries its
  favicon; 95 CPOs have a logo, the rest fall back to a coloured
  initial-letter badge.
- **Operator icon on the map** — each marker now renders the CPO's favicon on
  a small disc (letter badge when no logo), so the operator is recognisable at
  a glance; a broken image swaps to the badge automatically.
- **CPO list ordering** — the 20 most recognised CPOs in the EV-driver
  community (IONITY, Tesla, Fastned, EnBW, Shell, BP, …) are listed first, the
  remainder alphabetically.
- **Deselect-all** — a master “All” checkbox at the top of the CPO list
  toggles every CPO at once.
- **Slider ticks** — the power slider still shows only its min/max labels (300
  / 1200) but now carries value-less ticks, one per 50 kW step, so the
  granularity is visible.
- **Data-sources page consistency** — the “Data status & freshness” table now
  identifies each row by **flag + country name** (same convention as the
  “Live countries” table) and keeps the source name in its own column.
- A reproducible `tools/gen-cpo-manifest.mjs` build regenerates the CPO logo
  manifest + top-20 list from the merged dataset (idempotent; favicons are
  fetched once and committed, so no runtime network calls).

## [0.3.0] — 2026-12-16

### Added
- **Austria (AT) live — unblocked** — the E-Control Ladesäulenregister via the
  ladestellen.at “Export der Ladepunktdaten” (`/api/point-data-export/xlsx`).
  The ~4 MB XLSX holds the full national register (42,459 EVSEs: station,
  operator, capacity kW, connector list, coordinates, city, live status) and
  is parsed by a minimal built-in ZIP reader (zero new npm dependencies).
  The API is origin-gated and is called with the public web-app key that
  ladestellen.at ships in its own JS bundle (same class as SE's public
  resource token — no account needed; a self-registered key can replace it
  via `AT_LADESTELLEN_API_KEY`). 12,513 DC EVSEs → **3,677 DC ≥300 kW**
  (799 after the coordinate backstop), max 1.2 MW, live availability.
- **Portugal (PT) live** — Mobi.e MOBI.Data / national access point
  (`data.mobie.pt/data/stations.json`, one ~3.8 MB JSON, daily): 9,019
  stations / 20,039 sockets with per-socket kW, connector and status;
  nationwide incl. Azores & Madeira. 3,910 DC sites → **379 DC ≥300 kW**
  (174 after the backstop), max 1.0 MW, live status.
- **Greece (GR) live** — the Μ.Υ.Φ.Α.Η. national e-mobility register on
  data.gov.gr (CKAN `dimosios-prosvasima-simeia-fortisis`, ~29 MB
  OCPI-style JSON; the time-signed blob URL is re-resolved each refresh).
  3,744 locations / 9,140 connectors → **36 DC ≥300 kW** (max 480 kW), live status.
- **Malta (MT) live (0 markers for now)** — the REWS “Charge My Ride” national
  pillar register (Google My Maps KML, 243 pillars). Wired and verified, but
  the network's strongest DC pillar is 60 kW, so nothing reaches the 300 kW
  dataset threshold yet. MT counts as a verified-live country (freshness and
  counts show in `/api/status`) and starts contributing automatically the day
  a 300 kW+ pillar is added. A contradictory “250 kW DC over Type 2 plugs”
  register row is dropped.
- Per-country sync workers for the new countries in the compose + Helm
  configurations (`sync-pt`, `sync-gr`, `sync-mt`, `sync-at` / cron jobs).
- Map total is now **10,058 chargers across 15 countries**.
- **Source status & freshness on the data-sources page** — `/sources.html` now
  has a live “Data status & freshness” table (from `/api/status`) showing,
  per source: who publishes it, the link, **when we last fetched it**
  (absolute + relative), **when the publisher last published** the data
  (where the feed carries a stamp — FI, DE, PT, GR, AT), the refresh cadence,
  and **any fetch error** (shown in red, with the last-good data still served).
  Both backends feed it: the single-container Node server returns
  `sources` + `tiers`; the Go micro-service API reads the `metadata:sources:*`
  Redis hashes written by the per-country workers (including on failure).
- **Two-tier refresh cadence** — sources are classified in `app/source-meta.js`
  as `live` (availability feeds: CH, FI, BE, IE, PT — **every 6 h**) or `daily`
  (large static registers: DE, FR, NL, AT, … — **once a day**). `mergeAll` now
  re-fetches only the sources whose tier window has elapsed and **reuses the
  cached data for the rest**, so the heavy daily feeds are not re-pulled just
  because a live feed is fresh (a scheduled sync over a just-refreshed cache
  reuses all sources with zero network; a forced `?refresh=1` still pulls
  everything). `isFresh()` triggers a refresh when any source is past its own
  tier window. The per-source `publishedAt` stamp is extracted in the provider
  where the feed carries one (AFIR `modifiedAt`, the BNetzA file's date,
  MOBI.Data `generatedAt`, the CKAN `metadata_modified`, the XLSX `dcterms:created`).

### Changed
- `API_KEYS.md` reworked: only **DK** remains blocked behind real auth; AT
  moved to “optional key (already live without one)” — the shipped key is the
  site's own public web-app key, and the app degrades to its normal
  stale-cache fallback if it is ever revoked.
- Docs (README, DATA_SOURCES.md, in-app sources page) updated for the 15 live
  countries; the research record for the still-missing countries (ES, CZ, HR,
  RO, BG, SK, SI) is now in DATA_SOURCES.md: none has a keyless national
  register today — only OSM-based data, which is deliberately deferred.

### Fixed
- `dcOnly` stats computed from the final merged sets (the per-source
  accumulator undercounted once refreshes became selective).
- `/api/status` values escaped before `innerHTML` in the sources page
  (provider errors can carry fragments of upstream responses); `target="blank"`
  → `target="_blank"`.
- AT: XML entities (`&amp;`, …) decoded in operator/station names.
- PT: “Industrial” sockets (CEE 3-phase AC) no longer mapped to CCS2.
- MT: per-plug power/connector pairing instead of pillar-wide max power.

### Notes
- ES (Spain) has a keyless and complete register (RIPREE), but its bulk
  export lacks power/connector data and the detail endpoint needs ~9,800
  calls per refresh — left unwired to keep the once-a-day sync light.

## [0.2.6] — 2026-12-16

### Added
- **Germany (DE) live** — Bundesnetzagentur Ladesäulenregister: a public ~56 MB
  semicolon CSV. The current versioned download link is scraped from the
  BNetzA download page each run; the parser handles the preamble before the
  header, German decimal commas, and up to six connector slots per facility
  with per-connector kW and EVSE ids. 11,170 DC ≥300 kW sites.
- **Sweden (SE) live** — TrafficData.SE (Eco-Movement DATEX II). The resource
  URL's token rotates, so it is re-resolved via the TrafficData.SE CKAN
  `package_show` each refresh.
- **Cyprus (CY) live** — Traffic4Cyprus `ei:chargingPoint` DATEX II feed.
- Per-country sync workers (micro-service mode) now run for **all 11 live
  countries** (compose + Helm); a shared `dedupeChargers` keeps the single-
  container and micro-service modes producing the same map.

### Fixed
- **`se-trafficdata` was broken** — it referenced an undefined `XML_URL` and
  parsed station blocks that carry no coordinates. Rewritten for the real
  layout: coordinates + operator live on `egi:energyInfrastructureSite`, connector
  types are machine codes (`iec62196T2COMBO`, `chademo`), and `maxPowerAtSocket`
  is in **watts**. 13 DC ≥300 kW.
- **`de-bundesnetz` fetched 0** — the old parser split a semicolon CSV on commas
  and read the power from the wrong column. Rewritten.
- **`cy-traffic4cyprus` fetched 0** — parsed the wrong element
  (`egi:energyInfrastructureStation` / `loc:latitude`) instead of the feed's actual
  `ei:chargingPoint` / `<latitude>` / `ei:maximumPower` (kW).
- **Removed the bogus `sk-nap` provider** — nap.si is **Slovenia** (Prometej),
  not Slovakia, and exposes no public data endpoint. SK is documented as
  "no keyless feed".
- **`sync-country.js` crashed on import** — it called a non-existent
  `merge.registerProvider()` and indexed the provider registry by country. It
  now resolves the owner via `providerForCountry()`.
- **The `redis` npm dependency was missing** — `redis-client.js` imports it but
  it was never declared or installed, so every sync worker died. It is now a
  real dependency (`package.json` + lockfile) and installed in the Docker image.
- **Go API could not build** — `go.mod` required the stale `go-redis/redis`
  path (the module self-declares `redis/go-redis/v9`) and `go.sum` was absent.
  Both fixed; a CI job now builds and pushes the `-api` image; `go vet` clean.
- **Helm chart pointed Redis at a non-existent GHCR image** — now uses the
  official Docker Hub `redis:7-alpine`.
- **Coordinate backstop keeps the strongest charger per point** — a 300 kW
  charger no longer hides a 400 kW one at the same address (both modes).

### Docs
- AT and DK reclassified **live → blocked**: their Eco-Movement feeds answer
  401 to anonymous clients (DK's "public overview" needs the Transport Agency
  SSO token; AT has a keyless ladestellen.at alternative). DE/SE/CY confirmed
  live and keyless. `DATA_SOURCES.md`, `API_KEYS.md`, `README.md` and the in-app
  sources page updated to match reality.

## [0.2.3] — 2026-12-15

### Fixed
- **Belgium empty map**: road.io (the BE feed) serializes connector power as
  `max_electric_power` (snake_case, like NDW) — the BE provider only read the
  camelCase form, so every Belgian charger was `max_kw 0` and the ≥300 kW
  dataset rule dropped the whole country. Reads both spellings now (+ 3000 kW
  corrupt-value guard); **33 Belgian sites restored** (E-Flux, Van Mossel,
  Powerstation; max 500 kW)
- **Invisible CPO names**: the light CPO card lost to higher-specificity
  `#panel` rules (dark text on a dark section). Colors are now scoped with
  `#panel .cpo-card …` so the list always reads dark-on-light

### Changed
- Slider: "Min. power" → **"Power"**, maximum 1000 → **1200 kW**; the scale
  shows only the **min and max** labels (300 / 1200); values ≥1000 kW are
  shown as MW (1.05 MW, 1.2 MW) in the readout and popups
- CPO section renamed to **"Charge Point Operator (CPO)"**; the operator list
  is a light card on the dark panel so it clearly reads as a list
- Text fixes: corrected the mangled Greek data-set title on the sources page
  and a "data set set" phrase

## [0.2.2] — 2026-12-15

### Changed
- Dataset is now **DC chargers with known power ≥ 300 kW**: sites with
  “power unknown” are excluded entirely (they were the long tail of the old
  set). Result: 1,049 chargers / 0.54 MB payload (FI 342, NL 454, CH 202,
  IE 51; 321 of them ≥400 kW, the default view)
- Slider minimum lowered 400 → **300 kW** (default stays 400), scale updated,
  so users can also see the 300–399 kW DC tier

## [0.2.1] — 2026-12-15

### Changed
- Map is now **DC fast-charging only**: AC-only sites (type 2, Schuko, …) are
  filtered out server-side (103k → ~4.8k chargers, payload 43 MB → 2.2 MB)
- Min-power slider now **400–1000 kW** (default 400) with a printed value scale
- **Non-blocking data flow**: the at-most-daily fetch runs in the background;
  page loads answer instantly from cache (or sample data on first boot) and
  swap in the fresh set once the sync finishes — no more slow first load, no
  per-page-load fetching. The browser polls a tiny status endpoint while a
  sync is in flight, never the dataset

### Fixed
- Slow app response (the 43 MB payload / 97k markers) — see DC filter above

## [0.2.0] — 2026-12-15

### Added
- Five live, keyless national open-data providers (one owner per country, no
  duplicates): CH (ich-tanke-strom.ch OCPI, live status), FI (Digitraffic
  AFIR NAP), NL (opendata.ndw.nu OCPI snapshot, ~90k sites), BE
  (transportdata.be / road.io), IE (TII national OCPI service)
- In-app **Data sources** page (`/sources.html`, linked from the header) with
  per-country source, provider and link; each marker popup also shows its source
- `DATA_SOURCES.md` now tracks every European country: live / found / blocked /
  not started, with verified endpoints and a decision log
- `API_KEYS.md` — the small list of **free** keys still to request
  (AT E-Control, DK NAP, DE BNA) and how to plug them in when they arrive
- Per-provider fallback: a failing feed re-serves its country from the last
  merged cache instead of blanking it; `NODE_OPTIONS=--max-old-space-size=4096`
  in the image for the NL parse spike

### Changed
- **Removed chargecloud** (OAuth key not obtainable; national registers cover
  its value) — deleted `app/chargecloud.js`, `app/sync.js`, all `CHARGECLOUD_*`
  env wiring; README/Dockerfile/compose rewritten around the open-data providers
- UI now covers all of Europe (map auto-fits to the data); attribution updated
  to the national registers
- Cache file now stores each charger exactly once (per-provider `retained`
  keeps only cross-refresh state, e.g. the Swiss status map)

### Fixed
- Finland “segfault”: confirmed transient machine memory pressure — full
  pipeline (Swiss + Finland → merge → 7 MB cache) verified stable; AFIR
  `/statuses/all` documented as a full snapshot (ignores `limit`)
- NL data-quality guard: ~14 of 229k connectors carry impossible power values
  (e.g. 120 MW on a 300 A plug) — clamped to "power unknown"

## [0.1.1] — 2026-12-15

### Changed
- chargecloud OAuth key not obtainable after account creation — Core API
  path blocked on credentials; added `DATA_SOURCES.md` with verified
  alternative sources and subtasks (Open Charge Map as primary candidate)
- Mode badge in UI footer (live / cached / sample) to make data state obvious

## [0.1.0] — 2026-12-15

### Added
- Project skeleton: Node.js server, static frontend, Docker setup
- Leaflet map with OSM tiles, centered on DACH
- Sample high-power charger marker (data pending M2)
- UI shell: CPO filter and min-kW slider (not yet wired to live data)
- GitHub Actions CI building and pushing the container image to GHCR
- chargecloud Core API integration: OAuth token client, paginated
  locations/chargepoints/plugs fetch, ≥500 kW DACH transform, 24 h cache
  (memory + `data/cache.json`), graceful fallback to sample data
- kW threshold moved from server filter to UI slider (50–1000 kW, default
  500) so sparse demo tenants stay explorable; “power unknown” chargers
  always shown
- README: API setup + env configuration table
- `PLAN.md` with milestones and data-source research

## Release Process

To release a new version:

1. **Update version in package.json:**
   ```bash
   # Edit package.json, change version to "X.Y.Z"
   ```

2. **Update version in Chart.yaml (if using Helm):**
   ```bash
   # Edit charge-map-chart/Chart.yaml, change version and appVersion
   ```

3. **Commit the version bump:**
   ```bash
   git add package.json charge-map-chart/Chart.yaml
   git commit -m "chore: bump version to X.Y.Z"
   git push origin dev
   ```

4. **Create and push tag:**
   ```bash
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```

5. **CI/CD will automatically:**
   - ✅ Verify version match
   - ✅ Update HTML files to use "Loading..." placeholder
   - ✅ Build Docker images
   - ✅ Push to GHCR with tags
   - ✅ Create GitHub release
   - ✅ Deploy to Kubernetes (if configured)

6. **Monitor the deployment:**
   - Watch the Actions tab: https://github.com/Nokius/highpower-chargemap/actions
   - Check Docker images: https://github.com/Nokius/highpower-chargemap/pkgs/container/highpower-chargemap

