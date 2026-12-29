# Correctable Lasso Implementation Plan

**Goal:** Fix a slip in a region instead of redrawing it.
**Architecture:** The brush editor inside `CutoutDialog` becomes a shared `MaskEditor`. `RegionDialog` uses it on a temporary mask and traces the mask back to `rings` on save.
**Tech Stack:** React 19, Mantine 7, Zustand, vitest. **Spec:** `docs/superpowers/specs/2026-12-29-correctable-lasso-design.md`
**Execution:** native, in one session.

## Global Constraints
- `rings` stays a union of polygons in image pixels; API, server and project format unchanged.
- Undo keeps 12 actions. Zoom 1x/2x/3x. English and Spanish text.
- UI copy says "region", as the rest of the app does.

## Review Focus
- Opening a region and saving with no change: rings stay identical (Task 3).
- Erasing a hole: it survives save and reopening (Task 1, server side too).
- Erasing everything: Save is disabled (Task 3).
- A second finger on a phone: does not draw (Task 2).
- Two blobs touching only at a corner: neither is lost (Task 1).

### Task 1: mask to rings
Files: create `web/src/lib/regionMask.ts` + test; modify `web/src/lib/geometry.ts`, `tests/test_regions.py`.
- [x] Tests: square, hole, two blobs, corner touch, speck, empty; Pillow keeps the hole.
- [x] `maskToRings(filled: Uint8Array, w: number, h: number): Pt[][]`: trace pixel edges, simplify, join each hole to its outer ring with a zero-width cut.
- [x] `isTinyLoop(loop: Pt[], w: number, h: number): boolean`.
- [x] Canvas helpers `ringsToMask`, `canvasToRings`, `fillLoop`.
- [x] `decimate` measures distance to the point when both endpoints coincide.

### Task 2: shared MaskEditor
Files: create `web/src/components/MaskEditor.tsx` + test; modify `CutoutDialog.tsx` (its tests stay unchanged).
- [x] Tools loop/keep/erase/move, zoom, brush size, undo, start over; primary pointer only.

### Task 3: RegionDialog and wiring
Files: create `RegionDialog.tsx` + test; modify `RegionTable.tsx`, `projectStore.ts`, locales; delete `ManagePanel`, `RegionCanvas` and the then-unused konva packages.
- [x] Store action `setRegionRings(id: string, rings: number[][][]): void`; changes nothing else.
- [x] Edit button per drawn region; "Draw a region" opens the same dialog.

### Task 4: verify
- [x] vitest, `npm run build`, lint, pytest regions; real browser at phone and desktop size.
