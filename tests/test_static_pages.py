#!/usr/bin/env python3
"""
Test static pages for consistency and proper scrolling.
"""

from playwright.sync_api import sync_playwright

def test_static_pages():
    """Test all static pages for consistency."""
    
    pages = [
        ('impressum', 'http://localhost:8080/impressum.html'),
        ('datenschutz', 'http://localhost:8080/datenschutz.html'),
        ('disclaimer', 'http://localhost:8080/disclaimer.html'),
        ('sources', 'http://localhost:8080/sources.html'),
    ]
    
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page()
        
        print("\n=== Testing Static Pages ===\n")
        
        for name, url in pages:
            print(f"Testing {name}...")
            
            # Navigate and wait
            page.goto(url)
            page.wait_for_load_state('networkidle')
            
            # Test 1: Check page loads
            assert page.is_visible('header'), f"{name}: Header not visible"
            assert page.is_visible('main'), f"{name}: Main content not visible"
            assert page.is_visible('footer'), f"{name}: Footer not visible"
            print(f"  ✓ Page structure OK")
            
            # Test 2: Check footer format
            footer_text = page.locator('footer').text_content()
            assert '© 2026' in footer_text, f"{name}: Copyright missing"
            assert '|' in footer_text, f"{name}: Separator missing"
            assert 'v0.5.0-dev' in footer_text, f"{name}: Version missing"
            print(f"  ✓ Footer format OK")
            
            # Test 3: Check "Back" link exists and is positioned correctly
            back_link = page.locator('text=← Back to map')
            assert back_link.is_visible(), f"{name}: Back link not visible"
            
            # Get link position (should be consistent across pages)
            box = back_link.bounding_box()
            assert box['y'] > 0, f"{name}: Back link position invalid"
            print(f"  ✓ Back link at y={box['y']:.1f}px")
            
            # Test 4: Check scrolling works (page should be scrollable)
            page_height = page.evaluate('() => document.body.scrollHeight')
            viewport_height = page.viewport_size['height']
            
            # If content is taller than viewport, scrolling should work
            if page_height > viewport_height:
                # Scroll to bottom
                page.evaluate('window.scrollTo(0, document.body.scrollHeight)')
                page.wait_for_timeout(100)
                
                # Check we can scroll
                scroll_y = page.evaluate('window.scrollY')
                assert scroll_y > 0, f"{name}: Page not scrollable"
                print(f"  ✓ Scrolling works (height: {page_height}px)")
            else:
                print(f"  ✓ Page fits in viewport (height: {page_height}px)")
            
            # Test 5: Check fonts are consistent
            body_font = page.evaluate("""() => {
                const el = document.querySelector('main p');
                if (!el) return null;
                const style = window.getComputedStyle(el);
                return {
                    fontFamily: style.fontFamily,
                    fontSize: style.fontSize,
                    lineHeight: style.lineHeight
                };
            }""")
            
            assert body_font, f"{name}: Could not get font info"
            print(f"  ✓ Font: {body_font['fontFamily'][:30]}... / {body_font['fontSize']}")
            
            print()
        
        # Test 6: Verify footer consistency across all pages
        print("Checking footer consistency...")
        footers = []
        for name, url in pages:
            page.goto(url)
            page.wait_for_load_state('networkidle')
            footer_html = page.locator('footer').inner_html()
            footers.append((name, footer_html))
        
        # All footers should have same structure
        base_footer = footers[0][1]
        for name, footer_html in footers[1:]:
            # Normalize whitespace for comparison
            base_norm = ' '.join(base_footer.split())
            curr_norm = ' '.join(footer_html.split())
            assert base_norm == curr_norm, f"Footer mismatch: {name} vs {footers[0][0]}"
        
        print("  ✓ All footers identical\n")
        
        browser.close()
        print("✅ All tests passed!\n")

if __name__ == '__main__':
    test_static_pages()
