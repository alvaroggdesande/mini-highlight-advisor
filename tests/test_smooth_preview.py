import numpy as np

from mini_highlight_advisor.banding import band_tone
from mini_highlight_advisor.overlay import paint_regions
from mini_highlight_advisor.palette import PaintColor, default_coverage
from mini_highlight_advisor.pipeline import analyze_regions

PAL = [PaintColor("d", "#401010"), PaintColor("m", "#b02020"), PaintColor("l", "#f0a090")]


def _gradient(h=40, w=60):
    ramp = np.tile(np.linspace(20, 230, w).astype(np.uint8), (h, 1))
    return np.stack([ramp] * 3, axis=-1), np.full((h, w), 255, np.uint8)


def test_band_tone_rises_with_light_and_spans_the_ramp():
    light = np.tile(np.linspace(0, 1, 50, dtype=np.float32), (4, 1))
    mask = np.ones(light.shape, bool)
    tone = band_tone(light, mask, [0.5, 0.3, 0.2])
    assert (np.diff(tone[0]) >= 0).all()
    assert tone.min() == 0.0 and tone.max() == 2.0


def test_band_tone_gives_equal_light_equal_tone():
    # Ties must not be split by pixel order: a flat patch is one flat colour.
    mask = np.ones((6, 6), bool)
    tone = band_tone(np.full((6, 6), 0.4, np.float32), mask, [0.5, 0.5])
    assert np.unique(tone).size == 1


def test_band_tone_empty_mask_and_off_mask_are_zero():
    light = np.ones((3, 3), np.float32)
    assert not band_tone(light, np.zeros((3, 3), bool), [0.5, 0.5]).any()


def test_smooth_preview_blends_more_colours_than_the_layer_view():
    rgb, alpha = _gradient()
    res = analyze_regions(rgb, alpha, PAL, default_coverage(3), edges=False,
                          with_steps=False, smooth_preview=True)
    hard, smooth = paint_regions(rgb, res.plans), res.combined_rgb
    red_steps = lambda im: np.abs(np.diff(im[20, 5:-5, 0].astype(int))).max()
    assert smooth.shape == hard.shape and smooth.dtype == np.uint8
    assert red_steps(smooth) < red_steps(hard)


def test_smooth_flag_reaches_analyze_regions_and_defaults_off():
    rgb, alpha = _gradient()
    kw = dict(edges=False, with_steps=False)
    base = analyze_regions(rgb, alpha, PAL, default_coverage(3), **kw)
    smooth = analyze_regions(rgb, alpha, PAL, default_coverage(3), smooth_preview=True, **kw)
    np.testing.assert_array_equal(base.combined_rgb, paint_regions(rgb, base.plans))
    assert base.plans[0].tone is None      # no extra memory unless asked for
    np.testing.assert_array_equal(smooth.combined_rgb, paint_regions(rgb, smooth.plans, smooth=True))
