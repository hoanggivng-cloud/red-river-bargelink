import io

import pytest
from PIL import Image

from bargelink_ocr.detect import detect
from bargelink_ocr.errors import ErrorCode, OcrServiceError
from bargelink_ocr.limits import MAX_FILE_BYTES, MAX_PDF_PAGES
from bargelink_ocr.schemas import SourceKind


def test_pdf_with_text_layer(fixture):
    data, _ = fixture("icd_valid_barge")
    d = detect(data)
    assert d.kind is SourceKind.PDF_TEXT
    assert d.page_count == 1
    assert d.text_pages == (1,)


def test_scanned_pdf_has_no_text_layer(fixture):
    data, _ = fixture("icd_scan_pdf")
    d = detect(data)
    assert d.kind is SourceKind.PDF_SCAN
    assert d.text_pages == ()


def test_jpeg_image(fixture):
    data, _ = fixture("port_image_jpg")
    d = detect(data)
    assert d.kind is SourceKind.IMAGE
    assert d.media_type == "image/jpeg"


def test_png_image():
    buf = io.BytesIO()
    Image.new("RGB", (40, 30), "white").save(buf, format="PNG")
    d = detect(buf.getvalue())
    assert d.kind is SourceKind.IMAGE
    assert d.media_type == "image/png"


def test_extension_is_irrelevant_text_renamed_pdf_rejected():
    with pytest.raises(OcrServiceError) as e:
        detect(b"hello, this is not a pdf")
    assert e.value.code is ErrorCode.UNSUPPORTED_MEDIA_TYPE
    assert e.value.status_code == 400


@pytest.mark.parametrize(
    "data",
    [b"", b"MZ\x90\x00" + b"\x00" * 100, b"GIF89a" + b"\x00" * 20, b"<html></html>"],
)
def test_other_formats_rejected(data):
    with pytest.raises(OcrServiceError) as e:
        detect(data)
    assert e.value.code is ErrorCode.UNSUPPORTED_MEDIA_TYPE


def test_truncated_pdf_unreadable():
    with pytest.raises(OcrServiceError) as e:
        detect(b"%PDF-1.4\nnot really a pdf")
    assert e.value.code is ErrorCode.UNREADABLE_DOCUMENT
    assert e.value.status_code == 422


def test_corrupt_jpeg_unreadable():
    with pytest.raises(OcrServiceError) as e:
        detect(b"\xff\xd8\xff\xe0" + b"\x00" * 50)
    assert e.value.code is ErrorCode.UNREADABLE_DOCUMENT


def test_file_too_large():
    with pytest.raises(OcrServiceError) as e:
        detect(b"%PDF-" + b"0" * MAX_FILE_BYTES)
    assert e.value.code is ErrorCode.FILE_TOO_LARGE
    assert e.value.status_code == 413


def test_too_many_pages(fixture):
    from fpdf import FPDF

    pdf = FPDF()
    for _ in range(MAX_PDF_PAGES + 1):
        pdf.add_page()
        pdf.set_font("Helvetica", size=12)
        pdf.cell(0, 10, "page with enough text to count as a text layer")
    with pytest.raises(OcrServiceError) as e:
        detect(bytes(pdf.output()))
    assert e.value.code is ErrorCode.TOO_MANY_PAGES


def test_mixed_pdf_counts_as_scan():
    from fpdf import FPDF

    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("Helvetica", size=12)
    pdf.cell(0, 10, "this page has a real text layer with many characters")
    pdf.add_page()  # blank page: no text layer
    d = detect(bytes(pdf.output()))
    assert d.kind is SourceKind.PDF_SCAN
    assert d.text_pages == (1,)
