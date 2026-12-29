# Simpler Colours step

**Status:** approach A approved 2026-12-29. PR 1 of 2; PR 2 adds "colours from a picture" as one menu line.

**Why:** choosing colours showed every control of every layer at once, had three ways to start in two places,
and showed one region at a time.

- Steps 2 (scheme) and 3 (layers) become one step, "Colours".
- One row per region with its paints as big swatches. Tap a row: its layers. Tap a layer: paint, hex, blend, area, delete.
- "Get colours" holds every way to start: a main colour (all regions), shades of one colour or a saved recipe (one region).
- Undo sits beside it when there is something to undo, and now also covers "shades of one colour".
- Edge highlights fold into one line, next to OSL and "Save and share". Nothing is removed.
- Web sample: paints whose colour no longer matched the catalogue are replaced by the closest catalogue paint, so the look stays. The Streamlit sample project keeps the paints picked by hand.

**Approaches:** tidy first, then the picture (picked); add the picture to the crowded panel (rejected);
a separate page for pictures (rejected: one more place to look).

**Not now:** the regions table (surface, tone, finish), saved user projects with old paint colours.
