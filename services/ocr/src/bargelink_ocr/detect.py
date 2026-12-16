"""Classify an uploaded file by its content (never by extension or MIME)."""

from __future__ import annotations

import io
from dataclasses import dataclass

import pdfplumber
from PIL import Image, UnidentifiedImageError

from bargelink_ocr.errors import ErrorCode, OcrServiceError
from bargelink_ocr.limits import (
    MAX_FILE_BYTES,
    MAX_IMAGE_PIXELS,
    MAX_PDF_PAGES,
    MIN_TEXT_CHARS_PER_PAGE,
)
from bargelink_ocr.schemas import SourceKind

PDF_MAGIC = b"%PDF-"
JPEG_MAGIC = b"\xff\xd8\xff"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


@dataclass(frozen=True)
class Detected:
    kind: SourceKind
    media_type: str
    page_count: int
    text_pages: tuple[int, ...] = ()  # 1-based pages that have a text layer


def _unsupported() -> OcrServiceError:
    return OcrServiceError(
        ErrorCode.UNSUPPORTED_MEDIA_TYPE,
        "Chỉ hỗ trợ PDF, JPEG, PNG (xác định theo nội dung file).",
    )


def _detect_pdf(data: bytes) -> Detected:
    try:
        with pdfplumber.open(io.BytesIO(data)) as doc:
            count = len(doc.pages)
            if count < 1:
                raise OcrServiceError(
                    ErrorCode.UNREADABLE_DOCUMENT, "PDF không có trang."
                )
            if count > MAX_PDF_PAGES:
                raise OcrServiceError(
                    ErrorCode.TOO_MANY_PAGES, f"PDF vượt quá {MAX_PDF_PAGES} trang."
                )
            text_pages = tuple(
                i + 1
                for i, page in enumerate(doc.pages)
                if len((page.extract_text() or "").strip()) >= MIN_TEXT_CHARS_PER_PAGE
            )
    except OcrServiceError:
        raise
    except Exception as exc:  # pdfminer/pdfplumber raise many unrelated types
        raise OcrServiceError(
            ErrorCode.UNREADABLE_DOCUMENT, "Không đọc được file PDF."
        ) from exc
    # Mixed documents count as scans: at least one page needs OCR.
    kind = SourceKind.PDF_TEXT if len(text_pages) == count else SourceKind.PDF_SCAN
    return Detected(kind, "application/pdf", count, text_pages)


def _detect_image(data: bytes, media_type: str) -> Detected:
    try:
        with Image.open(io.BytesIO(data)) as img:
            width, height = img.size
    except Image.DecompressionBombError as exc:
        # Pillow refuses very large canvases itself, before we can read the size.
        raise OcrServiceError(
            ErrorCode.FILE_TOO_LARGE, "Ảnh có quá nhiều điểm ảnh (giới hạn 25 MP)."
        ) from exc
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        raise OcrServiceError(
            ErrorCode.UNREADABLE_DOCUMENT, "Không đọc được file ảnh."
        ) from exc
    if width * height > MAX_IMAGE_PIXELS:
        raise OcrServiceError(
            ErrorCode.FILE_TOO_LARGE, "Ảnh có quá nhiều điểm ảnh (giới hạn 25 MP)."
        )
    return Detected(SourceKind.IMAGE, media_type, 1)


def detect(data: bytes) -> Detected:
    if len(data) > MAX_FILE_BYTES:
        raise OcrServiceError(ErrorCode.FILE_TOO_LARGE, "File vượt quá 10 MB.")
    head = data[:1024]
    if head.startswith(PDF_MAGIC):
        return _detect_pdf(data)
    if data.startswith(JPEG_MAGIC):
        return _detect_image(data, "image/jpeg")
    if data.startswith(PNG_MAGIC):
        return _detect_image(data, "image/png")
    raise _unsupported()
