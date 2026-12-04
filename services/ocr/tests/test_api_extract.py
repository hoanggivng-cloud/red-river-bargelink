import hashlib
import json

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from bargelink_ocr import engine as engine_mod
from bargelink_ocr.app import app
from bargelink_ocr.engine import PageOcr, set_engine
from bargelink_ocr.errors import ErrorBody
from bargelink_ocr.limits import MAX_FILE_BYTES
from bargelink_ocr.schemas import ExtractResponse
from tools.synth_eir.generator import build_lines

client = TestClient(app)


def post(data: bytes, name="x.bin", file_id="file-1", ctype="application/octet-stream"):
    return client.post(
        "/v1/extract",
        files={"file": (name, data, ctype)},
        data={"file_id": file_id},
    )


@pytest.fixture(autouse=True)
def no_engine(monkeypatch):
    """Default: the [ocr] extra is 'not installed'."""
    set_engine(None)
    monkeypatch.setattr(engine_mod, "extras_installed", lambda: False)
    yield
    set_engine(None)


class FakeEngine:
    name = "fake-ocr"
    version = "0"

    def __init__(self, text: str, confidence: float = 0.9):
        self.text, self.confidence, self.calls = text, confidence, 0

    def read_page(self, image: Image.Image, hints=None) -> PageOcr:
        assert image.size[0] > 50
        self.calls += 1
        return PageOcr(self.text, self.confidence)


def test_pdf_text_valid_record_status_pending(fixture):
    data, gt = fixture("icd_valid_barge")
    r = post(data, "a.pdf", ctype="application/pdf")
    assert r.status_code == 200
    body = ExtractResponse.model_validate(r.json())
    assert body.source_kind.value == "pdf_text"
    assert body.content_sha256 == hashlib.sha256(data).hexdigest()
    assert body.file_id == "file-1"
    assert body.synthetic_marker_detected is True
    rec = body.records[0]
    assert rec.status.value == "pending"  # OCR never confirms
    assert rec.can_confirm is False  # a person must confirm the event time
    assert not any(e.blocking for e in rec.validation_errors)
    assert rec.review_reasons == ["EVENT_TIME_UNCONFIRMED"]
    assert rec.extracted_fields.container_number == gt["container_number"]
    assert body.timings_ms["total"] >= 0


def test_status_pending_even_when_everything_is_valid(fixture):
    data, _ = fixture("port_valid_truck")
    for rec in post(data).json()["records"]:
        assert rec["status"] == "pending"


def test_bad_check_digit_blocked(fixture):
    data, gt = fixture("icd_bad_check_digit")
    rec = post(data).json()["records"][0]
    assert rec["can_confirm"] is False
    assert any(e["code"] == "ISO6346_CHECK_DIGIT" for e in rec["validation_errors"])
    assert rec["extracted_fields"]["container_number"] == gt["container_number"]
    assert rec["suggestions"] == []


def test_missing_time_blocked(fixture):
    data, _ = fixture("icd_missing_time")
    rec = post(data).json()["records"][0]
    assert rec["can_confirm"] is False
    assert rec["extracted_fields"]["event_time_utc"] is None


def test_idempotent_same_file_same_result(fixture):
    data, _ = fixture("icd_valid_barge")
    a, b = post(data).json(), post(data).json()
    assert a["content_sha256"] == b["content_sha256"]
    assert a["records"] == b["records"]


def test_no_plate_or_vehicle_name_in_response(fixture):
    data, gt = fixture("icd_valid_barge")
    assert gt["vehicle_name"] not in json.dumps(post(data).json())


@pytest.mark.parametrize("name", ["icd_scan_pdf", "port_image_jpg"])
def test_engine_unavailable_returns_503_not_fake_result(fixture, name):
    data, _ = fixture(name)
    r = post(data)
    assert r.status_code == 503
    assert ErrorBody.model_validate(r.json()).code.value == "OCR_ENGINE_UNAVAILABLE"
    assert "records" not in r.json()


@pytest.mark.parametrize("name", ["icd_scan_pdf", "port_image_jpg"])
def test_scan_and_image_use_engine_when_available(fixture, name):
    data, gt = fixture(name)
    engine = FakeEngine("\n".join(build_lines(gt)), confidence=0.95)
    set_engine(engine)
    r = post(data)
    assert r.status_code == 200
    rec = r.json()["records"][0]
    assert engine.calls == 1
    assert r.json()["engine"]["name"] == "fake-ocr"
    assert rec["extracted_fields"]["container_number"] == gt["container_number"]
    assert rec["status"] == "pending"
    assert rec["confidence_by_field"]["container_number"] == 0.95


def test_low_engine_confidence_marks_review_but_not_blocking(fixture):
    data, gt = fixture("port_image_jpg")
    set_engine(FakeEngine("\n".join(build_lines(gt)), confidence=0.4))
    rec = post(data).json()["records"][0]
    assert "container_number" in rec["needs_review_fields"]
    assert rec["can_confirm"] is False
    assert not any(e["blocking"] for e in rec["validation_errors"])


def test_field_confidence_uses_its_own_supporting_ocr_line(fixture):
    data, gt = fixture("port_image_jpg")
    lines = build_lines(gt)
    scores = tuple(0.3 if "Container No" in line else 0.99 for line in lines)

    class LineEngine(FakeEngine):
        def read_page(self, image, hints=None):
            return PageOcr("\n".join(lines), 0.95, scores)

    set_engine(LineEngine(""))
    rec = post(data).json()["records"][0]
    assert rec["confidence_by_field"]["container_number"] == 0.3
    assert rec["confidence_by_field"]["issuer_code"] == 0.99
    assert "container_number" in rec["needs_review_fields"]
    assert "issuer_code" not in rec["needs_review_fields"]


def test_engine_exception_becomes_422(fixture):
    class Boom(FakeEngine):
        def read_page(self, image, hints=None):
            raise RuntimeError("model crashed with secret text")

    data, _ = fixture("port_image_jpg")
    set_engine(Boom(""))
    r = post(data)
    assert r.status_code == 422
    assert "secret" not in r.text


def test_unsupported_media_type():
    r = post(b"just text", "evil.pdf", ctype="application/pdf")
    assert r.status_code == 400
    assert r.json()["code"] == "UNSUPPORTED_MEDIA_TYPE"


def test_file_too_large():
    r = post(b"%PDF-" + b"0" * (MAX_FILE_BYTES + 10))
    assert r.status_code == 413
    assert r.json()["code"] == "FILE_TOO_LARGE"


def test_corrupt_pdf_unreadable():
    r = post(b"%PDF-1.4\nbroken")
    assert r.status_code == 422
    assert r.json()["code"] == "UNREADABLE_DOCUMENT"


@pytest.mark.parametrize("file_id", ["../etc/passwd", "a b", "", "x" * 129, "a/b"])
def test_bad_file_id_rejected(fixture, file_id):
    data, _ = fixture("icd_valid_barge")
    r = post(data, file_id=file_id)
    assert r.status_code == 422
    assert r.json()["code"] == "INVALID_REQUEST"


def test_missing_file_field():
    r = client.post("/v1/extract", data={"file_id": "x"})
    assert r.status_code == 422
    assert r.json()["code"] == "INVALID_REQUEST"
