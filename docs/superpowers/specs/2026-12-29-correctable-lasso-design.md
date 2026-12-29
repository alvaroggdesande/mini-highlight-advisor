# Correctable lasso: design

**Status:** approved 2026-12-29. Small change, web only.

## Why
Drawing a part is fiddly, especially on a phone, and a slip cannot be fixed: no
undo or erase while drawing, and a saved part can only be deleted and redrawn.
The rat ogre project needed 14 loops for 5 parts on one angle, two of them slips
of 2-3 points.

## Goal
Fix the bit that went wrong instead of starting again, on desktop or phone.

## Design
- Drawing a part opens a dialog like background removal (`CutoutDialog`).
  An edit button on each drawn part opens the same dialog on that part.
- Tools: **Loop** (draw around an area to add it; tiny accidental loops are
  ignored), **Brush** (add), **Erase**, **Move** (scroll when zoomed).
  Zoom 1x/2x/3x and a brush size slider.
- The part is tinted; other parts show as thin outlines.
- **Undo** (last 12 actions), **Start over** (back to how the dialog opened,
  itself undoable), **Cancel** (no change), **Save part** (disabled when empty).
- Editing keeps the part's id, name, paints, layer sizes, material and order.
- English and Spanish text.

## Constraints
- `rings` stays a union of filled polygons in image pixels. No change to the
  API, server or project format.
- An erased hole must survive saving, although a union of polygons has no holes:
  join the hole to the outer outline with a thin cut.
- Opening a part and saving without a change leaves its rings untouched.

## Approaches
1. **Temporary mask, traced back to rings on save (chosen).** Nothing changes
   outside the web app; an edited edge may shift very slightly.
2. Store each add/erase stroke. Exact, but changes project format and server.
3. Drag points on the outline. Fiddly on a phone, the problem being solved.

## Not included
Edge snapping, tap-to-select, pinch zoom, the Studio layout on phones.

## Found while building
On a phone the Studio was wider than the screen, which pushed the dialog's Save
button out of reach. The Studio now scrolls sideways inside itself on narrow
screens; stacking its columns is still separate work.
