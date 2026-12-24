// Playwright config for the UI smoke test (test/ui-smoke.spec.mjs).
//
// Only the *.spec.mjs files are Playwright tests; the other files in test/
// are node:test suites (run via `npm test`) and are excluded by testMatch.
//
// The suite is a thin "does the app work" gate, not a pixel/layout test, so
// it runs in a single worker against one server (local mode boots its own;
// live mode points BASE at HPCM_URL). Chromium only — the browsers are a
// devDependency and installed in CI via `npx playwright install chromium`.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./test",
  testMatch: /ui-smoke\.spec\.mjs$/,
  timeout: 45000,
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: "list",
  use: {
    viewport: { width: 1280, height: 800 },
    // No network needed in local mode; in live mode the page loads real
    // assets (Leaflet from unpkg, OSM tiles) exactly as a visitor's browser
    // does, which is the point of the canary.
    ignoreHTTPSErrors: true,
  },
});
