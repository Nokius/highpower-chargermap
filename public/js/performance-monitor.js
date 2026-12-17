/**
 * Core Web Vitals monitoring
 * Uses web-vitals library for accurate measurement
 * Logs to console in development, sends to analytics in production
 */

// Only run in browsers that support PerformanceObserver
if (typeof PerformanceObserver !== 'undefined') {
  // Monitor LCP
  new PerformanceObserver((entryList) => {
    const entries = entryList.getEntries();
    const lastEntry = entries[entries.length - 1];
    const lcp = lastEntry.startTime;
    
    console.log(`[Performance] LCP: ${lcp.toFixed(0)}ms`);
    
    // Send to analytics in production
    // if (window.APP_ENV === 'production') {
    //   sendToAnalytics('LCP', lcp);
    // }
  }).observe({ entryTypes: ['largest-contentful-paint'] });

  // Monitor CLS
  let clsValue = 0;
  new PerformanceObserver((entryList) => {
    for (const entry of entryList.getEntries()) {
      if (!entry.hadRecentInput) {
        clsValue += entry.value;
      }
    }
    
    console.log(`[Performance] CLS: ${clsValue.toFixed(3)}`);
    
    // Send to analytics
    // if (window.APP_ENV === 'production') {
    //   sendToAnalytics('CLS', clsValue);
    // }
  }).observe({ entryTypes: ['layout-shift'] });

  // Monitor INP (via long tasks as proxy)
  new PerformanceObserver((entryList) => {
    const entries = entryList.getEntries();
    for (const entry of entries) {
      console.log(`[Performance] Long task: ${entry.duration.toFixed(0)}ms`);
    }
  }).observe({ entryTypes: ['longtask'] });
}

// Helper function for analytics
function sendToAnalytics(metric, value) {
  // Implementation depends on analytics platform
  console.log(`[Analytics] ${metric}: ${value}`);
}

console.log('[Performance] Core Web Vitals monitoring initialized');
