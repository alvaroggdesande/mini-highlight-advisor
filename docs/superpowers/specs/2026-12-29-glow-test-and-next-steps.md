# Glow (OSL) from one photo: test results and next steps

**Date:** 2026-12-29. **Status:** findings and proposals. Nothing here is approved or built.

## What exists today
- `src/mini_highlight_advisor/osl.py` and `pipeline.apply_osl`: glow from a real normal map,
  with glazing steps. Only the Streamlit app uses it (PS mode, Glow tab).
- The web app has no glow; `backend/main.py` skips `osl` steps on purpose.
- The multi-photo route (`tools/ps_tool.py`, several photos with a moved light -> `normal.png`)
  is still in the repo. It needs its own torch environment and a 445 MB model, so it cannot run on
  the free 512 MB host. Not re-run on 2026-12-29.

## The test
Three rat ogre photos, no normal map. Shape was guessed from the silhouette (inflated) plus fine
brightness changes, then fed to the usual facing x distance formula. Pictures and throwaway
scripts: `2026-12-29-glow-test/`.

| Light | Result |
|---|---|
| Skull on the base | Convincing: undersides of legs, cloth and claws light up, back stays dark |
| Eye lens | Weak: hides mask detail, spills onto the thigh |
| Lamp on the back | Not convincing: flat, hard-edged patch (round 1 kept more detail) |

Why: the guess knows the outline but not which part is in front of which. A light on the body
depends on exactly that. Single-photo AI normals were tested earlier and failed (median 43-52
degrees error against the multi-photo normals).

## Competitor (tangibleday.com/where-to-highlight-miniatures, read 2026-12-29)
One photo, in the browser. Controls: drag the light or use Zenithal / Left / Right / Below-OSL
presets, light intensity, light spread, painting map, PNG export. No glow colour mentioned. The page
calls it a "surface-aware estimate" and says "A single photograph contains no hidden geometry" and
"Treat the preview as a sketch". It does not name its method. They also have a separate OSL tool page,
not read.

## Proposal A: glow in the web app
- Controls: position (tap the photo), colour, strength, reach, height in front of the mini, and how
  dark the rest gets.
- Label it as a sketch; it works best for lights on or near the base.
- Core: a shape-guess function that feeds the existing `osl_field`, `osl_bands` and glaze steps.
- Backend: optional glow settings on analyze and steps. Web: a Glow section, saved with the project.
- Optional later: import a `normal.png` from the multi-photo tool for accurate glow anywhere.

## Proposal B: shareable card
One downloadable picture: bare photo, painted preview, paint names with swatches, app link.
Supports the sharing plan in `docs/sharing-and-presentation.md`.

## Suggested order
Card, then glow, then the progress check on a half-painted photo (test first).

## Update, rounds 3 and 4 (supersedes the table and Proposal A's control list above)
- **Round 3:** lighting the painted surface instead of laying colour over it fixes most of the eye and
  lamp problem (`round3_cases.png`). Still an estimate: nothing knows what blocks the light.
- **Controls** (`round3_controls.png`): position, colour, strength, reach, darken the rest. Height
  changed very little, so fix it.
- **Colour** (`round4_colour.png`): rounds 1-3 add the glow colour and only use how *light* the paint
  beneath is, not its hue. That is not how light works. Compared with
  - real coloured light: paint colour x light colour, in linear light. Green on dark red goes dull brown.
  - painter's glaze: partly the paint beneath, partly the glaze pigment. Green on dark red goes dark green.
  Proposed: the glaze version, since it shows what the painter will get. The mix (55/45) is a guess,
  not checked against real paint.
- **Before building the paint steps:** compare with one real glazed test piece.
- **Keep the app simple:** glow must not be a numbered Studio step; one small "Add glow" line at most.

The scripts read `coloured.png`, a coloured preview of angle_05 placed on the full photo frame; it is
not included.
