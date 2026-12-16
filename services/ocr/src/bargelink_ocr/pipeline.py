"""EIR extraction pipeline: detect -> read text / OCR -> extract -> validate.

The result is always ``pending``; nothing here confirms or auto-corrects a value.
A second recognition pass may replace an unreadable container number with a new
*reading* of the same line, which is then flagged SECOND_PASS_READ for review.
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

from bargelink_ocr import settings
from bargelink_ocr.detect import Detected, detect
from bargelink_ocr.engine import OcrEngine, PageOcr, ReadHints, get_engine
from bargelink_ocr.errors import ErrorCode, OcrServiceError
from bargelink_ocr.extract import ExtractionResult, extract_fields
from bargelink_ocr.extract.fields import CONTAINER_TOKEN, INLINE_LABELS, LABELS
from bargelink_ocr.extract.normalize import norm
from bargelink_ocr.iso6346 import validate_container_number
from bargelink_ocr.limits import MAX_IMAGE_PIXELS
from bargelink_ocr.masking import sensitive_boxes, storage_dir, store_masked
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
MASK_DPI = 150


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


def _render_pages(
    data: bytes, pages: list[int], dpi: int = SCAN_DPI
) -> dict[int, Image.Image]:
    out: dict[int, Image.Image] = {}
    try:
        with pdfplumber.open(io.BytesIO(data)) as doc:
            for n in pages:
                page = doc.pages[n - 1]
                if (page.width * dpi / 72) * (
                    page.height * dpi / 72
                ) > MAX_IMAGE_PIXELS:
                    raise OcrServiceError(
                        ErrorCode.FILE_TOO_LARGE,
                        "Trang PDF có quá nhiều điểm ảnh khi raster hóa (25 MP).",
                    )
                out[n] = page.to_image(resolution=dpi).original.convert("RGB")
    except OcrServiceError:
        raise
    except Exception as exc:
        raise OcrServiceError(
            ErrorCode.UNREADABLE_DOCUMENT, "Không raster hóa được trang PDF."
        ) from exc
    return out


UPRIGHT_HEADERS = (
    "PHIEU GIAO NHAN",
    "EQUIPMENT INTERCHANGE",
    "CANG HAI PHONG",
    "ICD QUE VO",
    "TAN VU",
    "LACH HUYEN",
)


def _looks_upright(text: str) -> bool:
    """At least two upright EIR cues (line-start/inline field labels or headers)."""
    lines = [norm(line) for line in text.splitlines()]
    found = 0
    for key, synonyms in LABELS.items():
        if any(line.startswith(s) for line in lines for s in synonyms):
            found += 1
            continue
        inline = INLINE_LABELS.get(key, ())
        if any(
            re.search(rf"(?<![A-Z0-9]){re.escape(s)}(?![A-Z0-9])", line)
            for line in lines
            for s in inline
        ):
            found += 1
    joined = "\n".join(lines)
    found += sum(1 for header in UPRIGHT_HEADERS if header in joined)
    return found >= 2


def _is_complete(text: str) -> bool:
    """Every required field was found and the container number checks out."""
    f = extract_fields(text).fields
    return bool(
        f.container_number
        and validate_container_number(f.container_number)
        and f.size_type_code
        and f.issuer_code
        and f.transaction_type
        and f.event_time_utc
    )


def _ocr_page(engine: OcrEngine, image: Image.Image) -> PageOcr:
    hints = ReadHints(
        is_upright=_looks_upright,
        is_complete=_is_complete,
        # Every line unless the ROI shortcut is opted in (BARGELINK_OCR_ROI=1);
        # masking and second-container detection need every line.
        read_all=storage_dir() is not None or not settings.roi_enabled(),
    )
    try:
        return engine.read_page(image, hints)
    except Exception as exc:
        raise OcrServiceError(
            ErrorCode.UNREADABLE_DOCUMENT, "Engine OCR không đọc được trang này."
        ) from exc


def _second_pass(engine: OcrEngine, page: PageOcr, result: ExtractionResult) -> bool:
    """Re-read the container line once if the first reading does not check out.

    Replaces the value only when the new readings agree on exactly one number
    that has the right shape and a correct check digit.
    """
    reread = getattr(engine, "reread", None)
    raw = result.raw_container
    first = result.fields.container_number
    if reread is None or page.image is None or raw is None:
        return False
    if first is not None and validate_container_number(first):
        return False
    row = next(
        (r for r in page.rows if raw in re.sub(r"[^A-Z0-9]", "", norm(r.text))), None
    )
    if row is None:
        return False
    try:
        readings = reread(page.image, row.box)
    except Exception:  # the second attempt is optional
        return False
    candidates: dict[str, float] = {}
    for text, score in readings:
        for match in CONTAINER_TOKEN.finditer(norm(text)):
            number = re.sub(r"[^A-Z0-9]", "", match.group(0))
            if validate_container_number(number):
                candidates[number] = max(score, candidates.get(number, 0.0))
    if len(candidates) != 1:
        return False
    number, score = next(iter(candidates.items()))
    result.fields = result.fields.model_copy(update={"container_number": number})
    result.confidence["container_number"] = score
    return True


def _mask_pdf_text_pages(data: bytes, pages: list[int], sha: str) -> dict[int, str]:
    stored: dict[int, str] = {}
    images = _render_pages(data, pages, MASK_DPI)
    scale = MASK_DPI / 72
    with pdfplumber.open(io.BytesIO(data)) as doc:
        for n in pages:
            lines = [
                (
                    line["text"],
                    (
                        line["x0"] * scale,
                        line["top"] * scale,
                        line["x1"] * scale,
                        line["bottom"] * scale,
                    ),
                )
                for line in doc.pages[n - 1].extract_text_lines()
            ]
            name = store_masked(images[n], sensitive_boxes(lines), sha, n)
            if name:
                stored[n] = name
    return stored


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
    engine: OcrEngine | None = None
    text_layer_pages: list[int] = []
    engine_info = EngineInfo(name="pdfplumber", version=metadata.version("pdfplumber"))

    if detected.kind is SourceKind.PDF_TEXT:
        t = time.perf_counter()
        for p in read_text_pages(data):
            page_text[p.page] = PageOcr(p.text, 1.0)
            text_layer_pages.append(p.page)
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
                text_layer_pages.append(p.page)
            need = [n for n in range(1, detected.page_count + 1) if n not in page_text]
            t = time.perf_counter()
            images = _render_pages(data, need)
            timings["render"] = _ms(t)
        t = time.perf_counter()
        for n, image in images.items():
            page_text[n] = _ocr_page(engine, image)
        timings["ocr"] = _ms(t)

    t = time.perf_counter()
    stored: dict[int, str] = {}
    if storage_dir() is not None and text_layer_pages:
        stored = _mask_pdf_text_pages(data, text_layer_pages, sha)
    records: list[EirRecord] = []
    synthetic = False
    for n in sorted(page_text):
        page_ocr = page_text[n]
        result = extract_fields(
            page_ocr.text,
            base_confidence=page_ocr.mean_confidence,
            line_confidences=page_ocr.line_confidences,
        )
        reread = engine is not None and _second_pass(engine, page_ocr, result)
        synthetic = synthetic or result.synthetic_marker
        checked = validate_fields(
            result.fields,
            extraction_errors=result.errors,
            confidence=result.confidence,
            now=now or datetime.now(UTC),
            raw_container=result.raw_container,
            second_pass=reread,
            multiple_containers=result.multiple_containers,
        )
        if page_ocr.image is not None:
            name = store_masked(
                page_ocr.image,
                sensitive_boxes([(r.text, r.box) for r in page_ocr.rows]),
                sha,
                n,
            )
            if name:
                stored[n] = name
        records.append(
            EirRecord(
                page=n,
                extracted_fields=result.fields,
                confidence_by_field=result.confidence,
                validation_errors=checked.errors,
                suggestions=checked.suggestions,
                needs_review_fields=checked.needs_review,
                review_required=checked.review_required,
                review_reasons=checked.review_reasons,
                can_confirm=checked.can_confirm,
                masked_image=stored.get(n),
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
