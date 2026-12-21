// Shared footer version display (all pages): fills #version-text with
// "0.7.2 (abc1234)" and a multi-line title tooltip from /api/status.
// Both API shapes are handled: the node server returns version/commit/
// buildDate; the Go API returns none of these, in which case the
// "loading…" placeholder is replaced with "dev" (the previous app.js
// behaviour).
async function updateVersion() {
  const versionEl = document.getElementById("version-text");
  if (!versionEl) return;
  try {
    const r = await fetch("/api/status", { cache: "no-store" });
    const data = await r.json();
    if (!data.version) {
      if (versionEl.textContent === "loading…") versionEl.textContent = "dev";
      return;
    }
    const commit = data.commit && data.commit !== "unknown" ? data.commit : "";
    const commitShort = commit.substring(0, 7);
    versionEl.textContent = commitShort
      ? `${data.version} (${commitShort})`
      : data.version;
    const parts = [`Version: ${data.version}`];
    if (commit) parts.push(`Commit: ${commit}`);
    if (data.buildDate) {
      parts.push(`Built: ${new Date(data.buildDate).toLocaleString()}`);
    }
    versionEl.title = parts.join("\n");
  } catch (e) {
    if (versionEl.textContent === "loading…") versionEl.textContent = "dev";
    console.warn("Could not load version info:", e.message);
  }
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", updateVersion);
} else {
  updateVersion();
}
