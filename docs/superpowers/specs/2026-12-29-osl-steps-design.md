# OSL painting steps (experimental)

**Status:** approved 2026-12-29. Builds on `2026-12-29-glow-design.md`.

One extra part, "OSL", at the end of Painting Steps, only when the angle has a light. Up to four steps:
the light itself (near-white), wide glaze (deeper colour), tighter glaze (the colour), bright spots (pale).

- Areas come from the same numbers as the preview; the last "after" picture IS the preview.
- A step with nothing to paint is left out (for example, the light sits outside the mini).
- Paints: nearest matte paint, from the brand the plan mostly uses; never the same paint twice.
- Dark paint beneath: the step says to put a light grey under the glaze.
- Texts say it is experimental and to skip what the light could not reach.
- `/api/analyze` returns `osl_token` when there is a light. Changing the light only reloads the OSL part.
- Also fixed: after a server restart the same token comes back, and the steps page stayed blank.

**Approaches:** a separate part (picked: OSL goes over the finished mini); extra steps inside every region
(rejected: long, and the light crosses regions); only text advice (rejected: the areas are the hard part).

The share card lists the OSL paints as its last part.

**Not now:** erasing blocked areas, number of coats. Decide after a real test piece.
