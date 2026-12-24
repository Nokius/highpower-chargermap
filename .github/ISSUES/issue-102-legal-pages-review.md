# Issue 102 — Legal pages review (Impressum / Datenschutz / Disclaimer)

> **GitHub:** #164 — mirrors this file (imported 2026-12-24).

Status: DONE — accuracy items 2+3+4 fixed (ca6b5c7). Item 6 (AI-bot-stopper): **kept** (maintainer decision 2026-12-24 — the hidden "UNAUTHORIZED SCRAPING … STRICTLY PROHIBITED" comment stays; it is a deterrent, not a legal clause, and no visitor sees it). Items 7/8 (optional polish) consciously deferred. §2 Hosting now names the provider (IONOS SE, Montabaur).

Review date: 2026-12-23. Scope: `public/impressum.html`,
`public/datenschutz.html`, `public/disclaimer.html`. Product:
HighPowerChargerMap (hpcm.nokius.net), a static map app. Operator: private
developer (Julius-Paul Jann, Potsdam). Stack facts the pages must match:
**no contact form, no analytics/tracking, no accounts, no user input**; the
only third parties loaded are **unpkg.com** (Leaflet JS/CSS, SRI-pinned) and
**tile.openstreetmap.org** (map tiles). Data itself comes from public national
registers (several CC-licensed).

## Fixed

1. **disclaimer.html §3 — foreign (Chinese) text in a German sentence.**
   "…hängt von vielen Faktoren ab, **包括但不限于:**" → "…ab, u. a.:". This was
   a clear language defect (non-German characters in the body copy). Fixed.

## Flagged — needs a decision (legal/copy, not mechanical)

2. **datenschutz.html §1 references a contact form that doesn't exist.**
   "…die Sie in ein **Kontaktformular** eingeben." The site has no contact
   form (only the Liberapay donate link and mailto). Misleading under GDPR
   Art. 13. Suggest: replace with the actual truth — "Diese Website hat kein
   Kontaktformular. Die automatische Erfassung technischer Daten (Server-Logs,
   s. o.) erfolgt beim Aufruf."

3. **datenschutz.html §2 Hosting — "unseren Kunden".**
   "…der Erfüllung unserer **Pflichten gegenüber unseren Kunden**…" There are
   no customers; this is template residue from a generic generator. Suggest
   dropping the clause or: "…im Interesse einer sicheren und schnellen
   Bereitstellung des Angebots."

4. **datenschutz.html — third-party disclosure missing/incomplete.**
   A Datenschutzerklärung should name the services a visitor actually loads.
   The page lists only generic "Hosting" + server logs. It should disclose:
   - **unpkg.com** — hosts the Leaflet map library (JavaScript/CSS) that runs
     in the browser.
   - **OpenStreetMap tile servers** (tile.openstreetmap.org) — the basemap
     tiles; a request to them carries IP + the tile coordinates.
   Add a short "Externe Dienste / Kartendarstellung" section naming both, with
   the basis (Art. 6 Abs. 1 lit. f DSGVO, legitimes Interesse an der
   Bereitstellung der Karte) and the data each sees. This is the highest-value
   accuracy fix after the contact-form one.

5. **datenschutz.html — boilerplate rights that barely apply.**
   "Widerruf Ihrer Einwilligung" and "Recht auf Datenübertragbarkeit" assume
   consent-based processing and large personal datasets. This site collects
   only server logs (no consent, no profile, no cookies/analytic). Keep the
   Beschwerderecht (fine), but the two others read as copy-paste. Suggest
   trimming or reframing to "Ihre Rechte (Auskunft, Berichtigung, Löschung,
   Einschränkung, Widerspruch)" with a note that most have little bite because
   only log data is stored.

## Flagged — tone/consistency (not strictly wrong)

6. **impressum.html + disclaimer.html carry "AI BOT STOPPER" comments.**
   Hidden HTML comments: "UNAUTHORIZED SCRAPING … STRICTLY PROHIBITED …
   Legal action may be taken." This sits oddly on a site whose *value* is
   aggregating **open, mostly CC-licensed public registers** and publishing
   them as open data — and a robots.txt / ToS would carry that weight better
   than an HTML comment that's invisible to users. Suggest removing the
   intimidation comments (or replacing with a single neutral "Data sources:
   see DATA_SOURCES.md; reuse under the listed licenses."). **STILL OPEN —
   owner decision: keep, soften to a neutral data-provenance note, or remove.**

7. **impressum.html §5 TMG heading + "Wir" plural.**
   The "Angaben gemäß § 5 TMG" heading and the "wir/unsere" voice are the
   classic old-template framing. The site post-dates TMG (now TDDDG for most
   of this), and the operator is a single person, so "wir" is slightly off.
   Low severity (widely used and legally fine), but tightening to "Angaben
   gemäß § 5 DDG" + singular voice would be cleaner. **Optional.**

8. **Legal-page footers link to the wrong pages.**
   All three legal pages have a footer with two links "Impressum" +
   "Datenschutz" — so the **Impressum page links to its own Impressum**
   (and there's no link to the Disclaimer from the legal-page footers, even
   though the Impressum body references it). The in-app footers (index.html,
   sources.html) use the same two-link pattern, so it's consistent, but on the
   legal pages a third "Disclaimer" link (or a "Zurück zur Karte") would be
   more useful. **Optional / minor.**

## What is correct (no action)

- Impressum: name + full postal address + email present — meets § 5 DDG/TMG
  for a non-commercial site. The "c/o HighPowerChargerMap" line is fine.
- Email is obfuscated (`[ät]`) — anti-spam, acceptable.
- Disclaimer §4/§5/§6/§7/§8 are sound, standard German limitation-of-liability
  and trademark/link boilerplate; the "≥ 300 kW DC" scope and the
   "no navigation aid / verify on site" framing match what the app actually is.
- Canonical URLs use the new `hpcm.nokius.net` domain (rebrand is consistent —
  no stale old-domain leftovers in the three pages).
- `lang="de"`, proper title/meta, version footer present on all three.

## Suggested order

2 + 3 + 4 (the accuracy items a reader/lawyer would actually catch) are **done**
(ca6b5c7). **Item 6 (AI-bot-stopper) is the remaining open decision.**
7/8 are optional polish — take them if already in the files.
