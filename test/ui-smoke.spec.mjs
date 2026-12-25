// UI smoke test — "is the public webapp usable?"
//
// The /api/status contract tests pin the *data shape*, but nothing caught a
// change that breaks the page itself (a CSS edit that collapses the panel, a
// JS throw on boot, the map engine rendering nothing). This test closes that
// gap: it boots the real Node server against a seeded scratch cache (no
// network, no real data/cache.json) and drives it with a headless browser to
// confirm the experience a visitor actually gets.
//
// Assertions are deliberately conservative — they describe "the app works",
// not "pixel-exact layout" (that is the role of the manual Playwright
// viewport sweep in docs/mobile-test-report.md). They will trip on:
//   • the page failing to load / throwing a JS error on boot
//   • the Leaflet map not initialising
//   • the view engine rendering no markers at all
//   • the header count line not matching the served dataset
//   • the CPO filter failing to narrow the displayed set
//
// The marker assertion is zoom-ladder-agnostic: the default view shows
// country badges (zoom ≤5), count-clusters (6) or discs (7+), depending on
// where fit-bounds settles for a given dataset. Any of the three proves the
// engine ran; the count line proves the data reached it.
//
// Run:
//   npm run test:ui                       (against a local server it boots itself)
//   HPCM_URL=https://… npm run test:ui    (against a deployed URL — the live
//                                           canary uses this mode)
// In live mode no local server is started; the total-count assertion then
// requires a *populated* dataset (≥1000 stations) so the canary also catches
// a deployment whose sync jobs never ran (a site that loads but is empty).
import { test, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdir, writeFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = fileURLToPath(new URL("..", import.meta.url));
const BASE = process.env.HPCM_URL || "http://127.0.0.1:8672";
const IS_LIVE = Boolean(process.env.HPCM_URL);

// Countries with a plausible centroid; chargers are scattered in a box around
// it so the fit-bounds view frames Europe like the real dataset.
const CC = {
  DE: [51.2, 10.2], FR: [46.6, 2.2], NL: [52.1, 5.3], BE: [50.6, 4.7],
  CH: [46.8, 8.2], AT: [47.6, 14.1], SE: [59.4, 14.5], NO: [61.2, 8.8],
  DK: [55.7, 9.5], PL: [52.1, 19.4], ES: [40.2, -3.7], PT: [39.6, -8.1],
  GR: [39.0, 21.8], FI: [61.8, 25.7], IE: [53.3, -8.2], TR: [39.9, 32.9],
};
const CPOS = ["ionity", "tesla", "ionity", "fastned", "totalenergies", "milence"];

/**
 * Build a scratch cache the server will serve. Per-source `sourceInfo` is
 * derived from the live SOURCES registry (single source of truth) so the
 * /api/status shape is exactly what a real deploy produces; the chargers are
 * a small deterministic spread so the view engine has real per-country data.
 */
async function seedScratchCache() {
  const { SOURCES } = await import(new URL("../app/source-meta.js", import.meta.url));
  const now = new Date().toISOString();
  const sourceInfo = {};
  for (const [name, reg] of Object.entries(SOURCES)) {
    sourceInfo[name] = { country: reg.country, tier: reg.tier, fetchedAt: now, publishedAt: now, error: null };
  }
  const chargers = [];
  for (const [i, cc] of Object.entries(Object.keys(CC))) {
    const [clat, clon] = CC[cc];
    for (let j = 0; j < 40; j++) {
      chargers.push({
        id: `smoke:${cc}:${j}`,
        name: `Smoke ${cc} ${j}`,
        cpo: CPOS[(i + j) % CPOS.length],
        address: `Street ${j}`,
        city: cc,
        country: cc,
        lat: clat + ((j % 7) - 3) * 0.18,
        lon: clon + (Math.floor(j / 7) - 1) * 0.22,
        max_kw: 300 + 50 * ((i + j) % 18),
        status: j % 5 === 0 ? "plugged" : "available",
        provider: cc.toLowerCase(),
        source: "ui-smoke fixture",
      });
    }
  }
  const dataDir = join(tmpdir(), `charge-map-ui-${process.pid}-${Date.now()}`);
  await mkdir(dataDir, { recursive: true });
  const cacheFile = join(dataDir, "cache.json");
  await writeFile(cacheFile, JSON.stringify({ fetchedAt: Date.now(), chargers, retained: {}, sourceInfo }));
  return { dataDir, cacheFile, count: chargers.length };
}

// Server lifecycle: started once in local mode, shared by the tests, torn
// down after. Live mode skips this entirely.
let server = null;
let serverCount = 0;

test.beforeAll(async () => {
  if (IS_LIVE) return;
  const seeded = await seedScratchCache();
  server = { dataDir: seeded.dataDir, count: seeded.count, proc: null };
  serverCount = seeded.count;
  server.proc = spawn("node", ["app/server.js"], {
    cwd: root,
    env: {
      ...process.env,
      PORT: "8672",
      CHARGEMAP_DATA_DIR: seeded.dataDir,
      CHARGEMAP_CACHE_FILE: join(seeded.dataDir, "cache.json"),
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.proc.stdout.resume();
  server.proc.stderr.resume();
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    const ok = await (async () => {
      const r = await fetch(`${BASE}/api/chargers`).catch(() => null);
      if (!r) return false;
      const j = await r.json().catch(() => null);
      return Array.isArray(j) && j.length === serverCount;
    })();
    if (ok) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("server did not serve the seeded cache within 20s");
});

test.afterAll(async () => {
  if (server?.proc) server.proc.kill("SIGTERM");
  if (server?.dataDir) await rm(server.dataDir, { recursive: true, force: true }).catch(() => {});
});

test("the page boots without errors and the map renders data", async ({ page }) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));

  const resp = await page.goto(BASE, { waitUntil: "domcontentloaded" });
  expect(resp.status()).toBe(200);

  // The Leaflet map initialises (its marker pane is in the DOM). The pane is
  // a zero-size container until markers land, so it reports "hidden" to
  // Playwright while empty — assert it's attached, then let the marker-icon
  // check below be the real "the engine rendered data" signal.
  await expect(page.locator("#map .leaflet-pane.leaflet-marker-pane")).toBeAttached();

  // The view engine produced at least one marker (badge, cluster or disc —
  // whichever tier the fit-bounds zoom lands on).
  const icons = page.locator("#map .leaflet-marker-pane .leaflet-marker-icon");
  await expect(icons.first()).toBeVisible({ timeout: 15000 });
  expect(await icons.count()).toBeGreaterThan(0);

  // The header count line reflects the served dataset: "N of <total> stations".
  // Local mode: the total must equal the seeded count exactly. Live mode: it
  // must be a populated dataset (≥1000) — an empty-but-loading site is the
  // deployment failure this canary exists to catch.
  const metaText = await page.locator("#meta").textContent({ timeout: 15000 });
  const total = parseInt(/of\s+(\d+)\s+stations/.exec(metaText || "")?.[1] || "0", 10);
  if (IS_LIVE) expect(total, `live dataset has ${total} stations`).toBeGreaterThanOrEqual(1000);
  else expect(total, `expected ${serverCount} stations, header shows ${total}`).toBe(serverCount);
  expect(total).toBeGreaterThan(0);

  // No uncaught page errors (a thrown pageerror is never benign).
  expect(errors, `uncaught page errors: ${errors.join(" | ")}`).toEqual([]);
}, { timeout: 40000 });

test("the CPO filter narrows the displayed set", async ({ page }) => {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.locator("#map .leaflet-marker-pane .leaflet-marker-icon").first()
    .waitFor({ state: "visible", timeout: 15000 });

  const readShown = () =>
    page.locator("#meta .count").first().textContent().then((t) => parseInt((t || "").trim(), 10));
  const readTotal = () =>
    page.locator("#meta").textContent().then((t) => parseInt(/of\s+(\d+)\s+stations/.exec(t || "")?.[1] || "0", 10));

  const total = await readTotal();
  expect(total).toBeGreaterThan(0);
  const before = await readShown();
  expect(before).toBeGreaterThanOrEqual(1);

  // Tick IONITY's checkbox (label[data-cpo] rows; the checkbox carries the
  // raw cpo key). Clicking the input — not the row's name button — toggles
  // the filter without opening the operator detail view.
  const ionity = page.locator('label[data-cpo="ionity"] input').first();
  await ionity.waitFor({ state: "visible", timeout: 15000 });
  await ionity.click();
  await page.waitForTimeout(500); // badge re-render after the selection

  const after = await readShown();
  expect(after, `after IONITY filter the shown count (${after}) must drop below ${before}`).toBeLessThan(before);
  expect(after).toBeGreaterThan(0);
  expect(await readTotal()).toBe(total); // the dataset itself is unchanged
}, { timeout: 40000 });

// "What's new" on the sources page (issue-135 / GH #206): the section
// renders the GitHub Release body of the deployed version, fetched from
// api.github.com (CSP allowlisted). These tests run against the local
// server only — they mock the GitHub API so they stay hermetic, and cover
// both the happy path (release exists → rendered) and the failure paths
// (404 / network error → the section stays hidden, the page is unaffected).
if (!IS_LIVE) {
  // The local server reports package.json's version via /api/status, and the
  // page requests the release for *that* tag — so the mock must serve it too.
  // (A hardcoded tag goes stale every release: the fetch 404s and the
  // section renders the real/other release or stays hidden.)
  const VER = "v" + JSON.parse(readFileSync(join(root, "package.json"), "utf8")).version;
  const API = "https://api.github.com/repos/Nokius/highpower-chargermap/releases/tags/" + VER;
  const FAKE_BODY =
    "- **New:** the heavy view\n- [Full notes](https://github.com/Nokius/highpower-chargermap) and **bold** too\n- plain line";

  test("sources: release notes render from the (mocked) release, hidden on 404", async ({ page }) => {
    // happy path
    await page.route(API, (route) =>
      route.fulfill({ contentType: "application/json", body: JSON.stringify({ body: FAKE_BODY }) })
    );
    await page.goto(BASE + "/sources.html", { waitUntil: "domcontentloaded" });
    await page
      .locator(".sources .rn-list li")
      .first()
      .waitFor({ state: "visible", timeout: 10000 });
    const text = await page.locator("section.rn").textContent();
    expect(text).toContain("the heavy view");
    expect(text).toContain("Full notes");
    expect(text).toContain(VER); // version chip = the tag the server reports
    const links = await page.locator("section.rn a[href^=\"https://github.com/\"]").count();
    expect(links).toBeGreaterThan(0);

    // 404 → hidden again
    await page.unroute(API);
    await page.route(API, (route) => route.fulfill({ status: 404, body: "{}" }));
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    await expect(page.locator("section.rn")).toHaveClass(/rn-hidden/);
  }, { timeout: 40000 });

  test("sources: a network failure leaves the section hidden (and the page working)", async ({ page }) => {
    await page.route(API, (route) => route.abort("failed"));
    await page.goto(BASE + "/sources.html", { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(1500);
    await expect(page.locator("section.rn")).toHaveClass(/rn-hidden/);
    // the rest of the page is unaffected
    expect((await page.locator("h2").allTextContents()).join(" ")).toContain("Live countries");
  }, { timeout: 40000 });
}
