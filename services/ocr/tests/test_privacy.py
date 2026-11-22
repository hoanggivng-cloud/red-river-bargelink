"""Plates, drivers and customer names must never leave the service."""

import io
import json
import logging
import re
from pathlib import Path

import pdfplumber
import pytest
from fastapi.testclient import TestClient
from fpdf import FPDF

from bargelink_ocr.app import app
from bargelink_ocr.extract import extract_fields
from bargelink_ocr.pipeline import process
from tools.synth_eir.generator import BANNER

ROOT = Path(__file__).resolve().parents[1]
PLATE_LIKE = re.compile(
    r"(?<![A-Za-z0-9])\d{2}[A-Z]{1,2}[- ]?\d{3,5}(?:[.\-]\d{2})?(?![A-Za-z0-9])"
)
# Deliberately fake values (not tied to any real vehicle or company).
SECRETS = ["99Z-000.00", "98LD-123.45", "NGUYEN VAN TEST", "CONG TY KHACH TEST"]


def make_pdf_with_personal_data() -> bytes:
    lines = [
        "PHIEU GIAO NHAN CONTAINER",
        BANNER,
        "Noi phat / Issuer: ICD001 - ICD QUE VO (MAU)",
        "Loai giao dich / Transaction: XUAT ICD (GATE-OUT)",
        "So container / Container No: CSQU3054383",
        "Kich co/loai / Size-Type: 22G1",
        "Ngay gio / Date-Time: 12/10/2026 08:35",
        "Phuong tien / Vehicle: XE TAI 99Z-000.00",
        "Bien so / Plate: 98LD-123.45",
        "Tai xe / Driver: NGUYEN VAN TEST",
        "Khach hang / Customer: CONG TY KHACH TEST",
        "Ghi chu: xe 98LD-123.45 vao cong luc 08:30",
    ]
    pdf = FPDF(unit="mm", format=(148, 210))
    pdf.add_page()
    pdf.set_font("Helvetica", size=10)
    for i, line in enumerate(lines):
        pdf.set_xy(10, 10 + 8 * i)
        pdf.cell(0, 6, line)
    return bytes(pdf.output())


def test_pdf_really_contains_the_secrets():
    """Guard: the test input must contain what we claim to hide."""
    with pdfplumber.open(io.BytesIO(make_pdf_with_personal_data())) as doc:
        text = doc.pages[0].extract_text() or ""
    for secret in SECRETS:
        assert secret in text


def test_response_has_no_plate_driver_or_customer():
    response = process(make_pdf_with_personal_data(), "privacy-1")
    dump = response.model_dump_json()
    for secret in SECRETS:
        assert secret not in dump
    assert PLATE_LIKE.search(dump) is None
    rec = response.records[0]
    assert rec.extracted_fields.vehicle_mode.value == "truck"  # still classified
    assert rec.extracted_fields.container_number == "CSQU3054383"


def test_http_response_has_no_secrets():
    client = TestClient(app)
    r = client.post(
        "/v1/extract",
        files={"file": ("a.pdf", make_pdf_with_personal_data(), "application/pdf")},
        data={"file_id": "privacy-2"},
    )
    assert r.status_code == 200
    for secret in SECRETS:
        assert secret not in r.text


def test_logs_have_no_secrets(caplog):
    caplog.set_level(logging.DEBUG)
    process(make_pdf_with_personal_data(), "privacy-3")
    client = TestClient(app)
    client.post(
        "/v1/extract",
        files={"file": ("a.pdf", make_pdf_with_personal_data(), "application/pdf")},
        data={"file_id": "privacy-4"},
    )
    for secret in SECRETS:
        assert secret not in caplog.text
    assert "CSQU3054383" not in caplog.text  # document content is not logged at all


def test_extraction_result_object_has_no_secrets():
    result = extract_fields(
        "Container No: CSQU3054383\nBien so: 98LD-123.45\nTai xe: NGUYEN VAN TEST"
    )
    dump = json.dumps(result.fields.model_dump(mode="json"))
    assert "98LD" not in dump and "NGUYEN" not in dump


def test_schema_has_no_personal_data_fields():
    from bargelink_ocr.schemas import ExtractedFields

    names = " ".join(ExtractedFields.model_fields).lower()
    for word in ("plate", "bien_so", "driver", "customer", "khach", "name"):
        assert word not in names


@pytest.mark.parametrize("folder", ["datasets", "tests/fixtures", "contract"])
def test_repo_data_has_no_plate_like_strings(folder):
    checked = 0
    for path in (ROOT / folder).rglob("*"):
        if path.suffix == ".json" or path.suffix == ".csv":
            text = path.read_text(encoding="utf-8")
            assert PLATE_LIKE.search(text) is None, path.name
            checked += 1
        elif path.suffix == ".pdf" and path.stat().st_size < 50_000:
            with pdfplumber.open(path) as doc:
                text = "\n".join(p.extract_text() or "" for p in doc.pages)
            assert PLATE_LIKE.search(text) is None, path.name
            checked += 1
    assert checked > 0
