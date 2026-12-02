"""EIR extraction pipeline: detect -> read text / OCR -> extract -> validate.

The result is always ``pending``; nothing here confirms or auto-corrects a value.
"""

from __future__ import annotations

import hashlib
import io
import re
import time
from datetime import UTC, datetime
from importlib import metadata

import pdfplumber
from PIL import Image, ImageOps

from bargelink_ocr.detect import Detected, detect
from bargelink_ocr.engine import OcrEngine, PageOcr, get_engine
from bargelink_ocr.errors import ErrorCode, OcrServiceError
from bargelink_ocr.extract import extract_fields
from bargelink_ocr.limits import MAX_IMAGE_PIXELS
from bargelink_ocr.pdf_text import read_text_pages
from bargelink_ocr.schemas import (
    CONTRACT_VERSION,
    EirRecord,
    EngineInfo,
    ExtractResponse,
    SourceKind,
)
from bargelink_ocr.validation import validate_fields

FILE_ID = re.compile(r"^[A-Za-z0-9._\-]{1,128}$")
SCAN_DPI = 200


def check_file_id(file_id: str) -> str:
    if not FILE_ID.fullmatch(file_id):
        raise OcrServiceError(
            ErrorCode.INVALID_REQUEST,
            "file_id chỉ gồm chữ, số, '.', '_', '-' (tối đa 128 ký tự).",
        )
    return file_id


def _ms(start: float) -> float:
    return round((time.perf_counter() - start) * 1000, 2)


def _decode_image(data: bytes) -> Image.Image:
    """Fully decode an uploaded image (detection only looked at its header)."""
    try:
        with Image.open(io.BytesIO(data)) as img:
            return ImageOps.exif_transpose(img).convert("RGB")
    except Exception as exc:  # truncated/corrupt data raises various types
        raise OcrServiceError(
            ErrorCode.UNREADABLE_DOCUMENT, "Không giải mã được file ảnh."
        ) from exc


def _render_pages(data: bytes, pages: list[int]) -> dict[int, Image.Image]:
    out: dict[int, Image.Image] = {}
    try:
        with pdfplumber.open(io.BytesIO(data)) as doc:
            for n in pages:
                page = doc.pages[n - 1]
                if (page.width * SCAN_DPI / 72) * (
                    page.height * SCAN_DPI / 72
                ) > MAX_IMAGE_PIXELS:
                    raise OcrServiceError(
                        ErrorCode.FILE_TOO_LARGE,
                        "Trang PDF có quá nhiều điểm ảnh khi raster hóa (25 MP).",
                    )
                out[n] = page.to_image(resolution=SCAN_DPI).original.convert("RGB")
    except OcrServiceError:
        raise
    except Exception as exc:
        raise OcrServiceError(
            ErrorCode.UNREADABLE_DOCUMENT, "Không raster hóa được trang PDF."
        ) from exc
    return out


def _ocr_page(engine: OcrEngine, image: Image.Image) -> PageOcr:
    try:
        result = engine.read_page(image)
    except Exception as exc:
        raise OcrServiceError(
            ErrorCode.UNREADABLE_DOCUMENT, "Engine OCR không đọc được trang này."
        ) from exc
    return result


def process(
    data: bytes, file_id: str, *, now: datetime | None = None
) -> ExtractResponse:
    started = time.perf_counter()
    timings: dict[str, float] = {}
    check_file_id(file_id)

    t = time.perf_counter()
    detected: Detected = detect(data)
    timings["detect"] = _ms(t)
    sha = hashlib.sha256(data).hexdigest()

    page_text: dict[int, PageOcr] = {}
    engine_info = EngineInfo(name="pdfplumber", version=metadata.version("pdfplumber"))

    if detected.kind is SourceKind.PDF_TEXT:
        t = time.perf_counter()
        for p in read_text_pages(data):
            page_text[p.page] = PageOcr(p.text, 1.0)
        timings["text"] = _ms(t)
    else:
        engine = get_engine()
        if engine is None:
            raise OcrServiceError(
                ErrorCode.OCR_ENGINE_UNAVAILABLE,
                "Engine OCR cho ảnh/PDF scan chưa được cài (extra [ocr]).",
            )
        engine_info = EngineInfo(name=engine.name, version=engine.version)
        if detected.kind is SourceKind.IMAGE:
            images = {1: _decode_image(data)}
        else:
            # Mixed PDF: pages with a text layer keep using it.
            for p in read_text_pages(data, detected.text_pages):
                page_text[p.page] = PageOcr(p.text, 1.0)
            need = [n for n in range(1, detected.page_count + 1) if n not in page_text]
            t = time.perf_counter()
            images = _render_pages(data, need)
            timings["render"] = _ms(t)
        t = time.perf_counter()
        for n, image in images.items():
            page_text[n] = _ocr_page(engine, image)
        timings["ocr"] = _ms(t)

    t = time.perf_counter()
    records: list[EirRecord] = []
    synthetic = False
    for n in sorted(page_text):
        page_ocr = page_text[n]
        result = extract_fields(
            page_ocr.text,
            base_confidence=page_ocr.mean_confidence,
            line_confidences=page_ocr.line_confidences,
        )
        synthetic = synthetic or result.synthetic_marker
        checked = validate_fields(
            result.fields,
            extraction_errors=result.errors,
            confidence=result.confidence,
            now=now or datetime.now(UTC),
        )
        records.append(
            EirRecord(
                page=n,
                extracted_fields=result.fields,
                confidence_by_field=result.confidence,
                validation_errors=checked.errors,
                suggestions=checked.suggestions,
                needs_review_fields=checked.needs_review,
                can_confirm=checked.can_confirm,
            )
        )
    timings["extract"] = _ms(t)
    timings["total"] = _ms(started)
    return ExtractResponse(
        contract_version=CONTRACT_VERSION,
        file_id=file_id,
        content_sha256=sha,
        source_kind=detected.kind,
        page_count=detected.page_count,
        engine=engine_info,
        timings_ms=timings,
        synthetic_marker_detected=synthetic,
        records=records,
    )
