import pytest
from backend import project_store as ps


@pytest.fixture(autouse=True)
def tmp_store(tmp_path, monkeypatch):
    monkeypatch.setattr(ps, "PHOTOS_DIR", tmp_path / "photos")


# ── photo store ──────────────────────────────────────────────────────────────

def test_save_and_load_photo():
    ps.save_photo("abc123", ".jpg", b"fake-jpeg")
    result = ps.load_photo_bytes("abc123")
    assert result == (b"fake-jpeg", ".jpg")


def test_load_photo_missing():
    assert ps.load_photo_bytes("nonexistent") is None


def test_load_photo_missing_dir():
    # PHOTOS_DIR doesn't exist yet — must not crash
    assert ps.load_photo_bytes("anything") is None


def test_save_photo_twice_overwrites():
    ps.save_photo("x", ".png", b"v1")
    ps.save_photo("x", ".png", b"v2")
    assert ps.load_photo_bytes("x") == (b"v2", ".png")
