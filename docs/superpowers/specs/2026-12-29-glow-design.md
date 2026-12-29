# Glow (one coloured light) in the web app

**Status:** approved 2026-12-29, small version. Evidence: `2026-12-29-glow-test-and-next-steps.md`.

**Why:** see how a glowing eye, lamp or skull would look on your own mini. The app must stay simple
for everyone who does not use it.

**Approaches:** server (picked: shares the shape data, later painting steps can use the same numbers);
browser (instant sliders, but a second copy of the maths); a fourth Studio step (rejected: too
prominent).

**Design**
- One line, "+ Add glow", above "Save & share". It opens a dialog with the preview and the controls:
  on a phone the Studio preview is too far from the bottom of the page to tap and watch.
- Tap the picture to place the light. Colour (torch, plasma, gem or own), strength, reach, darken the rest.
- One light per angle, saved in the angle's settings. A new angle starts without one.
- Colour = painter's glaze: in linear light, 55% paint beneath + 45% glaze pigment, times the light colour.
- Shape is guessed from the outline and the shading. The dialog says it is an estimate.
- Glow changes the preview, the angle gallery and the share card. Painting steps are unchanged, and
  moving the light does not reload them.

**Not now:** painting steps for the glow (needs one real glazed test piece first), a second light, height.
