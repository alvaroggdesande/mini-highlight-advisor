import numpy as np
import pytest

from mini_highlight_advisor.glow import Glow, apply_glow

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
