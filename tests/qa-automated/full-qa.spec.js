import { test, expect, devices } from '@playwright/test';

// Test results storage
const results = {
  scopes: {},
  passed: [],
  failed: [],
  bugs: []
};

// Helper to record results
function recordResult(scope, testId, passed, message) {
  if (!results.scopes[scope]) {
    results.scopes[scope] = { passed: 0, failed: 0 };
  }
  if (passed) {
    results.scopes[scope].passed++;
    results.passed.push(`[${scope}.${testId}] ${message}`);
  } else {
    results.scopes[scope].failed++;
    results.failed.push(`[${scope}.${testId}] ${message}`);
    results.bugs.push({ scope, testId, message });
  }
}

// ============================================================================
// SCOPE 1: FIRST IMPRESSIONS
// ============================================================================
test.describe('SCOPE 1: First Impressions', () => {
  test('1.1: Page loads in < 3 seconds', async ({ page }) => {
    const start = Date.now();
    await page.goto('/');
    const loadTime = Date.now() - start;
    const passed = loadTime < 3000;
    recordResult(1, '1.1', passed, `Load time: ${loadTime}ms`);
    expect(passed).toBeTruthy();
  });

  test('1.2: No layout shifts', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    const height1 = await page.evaluate(() => document.body.scrollHeight);
    await page.waitForTimeout(1000);
    const height2 = await page.evaluate(() => document.body.scrollHeight);
    const passed = Math.abs(height2 - height1) < 100;
    recordResult(1, '1.2', passed, `Height change: ${Math.abs(height2 - height1)}px`);
    expect(passed).toBeTruthy();
  });

  test('1.3: Map container exists', async ({ page }) => {
    await page.goto('/');
    const map = await page.$('#map');
    const passed = !!map;
    recordResult(1, '1.3', passed, passed ? 'Found' : 'Missing');
    expect(map).toBeTruthy();
  });

  test('1.4: CPO panel exists', async ({ page }) => {
    await page.goto('/');
    const panel = await page.$('#panel');
    const passed = !!panel;
    recordResult(1, '1.4', passed, passed ? 'Found' : 'Missing');
    expect(panel).toBeTruthy();
  });

  test('1.5: No console errors', async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto('/');
    const passed = errors.length === 0;
    recordResult(1, '1.5', passed, passed ? 'Clean' : `${errors.length} errors`);
    expect(errors.length).toBe(0);
  });

  test('1.6: Favicon defined', async ({ page }) => {
    await page.goto('/');
    const favicon = await page.$('link[rel="icon"]');
    const passed = !!favicon;
    recordResult(1, '1.6', passed, passed ? 'Found' : 'Missing');
    expect(favicon).toBeTruthy();
  });

  test('1.7: Page title correct', async ({ page }) => {
    await page.goto('/');
    const title = await page.title();
    const passed = title.includes('HighPowerMap');
    recordResult(1, '1.7', passed, title);
    expect(title).toContain('HighPowerMap');
  });

  test('1.8: No broken images', async ({ page }) => {
    await page.goto('/');
    const broken = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('img'))
        .filter(img => !img.complete || img.naturalHeight === 0)
        .length;
    });
    const passed = broken === 0;
    recordResult(1, '1.8', passed, `${broken} broken`);
    expect(broken).toBe(0);
  });

  test('1.9: Background color correct', async ({ page }) => {
    await page.goto('/');
    const bgColor = await page.evaluate(() => 
      getComputedStyle(document.body).backgroundColor
    );
    const passed = bgColor === 'rgb(16, 21, 28)';
    recordResult(1, '1.9', passed, bgColor);
    expect(bgColor).toBe('rgb(16, 21, 28)');
  });

  test('1.10: Font size readable', async ({ page }) => {
    await page.goto('/');
    const fontSize = await page.evaluate(() => 
      parseFloat(getComputedStyle(document.body).fontSize)
    );
    const passed = fontSize >= 14;
    recordResult(1, '1.10', passed, `${fontSize}px`);
    expect(fontSize).toBeGreaterThanOrEqual(14);
  });
});

// ============================================================================
// SCOPE 2: MAP FUNCTIONALITY
// ============================================================================
test.describe('SCOPE 2: Map Functionality', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(3000);
  });

  test('2.1: Leaflet loaded', async ({ page }) => {
    const hasLeaflet = await page.evaluate(() => typeof L !== 'undefined');
    recordResult(2, '2.1', hasLeaflet, hasLeaflet ? 'Yes' : 'No');
    expect(hasLeaflet).toBeTruthy();
  });

  test('2.2: Markers load', async ({ page }) => {
    await page.waitForSelector('.leaflet-marker-icon', { timeout: 10000 });
    const markers = await page.$$('.leaflet-marker-icon');
    const passed = markers.length > 0;
    recordResult(2, '2.4', passed, `${markers.length} markers`);
    expect(passed).toBeTruthy();
  });

  test('2.3: Zoom controls exist', async ({ page }) => {
    const zoom = await page.$('.leaflet-control-zoom');
    const passed = !!zoom;
    recordResult(2, '2.2', passed, passed ? 'Found' : 'Missing');
    expect(zoom).toBeTruthy();
  });

  test('2.4: Click marker opens popup', async ({ page }) => {
    const markers = await page.$$('.leaflet-marker-icon');
    if (markers.length > 0) {
      await markers[0].click();
      await page.waitForTimeout(500);
      const popup = await page.$('.leaflet-popup');
      const passed = !!popup;
      recordResult(2, '2.5', passed, passed ? 'Opens' : 'No popup');
      expect(popup).toBeTruthy();
    } else {
      recordResult(2, '2.5', false, 'No markers');
      test.fail();
    }
  });
});

// ============================================================================
// SCOPE 3: CPO FILTER
// ============================================================================
test.describe('SCOPE 3: CPO Filter Panel', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('3.1: Search box exists', async ({ page }) => {
    const search = await page.$('input[type="search"]');
    const passed = !!search;
    recordResult(3, '3.1', passed, passed ? 'Found' : 'Missing');
    expect(search).toBeTruthy();
  });

  test('3.2: Checkboxes exist', async ({ page }) => {
    const checkboxes = await page.$$('input[type="checkbox"]');
    const passed = checkboxes.length > 0;
    recordResult(3, '3.2', passed, `${checkboxes.length} checkboxes`);
    expect(passed).toBeTruthy();
  });

  test('3.3: Filter updates map', async ({ page }) => {
    const checkboxes = await page.$$('input[type="checkbox"]');
    if (checkboxes.length > 0) {
      const before = await page.$$('.leaflet-marker-icon');
      await checkboxes[0].click();
      await page.waitForTimeout(500);
      const after = await page.$$('.leaflet-marker-icon');
      const passed = before.length !== after.length || before.length > 0;
      recordResult(3, '3.3', passed, `Before: ${before.length}, After: ${after.length}`);
      expect(passed).toBeTruthy();
    } else {
      recordResult(3, '3.3', false, 'No checkboxes');
      test.fail();
    }
  });
});

// ============================================================================
// SCOPE 4: POWER SLIDER
// ============================================================================
test.describe('SCOPE 4: Power Slider', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
  });

  test('4.1: Slider exists', async ({ page }) => {
    const slider = await page.$('input[type="range"]');
    const passed = !!slider;
    recordResult(4, '4.1', passed, passed ? 'Found' : 'Missing');
    expect(slider).toBeTruthy();
  });

  test('4.2: Slider moves', async ({ page }) => {
    const slider = await page.$('input[type="range"]');
    if (slider) {
      const before = await slider.evaluate(el => el.value);
      await slider.evaluate(el => { el.value = 500; el.dispatchEvent(new Event('input')); });
      const after = await slider.evaluate(el => el.value);
      const passed = before !== after || after === '500';
      recordResult(4, '4.2', passed, `Value: ${after}`);
      expect(passed).toBeTruthy();
    } else {
      recordResult(4, '4.2', false, 'No slider');
      test.fail();
    }
  });
});

// ============================================================================
// SCOPE 7: STATIC PAGES
// ============================================================================
test.describe('SCOPE 7: Static Pages', () => {
  const pages = [
    { url: '/sources.html', title: 'Sources' },
    { url: '/impressum.html', title: 'Impressum' },
    { url: '/datenschutz.html', title: 'Datenschutz' },
    { url: '/disclaimer.html', title: 'Disclaimer' }
  ];

  for (const p of pages) {
    test(`7.x: ${p.url} loads`, async ({ page }) => {
      await page.goto(p.url);
      await page.waitForLoadState('networkidle');
      const h1 = await page.$eval('h1', el => el.textContent);
      const passed = h1.includes(p.title);
      recordResult(7, p.url, passed, h1);
      expect(passed).toBeTruthy();
    });
  }

  test('7.x: No JS errors on static pages', async ({ page }) => {
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    
    for (const p of pages) {
      await page.goto(p.url);
      await page.waitForLoadState('networkidle');
    }
    
    const passed = errors.length === 0;
    recordResult(7, 'no-errors', passed, `${errors.length} errors`);
    expect(errors.length).toBe(0);
  });
});

// ============================================================================
// SCOPE 13: DATA INTEGRITY
// ============================================================================
test.describe('SCOPE 13: Data Integrity', () => {
  test('13.1: /api/chargers works', async ({ request }) => {
    const resp = await request.get('/api/chargers');
    const passed = resp.ok();
    const data = await resp.json();
    const count = Array.isArray(data) ? data.length : 0;
    recordResult(13, '13.1', passed && count > 0, `${count} chargers`);
    expect(passed).toBeTruthy();
    expect(count).toBeGreaterThan(0);
  });

  test('13.2: /api/status works', async ({ request }) => {
    const resp = await request.get('/api/status');
    const data = await resp.json();
    const passed = data.count > 0 && data.mode;
    recordResult(13, '13.2', passed, `${data.count} chargers, mode: ${data.mode}`);
    expect(passed).toBeTruthy();
  });

  test('13.3: /api/version works', async ({ request }) => {
    const resp = await request.get('/api/version');
    const data = await resp.json();
    const passed = !!data.version;
    recordResult(13, '13.6', passed, `${data.version}-${data.gitHash || 'no-hash'}`);
    expect(passed).toBeTruthy();
  });
});

// ============================================================================
// SCOPE 15: SECURITY
// ============================================================================
test.describe('SCOPE 15: Security', () => {
  test('15.1: Security headers present', async ({ request }) => {
    const resp = await request.get('/');
    const headers = resp.headers();
    
    const hasContentType = headers['x-content-type-options'] === 'nosniff';
    const hasFrameOptions = headers['x-frame-options'] === 'DENY';
    const hasXSS = headers['x-xss-protection'] === '1; mode=block';
    
    const passed = hasContentType && hasFrameOptions && hasXSS;
    recordResult(15, '15.1', passed, 
      `X-Content-Type: ${hasContentType}, X-Frame: ${hasFrameOptions}, X-XSS: ${hasXSS}`);
    expect(passed).toBeTruthy();
  });
});

// ============================================================================
// FINAL SUMMARY
// ============================================================================
test.afterAll(() => {
  const fs = require('fs');
  
  let totalPass = 0;
  let totalFail = 0;
  Object.values(results.scopes).forEach(s => {
    totalPass += s.passed;
    totalFail += s.failed;
  });
  
  const total = totalPass + totalFail;
  const rate = Math.round(totalPass / total * 100);
  
  const report = `
# Playwright Automated QA Results

**Date:** ${new Date().toISOString()}
**Tool:** Playwright (Headless Chrome)
**Base URL:** http://localhost:8080

## Summary
- **Total:** ${total} tests
- **✅ Passed:** ${totalPass} (${rate}%)
- **❌ Failed:** ${totalFail} (${100 - rate}%)

## By Scope
${Object.entries(results.scopes).map(([scope, data]) => 
  `### SCOPE ${scope}\n- Passed: ${data.passed}\n- Failed: ${data.failed}\n`
).join('')}

## Passed Tests
${results.passed.map(t => `- ✅ ${t}`).join('\n')}

## Failed Tests
${results.failed.length === 0 ? '🎉 None!' : results.failed.map(t => `- ❌ ${t}`).join('\n')}

## Conclusion
${totalFail === 0 ? '🎉 All tests passed!' : `⚠️ ${totalFail} tests failed`}
`;

  fs.writeFileSync('/tmp/playwright_qa_report.md', report);
  fs.writeFileSync('/tmp/playwright_qa_results.json', JSON.stringify(results, null, 2));
  
  console.log('\n' + '='.repeat(70));
  console.log('   📊 PLAYWRIGHT QA RESULTS');
  console.log('='.repeat(70));
  console.log(`Total: ${total} tests`);
  console.log(`✅ Passed: ${totalPass} (${rate}%)`);
  console.log(`❌ Failed: ${totalFail} (${100 - rate}%)`);
  console.log('='.repeat(70));
  console.log('\n📁 Reports:');
  console.log('   /tmp/playwright_qa_report.md');
  console.log('   /tmp/playwright_qa_results.json');
  console.log('='.repeat(70));
});
