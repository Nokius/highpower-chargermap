// Auto-generated: Europe’s largest fast-charging CPOs by EVSE count (>=100 kW),
// most first — the CPO filter list shows these at the top as the "Top 20".
// Source of truth: tools/cpo-top20.json (ChargeViz treemap, 23 European
// countries as of 5 Dec 2026; the NOBIL networks eviny + kople added
// 2026-12-23, issue-074); this file lists the entries actually present
// in the dataset (InstaVolt is not in it); "Powerdot" is keyed "powerdot"
// (the normalized first-word key the curated list must carry, issue-125), "Eviny"
// is keyed "eviny" (the DE register’s pre-rebrand spelling "Bilkraft"
// is aliased to it, issue-075), and "Iberdrola | bp pulse" is keyed
// "charging" (the operator string the PT Mobi.e register uses for it —
// the 1 MW Emaús/Lisboa Norte site); the bare "iberdrola" PT operator is
// AC-only / ≤180 kW and below the 300 kW threshold.
window.CPO_TOP20 = ["tesla","enbw","powerdot","ionity","bp","allego","electra","shell","circle","totalenergies","e.on","izivia","fastned","q8","eviny","ewe","atlante","mer","plenitude","lidl","charging","recharge","kople"];
