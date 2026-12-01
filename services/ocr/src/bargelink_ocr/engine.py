"""Optional OCR engine for scans/photos (extra ``[ocr]``).

Heavy libraries (OpenCV, PaddleOCR, VietOCR) are imported lazily so the service
starts and serves PDF-text without them. No model is trained here.
``set_engine`` lets tests inject a fake engine.
"""

from __future__ import annotations

from dataclasses import dataclass
from importlib import import_module
from importlib.util import find_spec
from threading import Lock
from typing import Protocol

from PIL import Image

from bargelink_ocr.errors import ErrorCode, OcrServiceError

_REQUIRED_MODULES = ("cv2", "paddleocr")


@dataclass(frozen=True)
class PageOcr:
    text: str
    mean_confidence: float  # 0..1
    line_confidences: tuple[float, ...] = ()  # aligned with text.splitlines()


class OcrEngine(Protocol):
    name: str
    version: str

    def read_page(self, image: Image.Image) -> PageOcr: ...


_override: OcrEngine | None = None
_cached: OcrEngine | None = None
_init_lock = Lock()


def set_engine(engine: OcrEngine | None) -> None:
    """Inject (or clear) an engine; used by tests."""
    global _override
    _override = engine


def extras_installed() -> bool:
    return all(find_spec(m) is not None for m in _REQUIRED_MODULES)


def get_engine() -> OcrEngine | None:
    """Return the engine, or None when the ``[ocr]`` extra is not installed."""
    global _cached
    if _override is not None:
        return _override
    if not extras_installed():
        return None
    if _cached is None:
        with _init_lock:
            if _cached is None:
                try:
                    # Lazy: PDF-text never loads heavy models.
                    module = import_module("bargelink_ocr.paddle_engine")
                    _cached = module.PaddleEngine()
                except Exception as exc:
                    raise OcrServiceError(
                        ErrorCode.OCR_ENGINE_UNAVAILABLE,
                        "Không khởi tạo được engine OCR; kiểm tra model/cấu hình.",
                    ) from exc
    return _cached
