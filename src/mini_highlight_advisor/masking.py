from __future__ import annotations

import cv2
import numpy as np
from PIL import Image, ImageOps


def _largest_blob(binary: np.ndarray) -> np.ndarray:
    n, labels, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
    if n > 1:
        biggest = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        binary = np.where(labels == biggest, 255, 0).astype(np.uint8)
    binary = cv2.morphologyEx(binary, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    return binary > 0


_MIN_PART_FRAC = 0.05   # detached parts smaller than this (vs the biggest) are scraps


def mask_from_alpha(alpha: np.ndarray, thresh: int = 128) -> np.ndarray:
    """Opaque pixels, minus specks. Sizeable detached parts stay: a banner whose thin
    pole broke, or a part the user brushed back in, is still the mini."""
    binary = (alpha > thresh).astype(np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(binary, connectivity=8)
    if n > 1:
        areas = stats[1:, cv2.CC_STAT_AREA]
        keep = 1 + np.flatnonzero(areas >= _MIN_PART_FRAC * areas.max())
        binary = np.isin(labels, keep).astype(np.uint8)
    return cv2.morphologyEx(binary, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)) > 0


def mask_from_grabcut(rgb: np.ndarray, iters: int = 5, border: int = 8) -> np.ndarray:
    """Classical foreground cutout for photos without an alpha channel.

    GrabCut seeded with a border-inset rectangle: everything inside the rect is
    "probable foreground", the thin border is "definite background". Assumes the
    mini is roughly centred and fills most of the frame (what the input-check
    panel nudges users toward). Zero model download — replaces the old depth
    fallback. Bg-removed PNGs remain the fast path via the alpha branch.
    """
    h, w = rgb.shape[:2]
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    gc = np.zeros((h, w), dtype=np.uint8)
    bgd = np.zeros((1, 65), dtype=np.float64)
    fgd = np.zeros((1, 65), dtype=np.float64)
    b = min(border, max(0, min(h, w) // 2 - 1))
    rect = (b, b, max(1, w - 2 * b), max(1, h - 2 * b))
    cv2.grabCut(bgr, gc, rect, bgd, fgd, iters, cv2.GC_INIT_WITH_RECT)
    fg = np.isin(gc, (cv2.GC_FGD, cv2.GC_PR_FGD)).astype(np.uint8) * 255
    return _largest_blob(fg)


_HOLDER_WARMTH = 12.0     # Lab b* above the mini's own tone => cork / wood / skin
_HOLDER_MIN_FRAC = 0.03   # ignore smaller warm patches
_HOLDER_MAX_FRAC = 0.6    # more than this is the subject itself, not a holder


def exclude_holder(rgb: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """Drop a cork/wood painting holder from a primed mini's mask.

    Primer is neutral or bluish and a cork is clearly warm, so a large warm blob that
    reaches the bottom of the mask is the holder. Left in, it uses up the layer budget
    (it was 24%+ of the mask on real photos). Returns the mask unchanged when unsure.
    """
    total = int(mask.sum())
    if total == 0:
        return mask
    b = cv2.cvtColor(rgb.astype(np.float32) / 255.0, cv2.COLOR_RGB2LAB)[..., 2]
    b = cv2.GaussianBlur(b, (0, 0), 2)
    top = mask.copy()
    ys = np.where(mask.any(axis=1))[0]
    y0, y1 = int(ys[0]), int(ys[-1])
    top[(y0 + y1) // 2:] = False            # the mini's own tone: upper half only
    ref = float(np.median(b[top])) if top.any() else 0.0
    if ref > _HOLDER_WARMTH:
        return mask                          # warm (painted) subject: can't tell apart
    warm = ((b > ref + _HOLDER_WARMTH) & mask).astype(np.uint8)
    warm = cv2.morphologyEx(warm, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    n, labels, stats, _ = cv2.connectedComponentsWithStats(warm, connectivity=8)
    holder = np.zeros(mask.shape, bool)
    for i in range(1, n):
        bottom = stats[i, cv2.CC_STAT_TOP] + stats[i, cv2.CC_STAT_HEIGHT] - 1
        if stats[i, cv2.CC_STAT_AREA] >= _HOLDER_MIN_FRAC * total and bottom >= y1 - 3:
            holder |= labels == i
    if not holder.any() or (holder & mask).sum() > _HOLDER_MAX_FRAC * total:
        return mask
    # Grow by the blur radius so no warm fringe is left, then drop loose scraps.
    holder = cv2.dilate(holder.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    return _largest_blob((mask & ~holder).astype(np.uint8) * 255) & mask


def crop_box(mask: np.ndarray, pad: float = 0.06, min_side: int = 0) -> tuple[int, int, int, int]:
    """(y0, y1, x0, x1) around the mask plus padding, clipped to the frame."""
    h, w = mask.shape
    if not mask.any():
        return 0, h, 0, w
    ys, xs = np.where(mask.any(axis=1))[0], np.where(mask.any(axis=0))[0]

    def span(lo: int, hi: int, size: int) -> tuple[int, int]:
        extra = max(round((hi - lo) * pad), -(-(min_side - (hi - lo)) // 2), 0)
        a, b = lo - extra, hi + extra
        if a < 0:
            a, b = 0, max(b, min(min_side, size))
        if b > size:
            a, b = min(a, max(0, size - min_side)), size
        return max(0, a), min(size, b)

    y0, y1 = span(int(ys[0]), int(ys[-1]) + 1, h)
    x0, x1 = span(int(xs[0]), int(xs[-1]) + 1, w)
    return y0, y1, x0, x1


def load_image(path: str, max_side: int = 768) -> tuple[np.ndarray, np.ndarray | None]:
    im = Image.open(path)
    has_alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
    # Decode JPEGs at reduced scale (no-op for PNG) and shrink BEFORE converting
    # mode, so a 12 MP phone photo never materialises full-res in RAM.
    im.draft("RGB", (max_side, max_side))
    im = ImageOps.exif_transpose(im)  # honour phone orientation
    im.thumbnail((max_side, max_side))
    if has_alpha:
        rgba = im.convert("RGBA")
        arr = np.asarray(rgba)
        alpha = arr[..., 3].copy()
        bg = Image.new("RGBA", rgba.size, (0, 0, 0, 255))
        rgb = np.asarray(Image.alpha_composite(bg, rgba).convert("RGB"))
        return rgb, alpha
    return np.asarray(im.convert("RGB")), None


def compute_mask(rgb: np.ndarray, alpha: np.ndarray | None, alpha_thresh: int = 128) -> np.ndarray:
    if alpha is not None:
        return mask_from_alpha(alpha, alpha_thresh)
    return mask_from_grabcut(rgb)
