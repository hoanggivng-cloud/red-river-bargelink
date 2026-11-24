"""PaddleOCR engine (extra ``[ocr]``). Imported lazily by ``engine.get_engine``.

Uses PaddleOCR's published models as they are: nothing is trained or fine-tuned.
VietOCR is NOT integrated (see docs/ocr-engine-setup.md): the synthetic data has
no Vietnamese diacritics so it could not be evaluated honestly.
"""

from __future__ import annotations

import os
import threading
from typing import Any

import numpy as np  # type: ignore[import-not-found, unused-ignore]
from PIL import Image

from bargelink_ocr.engine import PageOcr
from bargelink_ocr.preprocess import preprocess

# Skip PaddleX's connectivity probe to model hosts; models are cached after first use.
os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")


def _rows(
    polys: list[Any], texts: list[str], scores: list[float]
) -> tuple[list[str], tuple[float, ...]]:
    """Join boxes into lines: top-to-bottom, left-to-right, same row if overlapping."""
    boxes = []
    for poly, text, score in zip(polys, texts, scores, strict=True):
        pts = np.asarray(poly)
        boxes.append(
            (
                float(pts[:, 1].min()),
                float(pts[:, 1].max()),
                float(pts[:, 0].min()),
                text,
                score,
            )
        )
    boxes.sort()
    rows: list[list[tuple[float, float, float, str, float]]] = []
    for box in boxes:
        if rows:
            top, bottom = rows[-1][0][0], rows[-1][0][1]
            overlap = min(bottom, box[1]) - max(top, box[0])
            if overlap > 0.5 * min(bottom - top, box[1] - box[0]):
                rows[-1].append(box)
                continue
        rows.append([box])
    return (
        [" ".join(b[3] for b in sorted(row, key=lambda b: b[2])) for row in rows],
        tuple(min(b[4] for b in row) for row in rows),
    )


# Model profiles. "medium" is PaddleOCR's default (more accurate, slower);
# "mobile" is smaller and faster but misread characters more often in our tests
# (see docs/verification-ocr.md, T13). Chosen with BARGELINK_OCR_PROFILE.
PROFILES: dict[str, dict[str, str]] = {
    "medium": {
        "text_detection_model_name": "PP-OCRv6_medium_det",
        "text_recognition_model_name": "PP-OCRv6_medium_rec",
    },
    "mobile": {
        "text_detection_model_name": "PP-OCRv5_mobile_det",
        "text_recognition_model_name": "en_PP-OCRv5_mobile_rec",
    },
}
DEFAULT_PROFILE = "medium"


def selected_profile() -> str:
    name = os.environ.get("BARGELINK_OCR_PROFILE", DEFAULT_PROFILE)
    if name not in PROFILES:
        raise ValueError(f"BARGELINK_OCR_PROFILE must be one of {sorted(PROFILES)}")
    return name


class PaddleEngine:
    name = "paddleocr"

    def __init__(self) -> None:
        import paddleocr  # type: ignore[import-not-found, import-untyped, unused-ignore]
        from paddleocr import PaddleOCR  # type: ignore[import-not-found, import-untyped, unused-ignore]

        profile = selected_profile()
        self.version = f"{paddleocr.__version__} ({profile})"
        # enable_mkldnn=False: the oneDNN CPU path crashes on paddlepaddle 3.3.1
        # ("ConvertPirAttribute2RuntimeAttribute not support ...").
        self._ocr = PaddleOCR(
            use_doc_orientation_classify=True,
            use_doc_unwarping=False,
            use_textline_orientation=False,
            enable_mkldnn=False,
            **PROFILES[profile],
        )
        self._lock = threading.Lock()  # one predictor, requests are serialised

    def read_page(self, image: Image.Image) -> PageOcr:
        prepared = preprocess(image)
        bgr = np.ascontiguousarray(np.asarray(prepared.convert("RGB"))[:, :, ::-1])
        with self._lock:
            result = self._ocr.predict(bgr)
        if not result:
            return PageOcr("", 0.0)
        page = result[0]
        texts = [str(t) for t in page["rec_texts"]]
        scores = [float(s) for s in page["rec_scores"]]
        lines, line_scores = _rows(list(page["rec_polys"]), texts, scores)
        mean = sum(scores) / len(scores) if scores else 0.0
        return PageOcr("\n".join(lines), mean, line_scores)
