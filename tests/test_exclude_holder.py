import numpy as np

from mini_highlight_advisor.masking import crop_box, exclude_holder

CORK, PRIMER = (190, 150, 105), (95, 105, 125)


def _mini_on(color):
    rgb = np.zeros((100, 60, 3), np.uint8)
    mask = np.zeros((100, 60), bool)
    rgb[10:70, 15:45], mask[10:70, 15:45] = PRIMER, True
    rgb[70:100, 10:50], mask[70:100, 10:50] = color, True
    return rgb, mask


def test_cork_holder_is_removed_and_mini_kept():
    rgb, mask = _mini_on(CORK)
    out = exclude_holder(rgb, mask)
    assert out[12:66, 17:43].all()
    assert not out[76:, :].any()


def test_neutral_base_is_kept():
    rgb, mask = _mini_on(PRIMER)
    np.testing.assert_array_equal(exclude_holder(rgb, mask), mask)


def test_warm_patch_not_at_the_bottom_is_kept():
    rgb, mask = _mini_on(PRIMER)
    rgb[20:45, 18:42] = CORK
    np.testing.assert_array_equal(exclude_holder(rgb, mask), mask)


def test_mostly_warm_mini_is_left_alone():
    # A painted brown mini must never be deleted as if it were a holder.
    rgb, mask = _mini_on(CORK)
    rgb[mask] = CORK
    np.testing.assert_array_equal(exclude_holder(rgb, mask), mask)


def test_crop_box_pads_and_clips():
    m = np.zeros((100, 60), bool)
    m[40:60, 0:20] = True
    y0, y1, x0, x1 = crop_box(m, pad=0.1)
    assert (y0, y1, x0) == (38, 62, 0) and 20 <= x1 <= 24
    assert crop_box(np.zeros((5, 7), bool)) == (0, 5, 0, 7)


def test_crop_box_keeps_a_minimum_size_around_tiny_regions():
    m = np.zeros((200, 200), bool)
    m[100:104, 100:104] = True
    y0, y1, x0, x1 = crop_box(m, min_side=80)
    assert y1 - y0 >= 80 and x1 - x0 >= 80 and y0 <= 100 and y1 >= 104
