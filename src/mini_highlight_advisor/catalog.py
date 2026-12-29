from __future__ import annotations

import json
import re
from pathlib import Path

from .palette import PaintColor

DATA_DIR = Path(__file__).parent / "data"

_HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
_FINISHES = {"matte", "metallic", "wash", "contrast", "gloss", "satin", "technical"}
_CANONICAL_FINISHES = {
    "satin": "matte",
    "technical": "matte",
    "gloss": "matte",
}


def _canonical_finish(value: str | None) -> str:
    if value is None:
        return "matte"
    return _CANONICAL_FINISHES.get(value, value)


def validate_catalog(paints: list[dict]) -> None:
    """Raise ValueError on the first invalid entry; return None if all valid.

    Per entry: required keys (code, name, hex) present, hex well-formed,
    code unique. Names MAY repeat across ranges. Errors identify the entry.
    """
    seen_codes: set[str] = set()
    for i, p in enumerate(paints):
        for key in ("code", "name", "hex"):
            if key not in p:
                present = p.get("name") or p.get("code")
                label = f" ({present!r})" if present is not None else ""
                raise ValueError(
                    f"Catalogue entry at index {i}{label} is missing required key {key!r}."
                )
        code, name, hexv = p["code"], p["name"], p["hex"]
        if not _HEX_RE.match(hexv):
            raise ValueError(
                f"Catalogue paint {name!r} ({code}) has invalid hex {hexv!r}; expected #rrggbb."
            )
        fin = p.get("finish")
        if fin is not None and fin not in _FINISHES:
            raise ValueError(
                f"Catalogue paint {name!r} ({code}) has invalid finish {fin!r}; "
                f"expected one of {sorted(_FINISHES)}."
            )
        if code in seen_codes:
            raise ValueError(f"Duplicate catalogue paint code {code!r} (name {name!r}).")
        seen_codes.add(code)


def _load_file(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8"))["paints"]


def load_catalog(path: Path | None = None) -> list[PaintColor]:
    if path is not None:
        all_paints = _load_file(Path(path))
    else:
        all_paints = []
        for p in sorted(DATA_DIR.glob("*_paints.json")):
            all_paints.extend(_load_file(p))
    validate_catalog(all_paints)
    return [
        PaintColor(
            name=p["name"],
            hex=p["hex"],
            brand=p.get("brand"),
            paint_range=p.get("range"),
            code=p.get("code", ""),
            finish=_canonical_finish(p.get("finish", "matte")),
        )
        for p in all_paints
    ]


def find_by_name(catalog: list[PaintColor], name: str) -> PaintColor | None:
    for p in catalog:
        if p.name == name:
            return p
    return None


def find_by_code(catalog: list[PaintColor], code: str) -> PaintColor | None:
    for p in catalog:
        if p.code == code:
            return p
    return None


_NOT_FOR_LAYERS = {"Technical", "Dry", "3Gen Ink", "3Gen Transparent"}


def is_layer_paint(paint: PaintColor) -> bool:
    """A paint to suggest for a normal layer. Inks and fluorescents look nothing like their
    screen colour, so they are only used when the painter picks them."""
    return (paint.paint_range not in _NOT_FOR_LAYERS
            and not re.search(r"\bfluo|\bink\b", paint.name, re.I))
