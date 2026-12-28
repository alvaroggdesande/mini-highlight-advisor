from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

_SAMPLES_DIR = Path(__file__).parent / "data" / "samples"
_PHOTOS_DIR = _SAMPLES_DIR / "photos"
_PROJECTS_DIR = _SAMPLES_DIR / "projects"
_BOOKS_DIR = _SAMPLES_DIR / "books"
_PHOTO_EXTS = {".png", ".jpg", ".jpeg"}


@dataclass(frozen=True)
class SamplePhoto:
    name: str
    path: Path


@dataclass(frozen=True)
class SampleProject:
    name: str
    path: Path


def _stem_to_name(stem: str) -> str:
    return stem.replace("-", " ").replace("_", " ").title()


def list_photos() -> list[SamplePhoto]:
    if not _PHOTOS_DIR.exists():
        return []
    return [
        SamplePhoto(name=_stem_to_name(p.stem), path=p)
        for p in sorted(_PHOTOS_DIR.iterdir())
        if p.suffix.lower() in _PHOTO_EXTS
    ]


def book_path(stem: str) -> Path | None:
    """Ready-made colour plan (regions + palettes) for a sample photo, if it has one."""
    path = _BOOKS_DIR / f"{stem}.json"
    return path if path.exists() else None


def painted_thumb_path(stem: str) -> Path | None:
    """Small picture of the finished colour plan, for the sample picker."""
    path = _BOOKS_DIR / f"{stem}_thumb.png"
    return path if path.exists() else None


def list_projects() -> list[SampleProject]:
    if not _PROJECTS_DIR.exists():
        return []
    return [
        SampleProject(name=_stem_to_name(p.stem), path=p)
        for p in sorted(_PROJECTS_DIR.iterdir())
        if p.suffix.lower() == ".json"
    ]
