import { chromium } from "playwright";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport:{width:1400,height:900} });
await page.goto("http://localhost:8080/", { waitUntil:"networkidle", timeout:40000 });
await new Promise(r=>setTimeout(r,3500));

// Click Astor to open detail
const astorNameBtn = await page.$("label[data-cpo=astor] .cpo-name-btn");
if(astorNameBtn) {
  await astorNameBtn.click();
  console.log("Clicked Astor detail button");
  await new Promise(r=>setTimeout(r,600));
  
  // Click strongest stat
  const strongestStat = await page.$(".cpd-stat.strongest");
  if(strongestStat) {
    await strongestStat.click();
    console.log("Clicked strongest stat");
    await new Promise(r=>setTimeout(r,600));
    
    const ringsBefore = await page.evaluate(() => {
      return document.querySelectorAll(".map-cpo-wrap.strongest-ring").length;
    });
    console.log("Gold rings present:", ringsBefore);
    
    // Type in search to trigger clearStrongestFocus
    const searchInput = await page.$(".cpo-search-input");
    await searchInput.fill("test");
    await new Promise(r=>setTimeout(r,400));
    
    const ringsAfter = await page.evaluate(() => {
      return document.querySelectorAll(".map-cpo-wrap.strongest-ring").length;
    });
    console.log("Gold rings after search input:", ringsAfter);
    
    if(ringsAfter === 0) {
      console.log("PASS: Rings cleared by search");
    } else {
      console.log("FAIL: Rings NOT cleared by search");
    }
    
    // Clear search
    await searchInput.fill("");
    await new Promise(r=>setTimeout(r,300));
    
    // Adjust slider
    const slider = await page.$("#kw-slider");
    await slider.evaluate(el => { el.value = 3; el.dispatchEvent(new Event("input")); });
    await new Promise(r=>setTimeout(r,400));
    
    const ringsAfterSlider = await page.evaluate(() => {
      return document.querySelectorAll(".map-cpo-wrap.strongest-ring").length;
    });
    console.log("Gold rings after slider:", ringsAfterSlider);
    
    if(ringsAfterSlider === 0) {
      console.log("PASS: Rings cleared by slider");
    } else {
      console.log("FAIL: Rings NOT cleared by slider");
    }
  }
}
await browser.close();
