import base64
import io

import numpy as np
from fastapi.testclient import TestClient
from PIL import Image

from backend.core_adapters import default_whole
from backend.main import app
from mini_highlight_advisor.catalog import load_catalog
from mini_highlight_advisor.color import lab_of_hex

client = TestClient(app)


def _upload():
    """A 40x60 mini in the middle of a 200x200 frame."""
    rgba = np.zeros((200, 200, 4), np.uint8)
    ramp = np.linspace(30, 220, 40).astype(np.uint8)
    rgba[70:130, 80:120, :3] = ramp[None, :, None]
    rgba[70:130, 80:120, 3] = 255
    buf = io.BytesIO()
    Image.fromarray(rgba, "RGBA").save(buf, "PNG")
    r = client.post("/api/photo", files={"file": ("m.png", buf.getvalue(), "image/png")})
    assert r.status_code == 200
    return r.json()


def _img(uri):
    return Image.open(io.BytesIO(base64.b64decode(uri.split(",", 1)[1])))


def _analyze(up, **settings):
    r = client.post("/api/analyze", json={
        "photo_id": up["photo_id"], "whole": up["default_whole"],
        "settings": {"edge_hl": False, **settings}})
    assert r.status_code == 200
    return r.json()


def test_default_whole_is_a_coloured_ramp_of_real_paints_dark_to_light():
    pal = default_whole()["palette"]
    codes = {p.code for p in load_catalog()}
    labs = [lab_of_hex(p["hex"]) for p in pal]
    assert all(p["code"] in codes for p in pal)
    assert [l[0] for l in labs] == sorted(l[0] for l in labs)
    assert max(np.hypot(l[1], l[2]) for l in labs) > 30


def test_preview_and_steps_are_cropped_to_the_mini():
    res = _analyze(_upload())
    assert max(_img(res["preview_png"]).size) < 100
    steps = client.get("/api/steps", params={"token": res["result_token"]}).json()
    assert max(_img(steps["plans"][0]["steps"][0]["zone_png"]).size) < 120


def test_crop_says_where_the_preview_sits_in_the_photo():
    up = _upload()
    res = _analyze(up)
    y0, y1, x0, x1 = res["crop"]
    assert _img(res["preview_png"]).size == (x1 - x0, y1 - y0)
    assert 0 <= y0 < y1 <= up["height"] and 0 <= x0 < x1 <= up["width"]


def test_preview_is_smooth_by_default_and_layers_on_request():
    up = _upload()
    smooth = _analyze(up)["preview_png"]
    assert smooth == _analyze(up, smooth_preview=True)["preview_png"]
    assert smooth != _analyze(up, smooth_preview=False)["preview_png"]


def test_sample_with_a_colour_plan_lists_it_and_serves_a_valid_book():
    listed = client.get("/api/samples/photos").json()
    assert listed[0]["has_book"] is True
    sid = listed[0]["id"]
    book = client.get(f"/api/samples/photos/{sid}/book").json()
    assert len(book["drawn"]) >= 3
    for r in [book["whole"], *book["drawn"]]:
        ls = [lab_of_hex(p["hex"])[0] for p in r["palette"]]
        assert ls == sorted(ls)
        assert abs(sum(r["coverage"]) - 1) < 1e-6
    photo = client.get(f"/api/samples/photos/{sid}").content
    up = client.post("/api/photo", files={"file": ("s.png", photo, "image/png")}).json()
    for r in book["drawn"]:
        for ring in r["rings"]:
            assert all(0 <= x <= up["width"] and 0 <= y <= up["height"] for x, y in ring)


def test_sample_without_a_plan_404s_and_thumb_is_small():
    listed = client.get("/api/samples/photos").json()
    plain = next(s for s in listed if not s["has_book"])
    assert client.get(f"/api/samples/photos/{plain['id']}/book").status_code == 404
    thumb = client.get(f"/api/samples/photos/{plain['id']}/thumb")
    assert max(Image.open(io.BytesIO(thumb.content)).size) <= 320


GLOW = {"x": 40, "y": 40, "colour": "#3cff46"}


def test_glow_changes_the_preview_but_keeps_the_painting_steps():
    up = _upload()
    plain, lit = _analyze(up), _analyze(up, glow=GLOW)
    assert lit["preview_png"] != plain["preview_png"]
    assert lit["crop"] == plain["crop"]
    assert lit["result_token"] == plain["result_token"]
    assert _analyze(up, glow=None)["preview_png"] == plain["preview_png"]


def test_bad_glow_values_are_refused():
    up = _upload()
    for bad in ({"colour": "#12"}, {"strength": 5}, {"reach": 0}, {"dark": -1}):
        r = client.post("/api/analyze", json={
            "photo_id": up["photo_id"], "whole": up["default_whole"],
            "settings": {"glow": {**GLOW, **bad}}})
        assert r.status_code == 422, bad


def _osl_steps(res):
    return client.get("/api/steps", params={"token": res["osl_token"], "plan": "__osl__"})


def test_osl_steps_come_with_real_paints_from_the_plans_brand():
    up = _upload()
    res = _analyze(up, glow={**GLOW, "x": 100, "y": 100})
    plan = _osl_steps(res).json()["plans"][0]
    assert len(plan["steps"]) >= 3 and all(s["kind"] == "osl" for s in plan["steps"])
    codes = [s["paint_code"] for s in plan["steps"]]
    assert len(set(codes)) == len(codes)
    brand = up["default_whole"]["palette"][0]["brand"]
    by_code = {p.code: p for p in load_catalog()}
    assert {by_code[c].brand for c in codes} == {brand}
    glazes = [lab_of_hex(s["paint_hex"])[0] for s in plan["steps"] if s["label"] != "OSL Light"]
    assert glazes == sorted(glazes)
    # The usual steps are untouched and do not list the OSL part.
    names = [p["name"] for p in client.get("/api/plans", params={"token": res["result_token"]}).json()["plans"]]
    assert "__osl__" not in names


def test_osl_token_follows_the_light_and_is_absent_without_one():
    up = _upload()
    a, b = _analyze(up, glow=GLOW), _analyze(up, glow={**GLOW, "x": 50})
    assert a["osl_token"] != b["osl_token"] and a["result_token"] == b["result_token"]
    plain = _analyze(up)
    assert plain["osl_token"] is None
    r = client.get("/api/steps", params={"token": plain["result_token"], "plan": "__osl__"})
    assert r.status_code == 404


def test_light_far_from_the_mini_gives_no_steps_instead_of_an_error():
    r = _osl_steps(_analyze(_upload(), glow={**GLOW, "x": -9000}))
    assert r.status_code == 200 and r.json()["plans"][0]["steps"] == []


def test_sample_paints_match_the_catalogue():
    """Otherwise the studio shows two different colours for the same paint."""
    by_code = {p.code: p for p in load_catalog()}
    for sample in client.get("/api/samples/photos").json():
        if not sample["has_book"]:
            continue
        book = client.get(f"/api/samples/photos/{sample['id']}/book").json()
        for part in [book["whole"], *book["drawn"]]:
            for paint in part["palette"]:
                assert paint["hex"].lower() == by_code[paint["code"]].hex.lower(), paint["name"]
