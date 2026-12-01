"""Read the text layer of a PDF with pdfplumber (the main, always-installed path)."""

from __future__ import annotations

import io
from dataclasses import dataclass

import pdfplumber

from bargelink_ocr.errors import ErrorCode, OcrServiceError
from bargelink_ocr.limits import MAX_PDF_PAGES


@dataclass(frozen=True)
class PageText:
    page: int  # 1-based
    text: str


def read_text_pages(
    data: bytes, pages: tuple[int, ...] | None = None
) -> list[PageText]:
    """Return text per page (only ``pages`` if given). Raises OcrServiceError."""
    try:
        with pdfplumber.open(io.BytesIO(data)) as doc:
            if len(doc.pages) > MAX_PDF_PAGES:
                raise OcrServiceError(
                    ErrorCode.TOO_MANY_PAGES, f"PDF vượt quá {MAX_PDF_PAGES} trang."
                )
            wanted = pages if pages is not None else tuple(range(1, len(doc.pages) + 1))
            return [PageText(n, doc.pages[n - 1].extract_text() or "") for n in wanted]
    except OcrServiceError:
        raise
    except Exception as exc:
        raise OcrServiceError(
            ErrorCode.UNREADABLE_DOCUMENT, "Không đọc được file PDF."
        ) from exc
