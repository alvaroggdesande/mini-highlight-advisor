# Shareable card

**Status:** approved 2026-12-29 (layout A).

**Why:** painters see what the app does from one picture, and can copy the recipe. Supports
`docs/sharing-and-presentation.md`.

**Approaches:** (A, picked) bare and painted side by side with every paint named; (B) one large
painted picture with colour strips: more impact, but hides part of the mini and looks soft.
Drawn in the browser, not on the server: no load on the 512 MB host, nothing stored.

**Design**
- "Share card" button under the preview -> dialog with an editable title, the card, Download, and
  Share where the device can share files. Disabled while the preview is updating.
- 1080 x 1350 PNG: title, bare + plan photos, paints per visible region, footer with app name and link.
- Text grows when there are few regions. If names do not fit, colour strips; if strips do not fit,
  the last cell says how many regions are missing.
- Paint line = swatch, name, code. Custom colour = its hex. Code omitted when it repeats the name (Citadel).
- The whole-mini part is called by its surface ("Skin") when one is set, else "Whole mini".
- `/api/analyze` also returns `crop` `[y0, y1, x0, x1]` so the bare photo is cut like the preview.

**Not now:** other styles, several angles per card, posting to social networks.
