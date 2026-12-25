# Issue 137 — HDV/CPO focus centers on the chargers' real positions

> **GitHub:** #208
> **Status:** done (verified — no defect)
> **Area:** map view / focus, HDV
> **Date:** 2026-12-25

## Question

When a CPO focus is created (especially from the Heavy-duty CPO view),
does the map center on the chargers' actual positions — i.e. does the user
see the EVSE location, with no offset?

## Answer — verified, no defect

Measured against the live dataset with a scripted browser (Playwright,
`?debug` probe, fresh page per case, real checkbox click as the user
gesture):

| Focus | Rendered sites | Result |
|---|---|---|
| electrofleet (single site) | 1 | map center == site coords, **offset 0.0000 km** |
| nanuq (single site) | 1 | 0.0000 km |
| kempower (single site) | 1 | 0.0000 km |
| orlen (multi, PL/DE) | 69 | center on the bounding-box axis, inside the box |
| milence (multi, 8 countries) | 33 | exact box center |
| ionity (multi, wide) | 816 | exact box center |

No page errors in any run; screenshots at `/tmp/pwtest/hdv-center-*.png`.

The risky case is a **single-site operator**: it creates a zero-size
LatLngBounds. The focus path (`focusCpos` in `public/js/app.js`) handles it
correctly — `getBoundsZoom` on a point resolves, the below-zoom-6 clamp
flies to `bounds.getCenter()` (which *is* the site), landing exactly on it
at zoom 8.

**No code change to the focus logic was needed.**

## Change

`public/js/app.js`: the `?debug` QA probe gained a read-only `center()`
(reads `map.getCenter()` / `getZoom()`), so this kind of check is a
one-liner for future QA instead of reconstructing the view from tile
pane transforms.

## Note for future regression tests

The same check is trivially repeatable:
`window.__hpcm.center()` after focusing, compared to the focused CPO's
charger coordinates from `/api/chargers` (single site: exact equality;
multi: inside the lat/lng bounding box).
