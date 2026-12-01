"""Real OCR engine tests. Skipped unless the [ocr] extra is installed."""

import io

import pytest
from PIL import Image

pytest.importorskip("cv2", reason="OpenCV (extra [ocr]) not installed")
pytest.importorskip("paddleocr", reason="PaddleOCR (extra [ocr]) not installed")

from bargelink_ocr.engine import get_engine  # noqa: E402
from bargelink_ocr.pipeline import process  # noqa: E402


@pytest.fixture(scope="module")
def engine():
    eng = get_engine()
    assert eng is not None
    return eng


def run(data: bytes):
    return process(data, "engine-test")


def test_engine_identity(engine):
    assert engine.name == "paddleocr"
    assert engine.version


def test_jpeg_image_is_read_correctly(engine, fixture):
    data, gt = fixture("port_image_jpg")
    response = run(data)
    f = response.records[0].extracted_fields
    assert response.engine.name == "paddleocr"
    assert f.container_number == gt["container_number"]
    assert f.issuer_code == gt["issuer_code"]
    assert f.transaction_type.value == gt["transaction_type"]
    assert f.event_time_utc == gt["event_time_utc"]
    assert response.records[0].status.value == "pending"


def test_scanned_pdf_is_read_correctly(engine, fixture):
    data, gt = fixture("icd_scan_pdf")
    response = run(data)
    assert response.source_kind.value == "pdf_scan"
    assert (
        response.records[0].extracted_fields.container_number == gt["container_number"]
    )


@pytest.mark.parametrize("degrees", [90, 180, 270])
def test_rotated_photo_is_still_read(engine, fixture, degrees):
    data, gt = fixture("port_image_jpg")
    img = Image.open(io.BytesIO(data)).rotate(degrees, expand=True, fillcolor="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    f = run(buf.getvalue()).records[0].extracted_fields
    assert f.container_number == gt["container_number"]


def test_bad_check_digit_photo_is_blocked_after_ocr(engine, fixture):
    """A defective synthetic receipt must stay blocked even after OCR."""
    from tools.synth_eir.generator import generate_sample

    sample = generate_sample(
        20261114, 31, source_kind="image", image_format="jpg", defect="bad_check_digit"
    )
    record = run(sample.content).records[0]
    assert record.can_confirm is False
    assert record.status.value == "pending"
