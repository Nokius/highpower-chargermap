# Issue 062 — "Iberdrola | bp pulse" in the Top 20: present in PT data, but sub-threshold

**Area:** CPO list / Top 20 / dataset scope
**Status:** OPEN (informational — no code change until the scope question is decided)
**Reported by:** user (2026-12-23)

## Question

The ChargeViz source list (issue-060) has a row "Iberdrola | bp pulse"
(2.1K EVSEs ≥100 kW, #21). We do **not** show it in the Top 20. Is that a
bug, or is the data legitimately missing?

## Investigation (2026-12-23)

1. **"bp pulse" itself IS in the Top 20** — at #5, keyed `bp`
   (596 stations: 562 DE incl. all "Aral Pulse", 27 FR, 5 NL, 2 AT).
   The gist footnote "bp pulse includes Aral pulse" matches: the German
   Aral Pulse stations are folded into the same `bp` key.
2. **The separate "Iberdrola | bp pulse" row is not represented by any
   data we have.** Spain (Iberdrola's home market) is uncovered — the
   ES register home (mityec.gob.es / RITE) is dead and datos.gob.es
   serves 0 bytes (see future-sources.md); we hold 0 ES chargers.
3. **We DO have Iberdrola in PT** — but it cannot meet the dataset rule:
   - Mobi.e (the PT register) lists **197 "IBERDROLA" stations**;
   - 176 are AC-only (Mennekes) — excluded by the DC rule;
   - the 21 with a DC socket top out at **180 kW** (strongest five:
     160, 160, 180, 180, 180);
   - **0 reach the 300 kW dataset threshold** → correctly excluded, and
     the served dataset contains zero Iberdrola chargers (verified).
   - Even at the gist's ≥100 kW threshold PT would yield only 8.
4. The PT register's separate operator **"Charging Together"** (the one
   behind our 1,000 kW PT sites) is a distinct operator in the source;
   merging it into "Iberdrola | bp pulse" would be a guess — not done.

## Why no code change

The Top 20 lists operators **by our data** (DC, ≥300 kW). An `iberdrola`
entry maps to a key with 0 qualifying chargers, so the generator drops
it — same mechanism as the absent UK operators. Adding it would create an
empty list row. The gist row is a different scope (≥100 kW, Spain-heavy,
one corporate entity) than what the PT data represents.

## When this becomes actionable

- **A Spain (ES) provider lands** — Iberdrola ES has the 300 kW+ DC
  network; the `iberdrola` entry in `tools/cpo-top20.json` would then
  activate automatically (no list change needed).
- **Iberdrola PT deploys ≥300 kW DC** — same automatic activation.
- **Scope decision:** if the product wants "present but below threshold"
  operators shown, the 300 kW / DC dataset rule would need an explicit
  relaxation (affects the whole dataset, not just the list) — requires an
  explicit go-ahead.

## Files

- `tools/cpo-top20.json` — keeps the `iberdrola` entry (activates on
  data).
- `app/providers/pt-mobie.js` — correctly excludes the sub-threshold
  DC sockets (no change).
- `tools/research/future-sources.md` — the ES coverage gap.
