# Share card Implementation Plan

**Goal:** download or share one picture with the bare photo, the plan and its paints.
**Architecture:** pure layout function -> canvas drawing -> Mantine dialog. Server only adds the crop.
**Tech Stack:** FastAPI, React, Zustand, Canvas 2D; no new dependencies.
**Spec:** `docs/superpowers/specs/2026-12-29-share-card-design.md`

## Review Focus
- Many regions with 7 layers: nothing drawn over the footer.
- Very tall or wide minis: both photos same size, inside their boxes.
- Empty or very long title. Photo gone after a server restart: message, no broken card.
- Cancelling the phone's share sheet is not an error.

### Task 1: crop reaches the browser
Files: `backend/main.py`, `backend/tests/test_first_result.py`, `web/src/api/types.ts`,
`web/src/store/projectStore.ts`, `web/src/hooks/useAnalyze.ts`, `web/src/components/PaintTab.tsx`.
Produces: `crop?: [y0, y1, x0, x1]` on `AnalyzeResponse`; `setPreview(png, token, crop?)`; `Angle.crop`.
- [ ] Test: crop size equals preview size and lies inside the photo. Implement. Commit.

### Task 2: layout and drawing
Files: `web/src/lib/shareCard.ts` + test.
Produces: `cardParts(book, t)`, `layoutCard({title, aspect, parts}, measure)`, `drawCard(canvas, input)`, `cardFileName(title)`.
- [ ] Tests: blank regions left out; hex for custom; no repeated code; list always above the footer;
  few regions larger than many; strips when crowded; hidden count. Implement. Commit.

### Task 3: dialog and button
Files: `web/src/components/ShareCardDialog.tsx` + test, `StudioPanel.tsx` + test, `en.json`, `es.json`.
- [ ] Tests: button disabled while analysing; Share only when supported; cancel is silent; failed photo
  shows a message. Implement. Check in a real browser, desktop and phone. Commit.
