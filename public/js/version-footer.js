// Footer version display (all pages) — issue-124.
//
// Two API shapes exist:
//   Node server:  /api/status carries version/commit/buildDate  -> use it.
//   Go API (k8s): /api/status carries none of those -> fall back to the
//   version.json baked into the front-end image at build time (CI knows the
//   tag / commit). Only when neither source has a version do we show "dev".
//
// Classic script with a UMD tail (same pattern as status-badge.js): the
// display() pure core is importable from node:test; the DOM wiring runs
// only in a browser.

(function (root) {
  "use strict";

  /**
   * Pure: derive {text, title} from whatever version info is available.
   * status — parsed /api/status (may be null); baked — parsed /version.json
   * (may be null). Node-shape values win; the baked file is the fallback
   * that makes a tagged release image show its real tag instead of "dev".
   */
  function display(info) {
    const status = (info && info.status) || {};
    const baked = (info && info.baked) || {};
    let version = status.version || baked.version || "";
    if (version === "unknown") version = "";
    if (String(version).startsWith("v")) version = String(version).slice(1);

    if (!version) {
      return {
        text: "dev",
        title: "Version: dev (no version info)",
      };
    }

    let commit = status.commit || baked.commit || "";
    if (commit === "unknown") commit = "";
    const commitShort = String(commit).substring(0, 7);

    const text = commitShort ? `${version} (${commitShort})` : version;
    const parts = [`Version: ${version}`];
    if (commit) parts.push(`Commit: ${commit}`);
    const buildDate = status.buildDate || baked.buildDate;
    if (buildDate) {
      parts.push(`Built: ${new Date(buildDate).toLocaleString()}`);
    }
    return { text, title: parts.join("\n") };
  }

  /** Fetch /api/status then /version.json (independently) and update #version-text. */
  async function updateVersion() {
    const versionEl = document.getElementById("version-text");
    if (!versionEl) return;
    let status = null;
    let baked = null;
    try {
      const r = await fetch("/api/status", { cache: "no-store" });
      if (r.ok) status = await r.json();
    } catch (e) { /* API unavailable — try the baked file */ }
    try {
      const r = await fetch("/version.json", { cache: "no-store" });
      if (r.ok) baked = await r.json();
    } catch (e) { /* no baked version — "dev" fallback below */ }
    const d = display({ status, baked });
    versionEl.textContent = d.text;
    versionEl.title = d.title;
  }

  root.versionFooter = { display, updateVersion };

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", updateVersion);
    } else {
      updateVersion();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
