# Issue 106 — English UI (feature, deferred)

> **GitHub:** #168 — mirrors this file (imported 2026-12-24).

**Status:** deferred (planned; not scheduled)
**Priority:** low-medium (feature; the map itself is mostly language-neutral)
**Tracked:** open — candidate for v0.8.x

## What it is

English interface for the map app. The current UI is German (header
"Netzstatus", "Stärkste Ladepunkte", "Filter zurücksetzen", source page
"Datengrundlagen", "Datenschutzerklärung", etc.). A German EV driver is the
primary user, but international drivers (the people who actually need a
high-power map while roaming) would benefit.

## Why deferred

1. **Not a defect** — nothing is broken or wrong in German.
2. **Scope question the user should settle**: (a) full German/English
   toggle with a language switcher, (b) English-only, (c) bilingual labels
   stacked. Each has different cost and different UX implications.
3. **Strings are currently inline in HTML** (index.html, sources.html,
   static pages) — a real i18n pass means extracting them into a
   `data-i18n` attribute pass or a small dictionary, plus the generated
   content (cpo names stay as-is; source names stay as-is; only UI chrome
   translates).
4. Legal pages (impressum/datenschutz/disclaimer) are German legal texts —
   English *translations* of legal pages raise questions the owner must
   answer (are they the legally binding versions?).

## What a later pass needs

- decision: toggle vs. switch vs. bilingual-stacked
- string extraction from index.html / sources.html / static page chrome
- a `lang` toggle persisted in localStorage (one small value; datenschutz
  already covers local storage honestly — verify the §6 wording still holds)
- `<html lang>` switch + meta description per language (SEO note: one
  canonical URL, lang attribute per render)
- scope the legal pages explicitly out of the first pass

## Linked

issue-088 (rebrand — SEO/canonical work), issue-102 (legal pages),
issue-087 (coverage strings test — generated strings must stay in sync
per language)
