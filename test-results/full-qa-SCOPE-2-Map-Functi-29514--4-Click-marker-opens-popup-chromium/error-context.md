# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: full-qa.spec.js >> SCOPE 2: Map Functionality >> 2.4: Click marker opens popup
- Location: tests/qa-automated/full-qa.spec.js:155:3

# Error details

```
Error: browserType.launch: Executable doesn't exist at /tmp/pw-browsers/chromium_headless_shell-1260/chrome-headless-shell-linux64/chrome-headless-shell
╔════════════════════════════════════════════════════════════╗
║ Looks like Playwright was just installed or updated.       ║
║ Please run the following command to download new browsers: ║
║                                                            ║
║     npx playwright install                                 ║
║                                                            ║
║ <3 Playwright Team                                         ║
╚════════════════════════════════════════════════════════════╝
```

```
ReferenceError: require is not defined
```

# Test source

```ts
  234 |       recordResult(4, '4.2', passed, `Value: ${after}`);
  235 |       expect(passed).toBeTruthy();
  236 |     } else {
  237 |       recordResult(4, '4.2', false, 'No slider');
  238 |       test.fail();
  239 |     }
  240 |   });
  241 | });
  242 | 
  243 | // ============================================================================
  244 | // SCOPE 7: STATIC PAGES
  245 | // ============================================================================
  246 | test.describe('SCOPE 7: Static Pages', () => {
  247 |   const pages = [
  248 |     { url: '/sources.html', title: 'Sources' },
  249 |     { url: '/impressum.html', title: 'Impressum' },
  250 |     { url: '/datenschutz.html', title: 'Datenschutz' },
  251 |     { url: '/disclaimer.html', title: 'Disclaimer' }
  252 |   ];
  253 | 
  254 |   for (const p of pages) {
  255 |     test(`7.x: ${p.url} loads`, async ({ page }) => {
  256 |       await page.goto(p.url);
  257 |       await page.waitForLoadState('networkidle');
  258 |       const h1 = await page.$eval('h1', el => el.textContent);
  259 |       const passed = h1.includes(p.title);
  260 |       recordResult(7, p.url, passed, h1);
  261 |       expect(passed).toBeTruthy();
  262 |     });
  263 |   }
  264 | 
  265 |   test('7.x: No JS errors on static pages', async ({ page }) => {
  266 |     const errors = [];
  267 |     page.on('pageerror', err => errors.push(err.message));
  268 |     
  269 |     for (const p of pages) {
  270 |       await page.goto(p.url);
  271 |       await page.waitForLoadState('networkidle');
  272 |     }
  273 |     
  274 |     const passed = errors.length === 0;
  275 |     recordResult(7, 'no-errors', passed, `${errors.length} errors`);
  276 |     expect(errors.length).toBe(0);
  277 |   });
  278 | });
  279 | 
  280 | // ============================================================================
  281 | // SCOPE 13: DATA INTEGRITY
  282 | // ============================================================================
  283 | test.describe('SCOPE 13: Data Integrity', () => {
  284 |   test('13.1: /api/chargers works', async ({ request }) => {
  285 |     const resp = await request.get('/api/chargers');
  286 |     const passed = resp.ok();
  287 |     const data = await resp.json();
  288 |     const count = Array.isArray(data) ? data.length : 0;
  289 |     recordResult(13, '13.1', passed && count > 0, `${count} chargers`);
  290 |     expect(passed).toBeTruthy();
  291 |     expect(count).toBeGreaterThan(0);
  292 |   });
  293 | 
  294 |   test('13.2: /api/status works', async ({ request }) => {
  295 |     const resp = await request.get('/api/status');
  296 |     const data = await resp.json();
  297 |     const passed = data.count > 0 && data.mode;
  298 |     recordResult(13, '13.2', passed, `${data.count} chargers, mode: ${data.mode}`);
  299 |     expect(passed).toBeTruthy();
  300 |   });
  301 | 
  302 |   test('13.3: /api/version works', async ({ request }) => {
  303 |     const resp = await request.get('/api/version');
  304 |     const data = await resp.json();
  305 |     const passed = !!data.version;
  306 |     recordResult(13, '13.6', passed, `${data.version}-${data.gitHash || 'no-hash'}`);
  307 |     expect(passed).toBeTruthy();
  308 |   });
  309 | });
  310 | 
  311 | // ============================================================================
  312 | // SCOPE 15: SECURITY
  313 | // ============================================================================
  314 | test.describe('SCOPE 15: Security', () => {
  315 |   test('15.1: Security headers present', async ({ request }) => {
  316 |     const resp = await request.get('/');
  317 |     const headers = resp.headers();
  318 |     
  319 |     const hasContentType = headers['x-content-type-options'] === 'nosniff';
  320 |     const hasFrameOptions = headers['x-frame-options'] === 'DENY';
  321 |     const hasXSS = headers['x-xss-protection'] === '1; mode=block';
  322 |     
  323 |     const passed = hasContentType && hasFrameOptions && hasXSS;
  324 |     recordResult(15, '15.1', passed, 
  325 |       `X-Content-Type: ${hasContentType}, X-Frame: ${hasFrameOptions}, X-XSS: ${hasXSS}`);
  326 |     expect(passed).toBeTruthy();
  327 |   });
  328 | });
  329 | 
  330 | // ============================================================================
  331 | // FINAL SUMMARY
  332 | // ============================================================================
  333 | test.afterAll(() => {
> 334 |   const fs = require('fs');
      |              ^ ReferenceError: require is not defined
  335 |   
  336 |   let totalPass = 0;
  337 |   let totalFail = 0;
  338 |   Object.values(results.scopes).forEach(s => {
  339 |     totalPass += s.passed;
  340 |     totalFail += s.failed;
  341 |   });
  342 |   
  343 |   const total = totalPass + totalFail;
  344 |   const rate = Math.round(totalPass / total * 100);
  345 |   
  346 |   const report = `
  347 | # Playwright Automated QA Results
  348 | 
  349 | **Date:** ${new Date().toISOString()}
  350 | **Tool:** Playwright (Headless Chrome)
  351 | **Base URL:** http://localhost:8080
  352 | 
  353 | ## Summary
  354 | - **Total:** ${total} tests
  355 | - **✅ Passed:** ${totalPass} (${rate}%)
  356 | - **❌ Failed:** ${totalFail} (${100 - rate}%)
  357 | 
  358 | ## By Scope
  359 | ${Object.entries(results.scopes).map(([scope, data]) => 
  360 |   `### SCOPE ${scope}\n- Passed: ${data.passed}\n- Failed: ${data.failed}\n`
  361 | ).join('')}
  362 | 
  363 | ## Passed Tests
  364 | ${results.passed.map(t => `- ✅ ${t}`).join('\n')}
  365 | 
  366 | ## Failed Tests
  367 | ${results.failed.length === 0 ? '🎉 None!' : results.failed.map(t => `- ❌ ${t}`).join('\n')}
  368 | 
  369 | ## Conclusion
  370 | ${totalFail === 0 ? '🎉 All tests passed!' : `⚠️ ${totalFail} tests failed`}
  371 | `;
  372 | 
  373 |   fs.writeFileSync('/tmp/playwright_qa_report.md', report);
  374 |   fs.writeFileSync('/tmp/playwright_qa_results.json', JSON.stringify(results, null, 2));
  375 |   
  376 |   console.log('\n' + '='.repeat(70));
  377 |   console.log('   📊 PLAYWRIGHT QA RESULTS');
  378 |   console.log('='.repeat(70));
  379 |   console.log(`Total: ${total} tests`);
  380 |   console.log(`✅ Passed: ${totalPass} (${rate}%)`);
  381 |   console.log(`❌ Failed: ${totalFail} (${100 - rate}%)`);
  382 |   console.log('='.repeat(70));
  383 |   console.log('\n📁 Reports:');
  384 |   console.log('   /tmp/playwright_qa_report.md');
  385 |   console.log('   /tmp/playwright_qa_results.json');
  386 |   console.log('='.repeat(70));
  387 | });
  388 | 
```