// Fail loudly, not silently: if Leaflet is unavailable (blocked CDN,
// integrity mismatch, offline), the page would otherwise go black with no
// hint — SRI rejections produce no console error. Must load AFTER
// leaflet.js (a plain script, so it runs before this file executes).
if (typeof L === "undefined") {
  var b = document.createElement("div");
  b.style.cssText = "padding:40px;text-align:center;color:#e8edf2;font:16px system-ui,sans-serif;white-space:pre-line";
  b.textContent = "Map library failed to load.\nCheck your connection and reload (Ctrl+R / Shift+R).";
  document.getElementById("map").appendChild(b);
}
