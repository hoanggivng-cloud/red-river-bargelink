import io
import os
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from bargelink_ocr.app import app
from bargelink_ocr.engine import PageOcr
from bargelink_ocr.limits import MAX_IMAGE_PIXELS

client = TestClient(app)


def post(data: bytes, name="x.pdf", ctype="application/pdf", file_id="sec-1"):
    return client.post(
        "/v1/extract",
        files={"file": (name, data, ctype)},
        data={"file_id": file_id},
    )


def test_pixel_bomb_png_rejected_without_decoding():
    side = int(MAX_IMAGE_PIXELS**0.5) + 100  # just over the limit
    buf = io.BytesIO()
    Image.new("1", (side, side)).save(buf, format="PNG")  # tiny file, huge canvas
    assert len(buf.getvalue()) < 1_000_000
    r = post(buf.getvalue(), "bomb.png", "image/png")
    assert r.status_code == 413
    assert r.json()["code"] == "FILE_TOO_LARGE"


def test_oversized_pdf_page_rejected_before_rasterization(monkeypatch):
    from fpdf import FPDF

    from bargelink_ocr import pipeline

    pdf = FPDF(unit="mm", format=(2000, 2000))
    pdf.add_page()
    monkeypatch.setattr(
        pipeline, "get_engine", lambda: SimpleNamespace(name="test", version="0")
    )
    response = post(bytes(pdf.output()))
    assert response.status_code == 413
    assert response.json()["code"] == "FILE_TOO_LARGE"


def test_pdf_raster_error_is_private_422(monkeypatch, fixture):
    from bargelink_ocr import pipeline

    def broken(*args, **kwargs):
        raise RuntimeError("sensitive PDF bytes")

    data, _ = fixture("icd_scan_pdf")
    monkeypatch.setattr(
        pipeline, "get_engine", lambda: SimpleNamespace(name="test", version="0")
    )
    monkeypatch.setattr("pdfplumber.page.Page.to_image", broken)
    response = post(data)
    assert response.status_code == 422
    assert response.json()["code"] == "UNREADABLE_DOCUMENT"
    assert "sensitive" not in response.text


@pytest.mark.parametrize(
    ("data", "ctype"),
    [
        (b"MZ\x90\x00" + b"\x00" * 64, "application/pdf"),  # exe claiming to be PDF
        (b"<?xml version='1.0'?><svg/>", "image/png"),
        (b"#!/bin/sh\necho hi\n", "application/pdf"),
        (b"PK\x03\x04" + b"\x00" * 30, "application/pdf"),  # zip/docx
        (b"GIF89a\x01\x00\x01\x00", "image/jpeg"),
    ],
)
def test_content_decides_not_declared_type(data, ctype):
    r = post(data, "invoice.pdf", ctype)
    assert r.status_code == 400
    assert r.json()["code"] == "UNSUPPORTED_MEDIA_TYPE"


def test_real_pdf_with_wrong_declared_type_still_processed(fixture):
    data, _ = fixture("icd_valid_barge")
    assert post(data, "photo.png", "image/png").status_code == 200


def test_filename_is_never_used_for_storage(fixture, tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    data, _ = fixture("icd_valid_barge")
    r = post(data, "../../../evil/../name.pdf")
    assert r.status_code == 200
    assert os.listdir(tmp_path) == []
    assert "evil" not in r.text and "name.pdf" not in r.text


def test_error_bodies_do_not_echo_input():
    r = post(b"secret-content-12345 should not be echoed")
    assert "secret-content" not in r.text
    r = client.post("/v1/extract", data={"file_id": "../secret-id-1"})
    assert "secret-id" not in r.text


def test_file_id_is_not_trusted_as_a_path(fixture):
    data, _ = fixture("icd_valid_barge")
    for bad in ("../x", "..\\x", "a/b", "file id", "x" * 200):
        assert post(data, file_id=bad).status_code == 422


def test_truncated_inputs_do_not_crash_the_service():
    for blob in (b"%PDF-", b"%PDF-1.7\n%%EOF", b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n"):
        r = post(blob)
        assert r.status_code in (400, 422)
        assert "code" in r.json()
    assert client.get("/health").json() == {"status": "ok"}


def _fake_engine():
    return SimpleNamespace(
        name="test", version="0", read_page=lambda image, hints=None: PageOcr("", 0.0)
    )


def _jpeg_and_png() -> dict[str, bytes]:
    out = {}
    for fmt in ("JPEG", "PNG"):
        buf = io.BytesIO()
        Image.effect_noise((600, 400), 80).convert("RGB").save(buf, format=fmt)
        out[fmt] = buf.getvalue()
    return out


@pytest.mark.parametrize("fmt", ["JPEG", "PNG"])
@pytest.mark.parametrize("keep", [0.9, 0.5, 0.1])
def test_truncated_image_with_valid_header_is_422(monkeypatch, fmt, keep):
    """The header passes detection but decoding fails: must not become a 500."""
    from bargelink_ocr import pipeline

    monkeypatch.setattr(pipeline, "get_engine", _fake_engine)
    data = _jpeg_and_png()[fmt]
    response = post(data[: int(len(data) * keep)], "cut.img", "image/jpeg")
    assert response.status_code == 422
    assert response.json()["code"] == "UNREADABLE_DOCUMENT"


@pytest.mark.parametrize("side", [12000, 20000])
def test_extremely_large_image_is_413_not_500(side):
    """Beyond Pillow's own bomb threshold Image.open raises a different error."""
    buf = io.BytesIO()
    previous = Image.MAX_IMAGE_PIXELS
    Image.new("1", (side, side)).save(buf, format="PNG")
    assert Image.MAX_IMAGE_PIXELS == previous
    response = post(buf.getvalue(), "huge.png", "image/png")
    assert response.status_code == 413
    assert response.json()["code"] == "FILE_TOO_LARGE"
