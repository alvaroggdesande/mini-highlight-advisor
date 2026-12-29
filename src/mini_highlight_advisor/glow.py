"""One coloured light on a single photo, without real geometry.

An estimate, for the preview and its painting steps: shape is guessed from the mini's outline (inflated)
plus fine shading, and nothing knows what blocks the light. For measured normals see osl.py.
"""
from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

_TUNED_SIDE = 471.0     # mini height (px) the blur sizes were tuned on
_HEIGHT = 0.6           # light sits this far in front of the mini, as a share of its reach
_PAINT_BENEATH = 0.55   # glaze look: share of the paint beneath; the rest is glaze pigment
_GAIN = 8.0             # brightness of a full-strength light
_GAMMA = 2.2
_LUM = np.array([0.2126, 0.7152, 0.0722], np.float32)


@dataclass
class Glow:
    x: float            # pixels, in the frame of the pictures passed to apply_glow
    y: float
    rgb: np.ndarray     # (3,) 0-255
    strength: float     # 0..1
    reach: float        # share of the picture's height
    dark: float         # 0 = the rest keeps its brightness, 1 = black


def _linear(v) -> np.ndarray:
    return (np.asarray(v, np.float32) / 255.0) ** _GAMMA


def guess_normals(gray: np.ndarray, mask: np.ndarray) -> np.ndarray:
    """(H, W, 3) unit normals: x right, y UP, z toward the viewer (as in osl.py)."""
    k = max(gray.shape) / _TUNED_SIDE
    gray = gray.astype(np.float32)

    def blur(img, sigma):
        return cv2.GaussianBlur(img, (0, 0), max(sigma, 0.3))

    d = cv2.distanceTransform(mask.astype(np.uint8), cv2.DIST_L2, 5)
    d = np.minimum(d, max(gray.shape))      # OpenCV returns huge values when nothing is background
    r = max(float(d.max()), 1.0)
    form = blur(np.sqrt(np.clip(r * r - (r - d) ** 2, 0, None)), 5 * k)
    detail = blur(cv2.bilateralFilter(gray, 9, 28, 5), 1.6 * k) - blur(gray, 16 * k)
    # Sand and sculpted grain have no readable form: fade the detail there.
    grain = blur(np.abs(gray - blur(gray, 1.5 * k)), 8 * k)
    detail *= np.clip(1.5 - grain / 6, 0.15, 1)
    gy, gx = np.gradient(form * 0.8 + detail * 0.09 * k)
    n = np.dstack([-gx, gy, np.full_like(gx, 0.9)]).astype(np.float32)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def light_amount(normals: np.ndarray, mask: np.ndarray, glow: Glow) -> np.ndarray:
    """How much of the light each pixel catches: 0..strength, 0 off the mini."""
    h, w = mask.shape
    reach = max(glow.reach * h, 1.0)
    dx = (glow.x - np.arange(w, dtype=np.float32))[None, :]
    dy = (np.arange(h, dtype=np.float32) - glow.y)[:, None]
    z = _HEIGHT * reach
    dist2 = dx * dx + dy * dy
    facing = (normals[..., 0] * dx + normals[..., 1] * dy + normals[..., 2] * z) / np.sqrt(dist2 + z * z)
    facing = np.clip((facing + 0.15) / 1.15, 0, 1)       # soft edge instead of a hard shadow line
    falloff = np.clip(1 - np.sqrt(dist2) / (4 * reach), 0, 1) / (1 + dist2 / reach**2)
    return (glow.strength * facing * falloff * mask).astype(np.float32)


def _core(mask: np.ndarray, glow: Glow) -> np.ndarray:
    """The light source itself: 1 in the middle, 0 a little further out."""
    h, w = mask.shape
    dx = np.arange(w, dtype=np.float32)[None, :] - glow.x
    dy = np.arange(h, dtype=np.float32)[:, None] - glow.y
    return np.exp(-(dx * dx + dy * dy) / (0.026 * h) ** 2) * mask * min(1.0, 2 * glow.strength)


def _amount(rgb: np.ndarray, mask: np.ndarray, glow: Glow) -> np.ndarray:
    gray = cv2.cvtColor(np.ascontiguousarray(rgb), cv2.COLOR_RGB2GRAY)
    return light_amount(guess_normals(gray, mask), mask, glow)


def _render(preview: np.ndarray, glow: Glow, amount: np.ndarray, core: np.ndarray) -> np.ndarray:
    amount, core = amount[..., None], core[..., None]
    paint = _linear(preview)
    colour = _linear(glow.rgb)
    colour = colour / max(float(colour.max()), 1e-3)
    lum = (paint @ _LUM)[..., None]
    # Real light would be paint x light. A glaze also adds pigment of its own, so dark or
    # opposite-coloured paint still takes some of the glow colour.
    surface = _PAINT_BENEATH * paint + (1 - _PAINT_BENEATH) * (0.8 * lum + 0.06)
    out = paint * (1 - glow.dark) ** _GAMMA + surface * colour * amount * _GAIN
    out += 0.35 * np.clip(out.max(-1, keepdims=True) - 0.8, 0, 1)       # hottest spots go pale
    out = 255 * np.clip(out, 0, 1) ** (1 / _GAMMA)
    source = 0.3 * np.asarray(glow.rgb, np.float32) + 0.7 * 255
    return np.clip(out * (1 - core) + source * core, 0, 255).astype(np.uint8)


def apply_glow(preview: np.ndarray, rgb: np.ndarray, mask: np.ndarray, glow: Glow) -> np.ndarray:
    """The painted preview lit by the glow. All pictures share one frame; uint8 in and out."""
    return _render(preview, glow, _amount(rgb, mask, glow), _core(mask, glow))


@dataclass
class GlowStep:
    label: str
    zone: np.ndarray         # (H, W) bool: where to paint
    after: np.ndarray        # (H, W, 3) uint8: the mini once this step is done
    rgb: np.ndarray          # (3,) colour to paint with
    dark_beneath: bool       # mostly dark paint under it: a glaze alone would hardly show


# (label, share of the full light from which a pixel belongs to the step), wide to tight.
_GLAZES = (("OSL Wide Glaze", 0.06), ("OSL Tight Glaze", 0.2), ("OSL Bright Spots", 0.35))


def _raised(rgb: np.ndarray, zone: np.ndarray, k: float) -> np.ndarray:
    """The part of a zone that stands out in the photo: edges and bumps, about a third of it."""
    if not zone.any():
        return zone
    gray = cv2.cvtColor(np.ascontiguousarray(rgb), cv2.COLOR_RGB2GRAY).astype(np.float32)
    relief = cv2.GaussianBlur(gray, (0, 0), max(1.2 * k, 0.3)) - cv2.GaussianBlur(gray, (0, 0), 10 * k)
    return zone & (relief >= np.percentile(relief[zone], 65))


def _tidy(zone: np.ndarray, k: float) -> np.ndarray:
    """Drop specks nobody would paint."""
    zone = cv2.morphologyEx(zone.astype(np.uint8), cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    n, labels, stats, _ = cv2.connectedComponentsWithStats(zone, connectivity=8)
    keep = np.flatnonzero(stats[1:, cv2.CC_STAT_AREA] >= 25 * k * k) + 1
    return np.isin(labels, keep)


def glow_steps(preview: np.ndarray, rgb: np.ndarray, mask: np.ndarray, glow: Glow) -> list[GlowStep]:
    """How to paint the glow over the finished mini. The last `after` equals apply_glow()."""
    amount, core = _amount(rgb, mask, glow), _core(mask, glow)
    k = max(mask.shape) / _TUNED_SIDE
    share = cv2.GaussianBlur(amount / max(glow.strength, 1e-6), (0, 0), max(1.5 * k, 0.3))
    dark = _linear(preview) @ _LUM < 0.03
    colour = np.asarray(glow.rgb, np.float32)

    def paler(by):
        return colour + (255 - colour) * by

    light = (core > 0.4 * min(1.0, 2 * glow.strength)) & mask
    todo = []        # (label, zone, colour, cap on the light so far)
    if light.any():
        todo.append(("OSL Light", light, paler(0.9), 0.0))
    paints = (colour * 0.6, colour, paler(0.55))
    for i, (label, start) in enumerate(_GLAZES):
        zone = (share > start) & mask & ~light
        if label == "OSL Bright Spots":
            zone = _raised(rgb, zone, k)
        zone = _tidy(zone, k)
        if zone.any():
            cap = _GLAZES[i + 1][1] if i + 1 < len(_GLAZES) else np.inf
            todo.append((label, zone, paints[i], cap * glow.strength))

    steps = []
    for i, (label, zone, paint, cap) in enumerate(todo):
        lit = amount if i == len(todo) - 1 else np.minimum(amount, cap)
        steps.append(GlowStep(label, zone, _render(preview, glow, lit, core), paint,
                              label != "OSL Light" and float(dark[zone].mean()) > 0.3))
    return steps
