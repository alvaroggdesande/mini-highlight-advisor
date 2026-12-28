import pytest

from mini_highlight_advisor.catalog import (
    load_catalog,
    find_by_name,
    validate_catalog,
)
from mini_highlight_advisor.palette import DEFAULT_PALETTE


def test_load_catalog_returns_paints_from_all_brand_files():
    cat = load_catalog()
    assert len(cat) > 0
    brands = {p.brand for p in cat}
    assert "Vallejo" in brands
    assert "Citadel" in brands


def test_known_paint_resolves_to_expected_hex():
    cat = load_catalog()
    charred = find_by_name(cat, "Charred Brown")
    assert charred is not None
    assert charred.hex.lower() == "#422a26"
    assert charred.paint_range == "Game Color"


def test_find_by_name_missing_returns_none():
    assert find_by_name(load_catalog(), "Nonexistent Paint") is None


def test_default_palette_entries_exist_in_catalog():
    cat = load_catalog()
    for p in DEFAULT_PALETTE:
        assert find_by_name(cat, p.name) is not None


def test_shipped_seed_passes_validation():
    # All brand files must load cleanly with no validation errors.
    cat = load_catalog()
    assert len(cat) > 0
    assert any(p.brand == "Vallejo" for p in cat)
    assert any(p.brand == "Citadel" for p in cat)


def test_missing_required_key_raises_naming_index():
    paints = [
        {"code": "70.950", "name": "Black", "hex": "#1b1b1b"},
        {"code": "70.999", "name": "No Hex Here"},
    ]
    with pytest.raises(ValueError) as exc:
        validate_catalog(paints)
    msg = str(exc.value)
    assert "1" in msg and "No Hex Here" in msg and "hex" in msg


def test_missing_code_raises():
    paints = [{"name": "Black", "hex": "#1b1b1b"}]
    with pytest.raises(ValueError) as exc:
        validate_catalog(paints)
    assert "code" in str(exc.value)


def test_bad_hex_raises_quoting_value_and_name():
    paints = [{"code": "70.957", "name": "Bad Red", "hex": "#12"}]
    with pytest.raises(ValueError) as exc:
        validate_catalog(paints)
    msg = str(exc.value)
    assert "Bad Red" in msg and "#12" in msg


def test_duplicate_code_raises():
    paints = [
        {"code": "70.991", "name": "Neutral Grey", "hex": "#6d7173"},
        {"code": "70.991", "name": "Other Grey", "hex": "#6d7174"},
    ]
    with pytest.raises(ValueError) as exc:
        validate_catalog(paints)
    assert "70.991" in str(exc.value)


def test_duplicate_name_is_allowed():
    paints = [
        {"code": "70.951", "name": "Dead White", "hex": "#f3f3ee"},
        {"code": "72.001", "name": "Dead White", "hex": "#ffffff"},
    ]
    assert validate_catalog(paints) is None


def test_valid_paints_pass_validation():
    paints = [
        {"code": "70.950", "name": "Black", "hex": "#1b1b1b", "brand": "Vallejo", "range": "Model Color"},
        {"code": "70.951", "name": "Dead White", "hex": "#F3F3EE"},
    ]
    assert validate_catalog(paints) is None


def test_find_by_code_resolves_known_paint():
    from mini_highlight_advisor.catalog import load_catalog, find_by_code
    p = find_by_code(load_catalog(), "72.045")
    assert p is not None and p.name == "Charred Brown"


def test_find_by_code_missing_returns_none():
    from mini_highlight_advisor.catalog import load_catalog, find_by_code
    assert find_by_code(load_catalog(), "99.999") is None


def test_reverted_names_collide_but_load_by_code():
    from mini_highlight_advisor.catalog import load_catalog, find_by_code
    cat = load_catalog()
    # Two "Dead White" now coexist, distinguished only by code.
    assert find_by_code(cat, "70.951").name == "Dead White"      # Model Color
    assert find_by_code(cat, "72.001").name == "Dead White"      # Game Color
    assert find_by_code(cat, "72.061").name == "Khaki"           # was "Khaki game"
    assert find_by_code(cat, "72.016").name == "Royal Purple"    # was "Royal Purple model"→ Game


def test_load_defaults_finish_matte(tmp_path):
    import json
    from mini_highlight_advisor.catalog import load_catalog
    p = tmp_path / "c.json"
    p.write_text(json.dumps({"paints": [{"code": "70.950", "name": "Black", "hex": "#1b1b1b"}]}))
    assert load_catalog(p)[0].finish == "matte"


def test_load_reads_metallic_finish(tmp_path):
    import json
    from mini_highlight_advisor.catalog import load_catalog
    p = tmp_path / "c.json"
    p.write_text(json.dumps({"paints": [
        {"code": "77.101", "name": "Sterling Silver", "hex": "#d5d7d6", "finish": "metallic"}]}))
    assert load_catalog(p)[0].finish == "metallic"


def test_non_metallic_paints_normalize_to_matte_finish(tmp_path):
    import json
    from mini_highlight_advisor.catalog import load_catalog
    p = tmp_path / "c.json"
    p.write_text(json.dumps({"paints": [
        {"code": "AK11213", "name": "Clear Red", "hex": "#C8102E", "finish": "gloss"},
        {"code": "AK11219", "name": "Turquoise Ink", "hex": "#00A3A6", "finish": "satin"},
        {"code": "AK11231", "name": "Decal Adapter", "hex": "#FFFFFF", "finish": "technical"},
    ]}))
    paints = load_catalog(p)
    assert [paint.finish for paint in paints] == ["matte", "matte", "matte"]


def test_validate_rejects_bad_finish():
    from mini_highlight_advisor.catalog import validate_catalog
    with pytest.raises(ValueError) as exc:
        validate_catalog([{"code": "1", "name": "Glitterbomb", "hex": "#111111", "finish": "glitter"}])
    assert "finish" in str(exc.value) and "Glitterbomb" in str(exc.value)


def test_known_metallics_tagged_after_curation():
    from mini_highlight_advisor.catalog import load_catalog, find_by_code
    cat = load_catalog()
    # All 14 non-TMM metallic codes that must be explicitly tagged metallic.
    # (The TMM range is covered separately by test_all_tmm_entries_are_metallic.)
    for code in [
        "70.800", "70.865", "70.863", "70.997", "70.878",
        "72.052", "72.053", "72.054", "72.055", "72.056",
        "72.057", "72.058", "72.059", "72.060",
    ]:
        p = find_by_code(cat, code)
        assert p is not None and p.finish == "metallic", code


def test_colour_named_paints_stay_matte():
    from mini_highlight_advisor.catalog import load_catalog, find_by_code
    cat = load_catalog()
    # must-stay-matte: metal-named-but-matte false-positives (e.g. "Gold Yellow",
    # "Bronze Fleshtone"), plus a neutral control (72.045 Charred Brown — no metal
    # keyword, confirms the assertion covers non-keyword paints too)
    for code in ["72.007", "72.036", "72.002", "70.897", "72.045"]:
        p = find_by_code(cat, code)
        assert p is not None and p.finish == "matte", code


def test_all_tmm_entries_are_metallic():
    from mini_highlight_advisor.catalog import load_catalog
    cat = load_catalog()
    tmm = [p for p in cat if p.paint_range == "True Metallic Metal"]
    assert tmm and all(p.finish == "metallic" for p in tmm)


@pytest.mark.parametrize("code, name, channel", [
    ("70.898", "Dark Sea Blue", "b"),
    ("70.899", "Dark Prussian Blue", "b"),
    ("70.962", "Flat Blue", "b"),
    ("70.963", "Medium Blue", "b"),
    ("70.965", "Prussian Blue", "b"),
    ("70.812", "Violet Red", "r"),
    ("AK11101", "Orange Brown", "r"),
])
def test_paints_once_wrong_have_the_right_name_and_hue(code, name, channel):
    from mini_highlight_advisor.catalog import find_by_code
    p = find_by_code(load_catalog(), code)
    assert p.name == name
    rgb = dict(zip("rgb", (int(p.hex[i:i + 2], 16) for i in (1, 3, 5))))
    assert max(rgb, key=rgb.get) == channel


def test_builtin_recipes_name_real_paints():
    from mini_highlight_advisor.catalog import DATA_DIR
    import json
    cat = load_catalog()
    recipes = json.loads((DATA_DIR / "recipes_builtin.json").read_text(encoding="utf-8"))["recipes"]
    refs = {s["paint_ref"] for r in recipes for s in r["steps"] if s.get("paint_ref")}
    assert {r for r in refs if find_by_name(cat, r) is None} == set()


def test_default_palette_matches_catalogue_by_code():
    from mini_highlight_advisor.catalog import find_by_code
    cat = load_catalog()
    for p in DEFAULT_PALETTE:
        found = find_by_code(cat, p.code)
        assert (found.name, found.hex.lower()) == (p.name, p.hex.lower())
