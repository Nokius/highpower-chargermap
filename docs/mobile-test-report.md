# Mobile Responsiveness — Test Report

Status: **partial** (v0.7.3). Layout verified via headless-Chromium
responsive emulation across the 320–480 px range. Real-device verification
(physical iPhone/Android, touch input, on-device performance) is **not yet
done** — see [Limitations](#limitations) for what emulation cannot confirm.

## What was verified

Reproducible from a workstation with Chromium and the dev server
(`node app/server.js`, port 8080) via a Playwright viewport sweep — no
device required:

```js
// /tmp or local: load / at each width, assert no document overflow
for (const w of [320, 375, 414, 480]) {
  // newContext({ viewport: { width: w, height: 800 } }) → goto → check
  // document.documentElement.scrollWidth === clientWidth
}
```

Results (Chromium, headless, Dec 2026):

| Width | Doc horizontal scroll | Footer fits | Slider fits | Notes |
|-------|-----------------------|-------------|-------------|-------|
| 320 px | none | yes (14–306) | yes (27–293) | clean |
| 375 px | none | yes (14–361) | yes (27–348) | clean |
| 414 px | none | yes (14–400) | yes (27–387) | clean |
| 480 px | none | yes (14–466) | yes (27–453) | clean |

- Panel (`#panel`) is full-width in all four; map fills the remainder.
- The panel footer renders on **one line** at every width (`© 2026 | 0.6.1
  (hash)`), including after the v0.7.3 fix to the `body .version-line
  { display: block }` regression (commit `d158de1`).
- The power slider thumb stays inside the viewport; 44 px tap target is
  met at 320 px (266 px track).

Two recurring elements report outside the viewport in raw bounding-box
scans but are **not** bugs:

- `a.skip-to-content` — the accessibility skip link, parked off-screen
  until focused (intentional).
- `img.leaflet-tile` — Leaflet renders adjacent tiles past the map edge and
  clips them; overflow is contained by `#map`'s clipping context.

## Limitations — what emulation cannot confirm

Headless-Chromium viewport emulation reproduces **CSS layout** at a given
width, but it does not reproduce a device. The following from the v0.7.3
test matrix still require physical hardware:

| Scenario | Why emulation is insufficient |
|----------|-------------------------------|
| iOS Safari rendering | WebKit engine differences (fonts, `-webkit-` slider pseudo-elements, safe-area insets) |
| Touch interaction on the slider | Emulated mouse events ≠ touch: no drag inertia, no double-tap zoom, no 44 px hit-target enforcement by the OS |
| Real-device performance | JS main-thread cost, Leaflet tile loading on mobile networks/CPU |
| Browser zoom / pinch | Zoom-dependent layout (e.g. text reflow at 200 % zoom) is not triggered by a fixed viewport |
| Safe areas / notches | `env(safe-area-inset-*)` and notch occlusion only exist on real devices |
| On-screen keyboard | Android/iOS keyboard height shifting the viewport (affects map + slider) |

The static-page footer (impressum/datenschutz/disclaimer/sources) was only
checked at desktop widths in this pass; it should be re-run at 320–414 px
on a real device as part of closing issue-004.

## Remaining real-device matrix (open)

From `.github/ISSUES/issue-006-mobile-testing.md` — none of the device
rows below have been tested yet:

| Device | OS | Browser | Status |
|--------|----|---------|--------|
| iPhone 13 | iOS 15+ | Safari | pending |
| iPhone SE | iOS 15+ | Safari | pending |
| Samsung Galaxy S21 | Android 12+ | Chrome | pending |
| Google Pixel 5 | Android 12+ | Chrome | pending |
| iPad | iPadOS 15+ | Safari | pending |

## Suggested next step

Add a CI job that runs the viewport sweep above on Chromium + (if available)
WebKit and Firefox against a static fixture, so the "no horizontal scroll /
footer fits" invariants are checked on every push — catching regressions
like the v0.7.2 footer one before release, even without real devices.
