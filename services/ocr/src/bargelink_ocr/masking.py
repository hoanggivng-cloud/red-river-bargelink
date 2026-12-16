"""Black out plate / driver / customer lines on a page image and store only that.

The original upload is never written by this module. If no sensitive line can be
located on a page, nothing is stored for it (fail closed): an unmasked page is
never saved. Storage is off unless ``BARGELINK_OCR_STORAGE_DIR`` is set.
"""

from __future__ import annotations

import os
from collections.abc import Sequence
from pathlib import Path

from PIL import Image, ImageDraw

from bargelink_ocr.redaction import SENSITIVE_LABELS, SYN_NAME, VN_PLATE, strip_accents

# The vehicle line is masked too: a plate often follows "XE TAI ...".
VEHICLE_LABELS = ("PHUONG TIEN", "VEHICLE")
MARGIN = 6

Box = tuple[float, float, float, float]


def storage_dir() -> Path | None:
    value = os.environ.get("BARGELINK_OCR_STORAGE_DIR")
    return Path(value) if value else None


def is_sensitive(text: str) -> bool:
    plain = strip_accents(text).upper()
    return (
        any(label in plain for label in (*SENSITIVE_LABELS, *VEHICLE_LABELS))
        or VN_PLATE.search(text) is not None
        or SYN_NAME.search(text) is not None
    )


def sensitive_boxes(lines: Sequence[tuple[str, Box]]) -> list[Box]:
    return [box for text, box in lines if is_sensitive(text)]


def mask(image: Image.Image, boxes: Sequence[Box]) -> Image.Image:
    """Copy of ``image`` with each sensitive line blacked out to the right edge.

    Masking up to the page edge covers values that detection cut short.
    """
    out = image.convert("RGB").copy()
    draw = ImageDraw.Draw(out)
    for x0, y0, _x1, y1 in boxes:
        draw.rectangle(
            (
                max(x0 - MARGIN, 0),
                max(y0 - MARGIN, 0),
                out.width,
                min(y1 + MARGIN, out.height),
            ),
            fill=(0, 0, 0),
        )
    return out


def store_masked(
    image: Image.Image, boxes: Sequence[Box], sha256: str, page: int
) -> str | None:
    """Save the masked page and return its file name, or None if not stored."""
    folder = storage_dir()
    if folder is None or not boxes:
        return None
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{sha256}-p{page}.png"
    mask(image, boxes).save(folder / name, format="PNG")
    return name
