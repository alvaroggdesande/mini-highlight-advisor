# Colours from a picture

**Status:** approved 2026-12-29 (approach A, PR 2 of 2). Idea from Split Pigment's "Colour card maker".

- One line in the "Get colours" menu. The picture stays in the browser; only the chosen colour is sent.
- The app shows up to 6 main colours. Tap one, or tap the picture itself, to use it for the open region.
- Tap another region below to colour that one next: the picture stays open.
- The colour becomes dark-to-light layers of real paints, the same way "From a main colour" does. Undo works.
- Finding colours: light and dark versions of one colour count as one, and small strong colours (glowing eyes)
  get a better chance than their size gives them. Nothing smaller than about 1 pixel in 500 counts.

**Rejected:** colouring every region at once from the picture (the app cannot know what is the cloak);
a separate page (one more place to look).
