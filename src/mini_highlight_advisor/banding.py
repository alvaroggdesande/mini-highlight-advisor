from __future__ import annotations

import numpy as np

# Minimum normalized-light spread (0..1) each band needs to be honest. The light
# field is stretched so the whole mini spans ~[0,1]; a flat sub-region occupies a
# narrow slice, so its p5..p95 spread measures how much relief it actually holds.
# 0.12 keeps the whole-mini (spread ~1.0) at ~8 supportable bands — never capping
# the default 5 on the known-good primed fixture — while a spread of ~0.25 drops
# to 2 bands and a near-constant region collapses to 1.
_MIN_SPREAD_PER_BAND = 0.12


def relief_recommended_bands(light: np.ndarray, mask: np.ndarray, requested_n: int) -> int:
    """Max band count the region's relief honestly supports, in ``[1, requested_n]``.

    Rank banding always emits ``requested_n`` crisp bands even where the light is
    flat — manufactured precision. This measures the region's own tonal spread and
    caps the count so flat regions don't get highlight bands the sculpt can't show.
    """
    vals = light[mask]
    if vals.size == 0:
        return 1
    p5, p95 = np.percentile(vals, [5, 95])
    spread = float(p95 - p5)
    supported = int(spread / _MIN_SPREAD_PER_BAND)
    return max(1, min(requested_n, supported))


def band_light(light: np.ndarray, mask: np.ndarray, coverage: list[float]) -> np.ndarray:
    n = len(coverage)
    bands = np.full(light.shape, -1, dtype=np.int32)
    vals = light[mask]
    m = vals.size
    if m == 0:
        return bands
    # Assign bands by pixel RANK in luminance order (darkest -> lightest), cutting
    # at cumulative coverage. Rank-based (not value-threshold) banding so a flat or
    # low-variance region still splits into the requested proportions instead of
    # collapsing every tied pixel into one band. On well-varied luminance this is
    # identical to value quantiles, since rank order matches value order.
    order = np.argsort(vals, kind="stable")          # ascending: darkest first
    ranks = np.empty(m, dtype=np.int64)
    ranks[order] = np.arange(m, dtype=np.int64)
    edges = np.cumsum(coverage)[:-1] * m             # interior cut points, in ranks
    bands[mask] = np.digitize(ranks, edges).astype(np.int32)  # 0..n-1
    return bands


def band_tone(light: np.ndarray, mask: np.ndarray, coverage: list[float]) -> np.ndarray:
    """Continuous twin of ``band_light``: each pixel's place on the ramp, 0..n-1.

    Whole numbers sit at the middle of each band, so a renderer can blend between
    neighbouring paints instead of drawing a hard step. Pixels with equal light share
    one tone (mid-rank), so a flat patch stays one flat colour. Off-mask = 0.
    """
    tone = np.zeros(light.shape, dtype=np.float32)
    vals = light[mask]
    if vals.size == 0 or len(coverage) < 2:
        return tone
    _, inverse, counts = np.unique(vals, return_inverse=True, return_counts=True)
    mid_rank = (np.cumsum(counts) - counts / 2.0) / vals.size
    cuts = np.concatenate([[0.0], np.cumsum(coverage)])
    centres = (cuts[:-1] + cuts[1:]) / 2.0
    levels = np.interp(mid_rank, centres, np.arange(len(coverage)))
    tone[mask] = levels[inverse.reshape(-1)].astype(np.float32)
    return tone


def band_by_value(light: np.ndarray, mask: np.ndarray, n_bands: int) -> np.ndarray:
    """Bands by VALUE interval (not rank). -1 off-mask, 0 dark .. n_bands-1 light.

    Cuts the in-mask robust value span [p2, p98] into n_bands equal-width intervals
    and assigns each pixel by np.digitize on its VALUE. Flat zones collapse to one
    band; a thin feature keeps its own band regardless of area; there is no rank
    ordering, so no raster-order tie-break. Empty mask -> all -1; a constant field
    -> a single occupied band (band 0).
    """
    m = mask.astype(bool)
    bands = np.full(light.shape, -1, dtype=np.int32)
    vals = light[m]
    if vals.size == 0:
        return bands
    lo, hi = np.percentile(vals, [2, 98])
    if hi <= lo:
        bands[m] = 0
        return bands
    edges = lo + (hi - lo) * np.arange(1, n_bands, dtype=np.float64) / n_bands
    b = np.clip(np.digitize(vals, edges), 0, n_bands - 1).astype(np.int32)
    bands[m] = b
    return bands
