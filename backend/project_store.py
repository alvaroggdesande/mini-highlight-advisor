"""Uploaded photos, by content hash. Projects, collections and recipes live in each visitor's browser."""
from __future__ import annotations

from pathlib import Path

PHOTOS_DIR = Path(__file__).resolve().parents[1] / "user_data" / "photos"


def save_photo(photo_id: str, suffix: str, data: bytes) -> None:
    PHOTOS_DIR.mkdir(parents=True, exist_ok=True)
    (PHOTOS_DIR / f"{photo_id}{suffix}").write_bytes(data)


def load_photo_bytes(photo_id: str) -> tuple[bytes, str] | None:
    if not PHOTOS_DIR.exists():
        return None
    for path in PHOTOS_DIR.iterdir():
        if path.stem == photo_id:
            return path.read_bytes(), path.suffix
    return None
