# Issue 020 — Report the swapped lat/long (Stadtwerke Kitzbühel) to the register owner

> **GitHub:** #79 — mirrors this file (imported 2026-12-24).

**Status:** OPEN — awaiting external response
**Type:** upstream data-quality report (outward)
**Severity:** low for us (already mitigated in-app by issue-019), **real for end users**
**Data owner:** E-Control (E-Control Austria GmbH) — operator of the national
Ladesäulenregister. `ladestellen.at` is the E-Control's web front, so the
report goes to the E-Control, not to a separate site owner.

## What's wrong (verified against the live export 2026-12-21)

The E-Control Ladesäulenregister export
(`ladestellen.at/api/point-data-export/xlsx`, 42,844 rows) lists **19 chargers
of one operator, Stadtwerke Kitzbühel (operator ID 978), with latitude and
longitude swapped.** The stored "latitude" is ~12.4° and the stored
"longitude" is ~47.4° — i.e. a point in **Saudi Arabia**. Those two numbers are
exactly Kitzbühel's real coordinates (47.44°N, 12.39°E) with the order
reversed, so this is a systematic **lat/long transposition**, not random noise.

All 19 affected EVSE IDs:

| EVSE ID | Name | (wrong) lat, lon | real place |
|---|---|---|---|
| AT*978*ERATHAUS / …ERATHAUS2 | Rathaus | 12.390069, 47.446146 | Kitzbühel city hall |
| AT*978*EEKAPSERKREISEL …4 | Parkplatz Kapserkreisel | 12.39829, 47.444056 | Kitzbühel |
| AT*978*EPARKPLATZIMGRIES …4 | Parkplatz im Gries | 12.39196, 47.447238 | Kitzbühel |
| AT*978*ESTADTWERKEKITZBUEHEL | Stadtwerke (Betriebsgebäude) | 12.399518, 47.441003 | Jochbergerstr. 36 |
| AT*978*EEPFARRAU / …2 | Parkplatz Pfarrau (WC) | 12.38287, 47.44934 | Schwarzseestr. 84 |
| AT*978*EESCHWARZSEE / …2 | Parkplatz Schwarzsee | 12.365984, 47.455756 | Am See 5a |
| AT*978*EESTARTUP …3 | Parkplatz Start up | 12.399765, 47.441494 | Schloßbergstr. |

Postal code + city on every row correctly say **6370 Kitzbühel** — only the
two coordinate columns are transposed.

## Why it matters (and what we've already done)

- One of the 19 (Kapserkreisel, 350 kW, DC) is the single point that made our
  map's `fitBounds` zoom out over the whole world (issue-019). We mitigate it
  in-app with a per-country plausibility box that drops coordinates outside
  the owning country, so our map is fine now.
- But the underlying register is still wrong, so **every other consumer** of
  the Ladesäulenregister (nav apps, other maps, the official site) shows these
  19 chargers in Saudi Arabia. Reporting it fixes it at the source for everyone.

## Contact route

- [ ] **Primary: contact form on e-control.at / ladestellen.at** — the form is
      currently **broken** (checked 2026-12-21), so this is likely to fail.
- [ ] **Fallback: email `office@e-control.at`** (published on the E-Control
      contact page) with the ready-to-send text below. Attach a small screenshot
      if reachable via the form.
- [ ] Optionally copy Stadtwerke Kitzbühel's own customer contact if we can
      confirm the operator is the source of the bad import.

## Ready-to-send report (German — paste into the form or email)

> **Betreff:** Koordinaten vertauscht (Breiten-/Längengrad) bei 19 Ladepunkten
> der Stadtwerke Kitzbühel — Ladepunkte erscheinen in Saudi-Arabien
>
> Sehr geehrte Damen und Herren,
>
> im Ladesäulenregister (Export über ladestellen.at, Stand 21.12.2026) sind
> bei genau einem Netzbetreiber, den **Stadtwerken Kitzbühel (Betreiber-ID
> 978)**, bei **19 Ladepunkten die Breitengrad- und Längengradwerte
> vertauscht** (transponiert). Im Export steht z. B. bei „Parkplatz
> Kapserkreisel" (EVSE-ID `AT*978*EEKAPSERKREISEL`) „Breitengrad 12.39829,
> Längengrad 47.444056". Diese zwei Zahlen entsprechen exakt den wahren
> Koordinaten von Kitzbühel (47.44° N, 12.39° O) in umgekehrter Reihenfolge —
> der angegebene Punkt liegt dadurch in Saudi-Arabien.
>
> Betroffen sind u. a. (Postleitzahl/Ort ist in allen Zeilen korrekt mit
> „6370 Kitzbühel" angegeben, nur die beiden Koordinaten-Spalten sind falsch):
> Rathaus, Parkplatz Kapserkreisel, Parkplatz im Gries, Parkplatz Pfarrau
> (WC-Anlage), Parkplatz Schwarzsee, Parkplatz Start up sowie das
> Betriebsgebäude der Stadtwerke.
>
> Betroffene EVSE-IDs: AT*978*ERATHAUS (+2), AT*978*EEKAPSERKREISEL (+2/+3/+4),
> AT*978*EPARKPLATZIMGRIES (+2/+3/+4), AT*978*ESTADTWERKEKITZBUEHEL,
> AT*978*EEPFARRAU (+2), AT*978*EESCHWARZSEE (+2), AT*978*EESTARTUP (+1/+2/+3).
>
> Da die Daten maschinell übernommen und von vielen Karten- und Navigations-
> Anwendungen genutzt werden, würden wir bitten, die Koordinaten dieser 19
> Ladepunkte korrigieren zu lassen (Breiten- und Längengrad tauschen) bzw.
> die Quelle bei den Stadtwerken Kitzbühel prüfen zu lassen.
>
> Wir betreiben eine Open-Source-Karte (HighPowerMap) auf Basis des Registers
> und haben die Meldung freundlicherweise übergeben.
>
> Mit freundlichen Grüßen
> [Name], HighPowerMap

**After sending:** record the date + channel + any reference number here, and
close this issue once the export shows corrected coordinates (re-pull
`/api/point-data-export/xlsx` and confirm the 19 rows no longer read ~12.4 /
~47.4).

## Acceptance

- [x] Root cause identified and evidenced (lat/long transposition, 19 rows,
      operator 978, verified against the live export).
- [x] In-app mitigation shipped (issue-019 plausibility box) so this no
      longer affects our map.
- [ ] Report delivered to the E-Control (form or `office@e-control.at`); date
      and reference recorded above.
- [ ] Follow-up: a later export shows the 19 coordinates corrected; issue
      closed.
