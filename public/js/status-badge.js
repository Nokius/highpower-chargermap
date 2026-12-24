// Shared status-badge derivation (index page): fills the #mode-badge with a
// label + the sample/normal class from a /api/status response, for BOTH
// deployment shapes (issue-121):
//
//   Node single-container server -> { mode, refreshing, fetchedAt, sources, tiers, ... }
//   Go API (multi-container)     -> { cacheBuiltAt, countries, sources, tiers }   (no `mode`)
//
// The Go shape carries no top-level `mode`, so the old `switch (status.mode)`
// in app.js fell to its `default:` branch and the live site permanently
// rendered "sample data". This derives the state from the shared-contract
// fields present in BOTH shapes — per-source `fetchedAt` + `tier` — so the
// badge is correct on both. The Node shape still wins when it is present
// (it tells us the mode explicitly, incl. the 24 h merged-set check the Go
// side cannot express), and the label strings it produces are unchanged.
//
// Staleness mirrors server.js isFresh() over the per-source data: the set is
// fresh iff every source is within its tier's window and none has failed. A
// source with no fetchedAt (it failed) or an error keeps the set stale — the
// same rule the Node server applies, so both shapes agree.
//
// Standalone classic script (loaded <script src> before app.js, like
// version-footer.js) with a UMD tail: no import/export syntax (invalid in
// classic browser scripts); it assigns to the global object so the Node test
// can load it for its side effect and read `statusBadge` off it.
(function (root) {
  const DEFAULT_INTERVAL_MS = 24 * 3600 * 1000; // mirrors the `daily` tier

  function intervalFor(tier) {
    if (tier && Number.isFinite(tier.intervalMs)) return tier.intervalMs;
    return DEFAULT_INTERVAL_MS;
  }

  // Newest per-source fetchedAt (sources that failed have no fetchedAt and
  // are skipped for the "last update" date).
  function lastSourceFetchedAt(sources) {
    let newest = 0;
    for (const key in sources) {
      const s = sources[key];
      if (s && s.fetchedAt) {
        const t = new Date(s.fetchedAt).getTime();
        if (t > newest) newest = t;
      }
    }
    return newest || null;
  }

  // True when ANY source is outside its tier window or failed (see above).
  function isStale(sources, tiers, now) {
    for (const key in sources) {
      const s = sources[key];
      if (!s) continue;
      if (s.error) return true;
      if (!s.fetchedAt) return true;
      const interval = intervalFor(s.tier ? (tiers || {})[s.tier] : null);
      if (now - new Date(s.fetchedAt).getTime() > interval) return true;
    }
    return false;
  }

  // Date label shared with app.js fmtDate (same options, same UTC zone).
  function fmt(iso, withTime) {
    if (!iso) return "…";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "…";
    return d.toLocaleDateString(undefined, {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
      ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
    });
  }

  // { state: "fresh" | "stale" | "sample" | "unknown", label, sample }
  // `now` (epoch ms) is injectable for tests; defaults to Date.now().
  function statusBadgeState(status, now) {
    if (!status) return { state: "unknown", label: "loading…", sample: false };
    const when = now || Date.now();

    // Node shape: it names the mode, so trust it (label strings unchanged).
    if (status.mode) {
      if (status.mode === "sample") {
        return { state: "sample", label: "sample data", sample: true };
      }
      const label = status.refreshing
        ? "updating…"
        : status.mode === "cache"
          ? `Data updated ${fmt(status.fetchedAt)}`
          : `sources cached ${fmt(status.fetchedAt, true)}`;
      const fresh = status.mode === "cache" && !status.refreshing;
      return { state: fresh ? "fresh" : "stale", label, sample: !fresh };
    }

    // Go shape: no `mode`. Derive from the per-source shared-contract fields.
    const sources = status.sources || {};
    if (!Object.keys(sources).length) {
      return { state: "sample", label: "sample data", sample: true };
    }
    const last = lastSourceFetchedAt(sources);
    if (!last) return { state: "stale", label: "no fresh sources", sample: true };
    const stale = isStale(sources, status.tiers, when);
    return {
      state: stale ? "stale" : "fresh",
      label: stale
        ? `sources cached ${fmt(new Date(last).toISOString(), true)}`
        : `Data updated ${fmt(new Date(last).toISOString())}`,
      sample: stale,
    };
  }

  root.statusBadge = { state: statusBadgeState, fmt, isStale, lastSourceFetchedAt };
})(typeof window !== "undefined" ? window : globalThis);
