import json

from fastapi.testclient import TestClient

from backend.main import app

_client = TestClient(app)


def test_built_in_recipes_are_listed_without_anybodys_own(tmp_path, monkeypatch):
    own = tmp_path / "recipes.json"
    own.write_text(json.dumps({"recipes": [{"name": "mine", "steps": [{"label": "l", "hex": "#aabbcc"}]}]}))
    monkeypatch.setattr("mini_highlight_advisor.recipes.USER_PATH", own)
    names = [r["name"] for r in _client.get("/api/recipes").json()["recipes"]]
    assert names and "mine" not in names


def test_nothing_personal_can_be_read_or_written_on_the_shared_server():
    """Every visitor uses the same server, so these must stay gone."""
    paths = {r.path for r in app.routes}
    assert not [p for p in paths if p.startswith(("/api/projects", "/api/collection", "/api/recipes/"))]
    assert _client.post("/api/recipes", json={"name": "x", "steps": []}).status_code == 405
