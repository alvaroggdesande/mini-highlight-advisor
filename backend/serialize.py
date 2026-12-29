import base64
import io

import numpy as np
from PIL import Image


def to_png_bytes(arr) -> bytes:
    img = Image.fromarray(np.asarray(arr).astype("uint8")) if isinstance(arr, np.ndarray) else arr
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def jpeg_data_uri(arr) -> str:
    """For pictures shown in the page: about a fifth of the PNG's size and a tenth of the
    work. Full colour resolution, so the edges between two paints stay crisp."""
    buf = io.BytesIO()
    Image.fromarray(np.asarray(arr).astype("uint8")).save(buf, format="JPEG", quality=88, subsampling=0)
    return "data:image/jpeg;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def png_data_uri(arr) -> str:
    return "data:image/png;base64," + base64.b64encode(to_png_bytes(arr)).decode("ascii")
