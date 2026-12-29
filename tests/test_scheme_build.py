from mini_highlight_advisor import scheme_build as sb
from mini_highlight_advisor.scheme_gen import RegionColorSpec
from mini_highlight_advisor.palette import PaintColor
from mini_highlight_advisor.schemes import Scheme


def _owned():
    return [
        PaintColor("Black", "#101010", "V", "MC", code="A1"),
        PaintColor("Grey",  "#808080", "V", "MC", code="A2"),
        PaintColor("White", "#f0f0f0", "V", "MC", code="A3"),
    ]


def _catalog():
    return _owned() + [PaintColor("Deep Red", "#c02030", "V", "MC", code="C9")]


def test_in_collection_target_resolves_to_owned_paint():
    pal = sb.map_ramp_to_palette(["#808080"], _owned(), _catalog(), owned_only=False)
    assert pal[0].code == "A2"


def test_unreachable_falls_back_to_catalogue_when_not_owned_only():
    # red is not in the owned greys, but is in the catalogue
    pal = sb.map_ramp_to_palette(["#c02030"], _owned(), _catalog(), owned_only=False)
    assert pal[0].hex.lower() == "#c02030" or pal[0].code == "C9"


def test_owned_only_never_leaves_collection():
    owned = _owned()
    pal = sb.map_ramp_to_palette(["#c02030"], owned, _catalog(), owned_only=True)
    assert pal[0] in owned


def test_build_scheme_returns_scheme_with_region_keys_and_band_lengths():
    specs = [
        RegionColorSpec("Cloak", "cloak", None, 5),
        RegionColorSpec("Skin", "skin", "tan", 4),
    ]
    scheme = sb.build_scheme("Auto", specs, "Cloak", "#c02030", "neutral",
                             "complementary", _owned(), _catalog(), owned_only=False)
    assert isinstance(scheme, Scheme)
    assert set(scheme.palettes) == {"Cloak", "Skin"}
    assert len(scheme.palettes["Cloak"]) == 5
    assert len(scheme.palettes["Skin"]) == 4
    assert all(isinstance(p, PaintColor) for p in scheme.palettes["Cloak"])


def test_mapped_ramp_never_gets_darker_toward_the_highlight():
    # Snapping each step to the nearest paint can swap neighbours; order must survive.
    from mini_highlight_advisor.color import lab_of_hex
    from mini_highlight_advisor.palette import PaintColor
    from mini_highlight_advisor.scheme_build import map_ramp_to_palette
    a, b = PaintColor("a", "#8a8a8a", code="1"), PaintColor("b", "#7c7c7c", code="2")
    pal = map_ramp_to_palette(["#8a8a8a", "#7c7c7c"], [a, b], [a, b], True)
    ls = [lab_of_hex(p.hex)[0] for p in pal]
    assert ls == sorted(ls)


def test_each_layer_gets_its_own_paint_even_from_black_white_and_brown():
    from mini_highlight_advisor.catalog import is_layer_paint, load_catalog
    from mini_highlight_advisor.color import lab_of_hex
    from mini_highlight_advisor.scheme_gen import RegionColorSpec
    catalog = load_catalog()
    for hexv in ("#0a0a0a", "#24140a", "#f5f5f0", "#ffe9a0", "#102040", "#c02030"):
        spec = RegionColorSpec(name="r", surface="other", tone=None, n_bands=5)
        pal = sb.build_scheme("s", [spec], "r", hexv, "neutral", "complementary", [], catalog, False).palettes["r"]
        assert len({(p.name, p.code) for p in pal}) == 5, (hexv, [p.name for p in pal])
        assert all(is_layer_paint(p) for p in pal)
        light = [lab_of_hex(p.hex)[0] for p in pal]
        assert light[-1] - light[0] > 30, (hexv, light)


def test_owned_only_repeats_a_paint_rather_than_using_a_wrong_colour():
    green = PaintColor("Green", "#2f7a35", code="g")
    red = PaintColor("Red", "#c02030", code="r")
    pal = sb.map_ramp_to_palette(["#2f7a35", "#33803a"], [green, red], [green, red], True)
    assert [p.name for p in pal] == ["Green", "Green"]
