import numpy as np
import pytest

from mini_highlight_advisor.glow import Glow, apply_glow, glow_steps

GREEN = np.array([60, 255, 70], np.float32)


def _ball(paint=(150, 150, 150)):
    yy, xx = np.mgrid[0:200, 0:200]
    mask = np.hypot(xx - 100, yy - 100) < 70
    gray = np.where(mask, 120, 0).astype(np.uint8)
    preview = np.full((200, 200, 3), 20, np.uint8)
    preview[mask] = paint
    return preview, np.dstack([gray] * 3), mask


def _glow(**kw):
    return Glow(**{**dict(x=100, y=190, rgb=GREEN, strength=0.6, reach=0.3, dark=0.5), **kw})


def test_background_is_darkened_but_never_tinted():
    out = apply_glow(*_ball(), _glow())
    off = out[~_ball()[2]].astype(int)
    assert (off.max(axis=1) == off.min(axis=1)).all() and off.max() < 20


def test_light_from_below_hits_the_underside_and_fades_away():
    out = apply_glow(*_ball(), _glow())[..., 1].astype(int)
    assert out[160, 100] > out[100, 100] > out[45, 100]


def test_surface_facing_the_light_catches_more_than_one_facing_away():
    # Both points are 40 px from the light; one faces it, the other is over the ball's far side.
    out = apply_glow(*_ball(), _glow(x=200, y=100, reach=0.6))[..., 1].astype(int)
    left = apply_glow(*_ball(), _glow(x=0, y=100, reach=0.6))[..., 1].astype(int)
    assert out[100, 160] > left[100, 160]


def test_paint_beneath_tints_the_glow():
    at = (165, 100)
    red = apply_glow(*_ball((90, 30, 36)), _glow())[at].astype(int)
    skin = apply_glow(*_ball((196, 141, 130)), _glow())[at].astype(int)
    grey = apply_glow(*_ball((52, 52, 52)), _glow())[at].astype(int)
    assert red[1] > red[0]                     # the glow shows on dark red
    assert red[0] - red[2] > grey[0] - grey[2]  # and some red still shows through
    assert skin[1] > red[1]                    # light paint glows more than dark paint


def test_zero_strength_only_darkens():
    preview, rgb, mask = _ball()
    out = apply_glow(preview, rgb, mask, _glow(strength=0, dark=0))
    assert np.abs(out.astype(int) - preview).max() <= 1
    assert apply_glow(preview, rgb, mask, _glow(strength=0, dark=0.8))[mask].max() < 60


@pytest.mark.parametrize("x,y", [(-500, 40), (100, 5000), (0, 0)])
def test_light_outside_the_picture_is_fine(x, y):
    out = apply_glow(*_ball(), _glow(x=x, y=y))
    assert out.shape == (200, 200, 3) and out.dtype == np.uint8


@pytest.mark.filterwarnings("error")
@pytest.mark.parametrize("fill", [False, True])
def test_mini_missing_or_filling_the_whole_picture_is_fine(fill):
    preview = np.full((200, 200, 3), 120, np.uint8)
    out = apply_glow(preview, preview, np.full((200, 200), fill), _glow(y=100))[..., 1].astype(int)
    assert (out[100, 100] > out[0, 0]) == fill


def test_steps_go_from_the_light_to_wide_to_tight_and_end_at_the_preview():
    ball, glow = _ball(), _glow(y=150)
    steps = glow_steps(*ball, glow)
    assert [s.label for s in steps] == ["OSL Light", "OSL Wide Glaze", "OSL Tight Glaze", "OSL Bright Spots"]
    light, wide, tight, bright = (s.zone for s in steps)
    assert light[150, 100] and not (light & wide).any()
    assert wide.sum() > tight.sum() > bright.sum() > 0
    assert (bright <= tight).all() and (tight <= wide).all()
    assert not (wide & ~ball[2]).any()
    assert np.array_equal(steps[-1].after, apply_glow(*ball, glow))
    brightness = [int(s.after.astype(int).sum()) for s in steps]
    assert brightness == sorted(brightness)


def test_steps_with_nothing_to_paint_are_left_out():
    assert "OSL Light" not in [s.label for s in glow_steps(*_ball(), _glow(y=199))]
    assert glow_steps(*_ball(), _glow(x=-5000)) == []


def test_steps_say_when_the_paint_beneath_is_dark():
    dark = glow_steps(*_ball((30, 28, 26)), _glow(y=150))
    pale = glow_steps(*_ball((196, 141, 130)), _glow(y=150))
    assert [s.dark_beneath for s in dark] == [False, True, True, True]
    assert not any(s.dark_beneath for s in pale)
