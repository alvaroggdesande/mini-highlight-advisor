import os
import tempfile

import numpy as np

from mini_highlight_advisor.masking import load_image
from mini_highlight_advisor.palette import PaintColor, default_coverage
from backend.schemas import PaintColorModel

# First thing a visitor sees painted. A coloured ramp (not the core's greys) so the
# preview is obviously different from the primed photo. Real Vallejo Model Colors.
STARTER_PALETTE = [
    PaintColor("Burnt Red", "#5c1d24", "Vallejo", "Model Color", code="70.814"),
    PaintColor("Dark Red", "#7a1520", "Vallejo", "Model Color", code="70.947"),
    PaintColor("Flat Red", "#b7091e", "Vallejo", "Model Color", code="70.958"),
    PaintColor("Vermilion", "#e63946", "Vallejo", "Model Color", code="70.911"),
    PaintColor("Salmon Rose", "#f08878", "Vallejo", "Model Color", code="70.836"),
]


def paint_from_model(m: PaintColorModel) -> PaintColor:
    return PaintColor(
        name=m.name,
        hex=m.hex,
        brand=m.brand,
        paint_range=m.paint_range,
        code=m.code,
        finish=m.finish,
    )


def paint_to_dict(p: PaintColor) -> dict:
    return {
        "name": p.name,
        "hex": p.hex,
        "brand": p.brand,
        "paint_range": p.paint_range,
        "code": p.code,
        "finish": p.finish,
    }


def default_whole() -> dict:
    pal = list(STARTER_PALETTE)
    return {
        "palette": [paint_to_dict(p) for p in pal],
        "coverage": list(default_coverage(len(pal))),
        "material": "matte",
    }


def decode_image(data: bytes, filename: str) -> tuple[np.ndarray, np.ndarray | None]:
    suffix = os.path.splitext(filename)[1] or ".png"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(data)
        path = tmp.name
    try:
        return load_image(path)
    finally:
        os.unlink(path)
