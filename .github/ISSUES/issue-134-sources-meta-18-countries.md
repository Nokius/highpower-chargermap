> **GitHub:** #205
* Status: done — fixed 2026-12-25
* Area: `public/sources.html` (meta description)

# Issue 134 — sources.html meta description says 18 countries

## What

The `<meta name="description">` — the snippet search engines show — read
"…Zugangspunkte für **18** europäische Länder" while the page body and the
registry say 20 (AT BE CH CY DE DK ES FI FR GB GR IE LT MT NL NO PL PT SE TR).
Stale since the country set grew past 18; the Open Graph description was
already correct, so only search results (not social shares) were undercounted.

## Fix

One line: the meta description now says **20**. A repo-wide grep confirmed it
was the only remaining "18 countries" reference (the header tagline and
og:description were already current).
