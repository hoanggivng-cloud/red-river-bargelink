import json

import pytest

from bargelink_ocr.extract import extract_fields
from bargelink_ocr.pdf_text import read_text_pages
from bargelink_ocr.redaction import REDACTED, redact_text

# Deliberately fake plate-shaped strings (not tied to any vehicle).
FAKE_PLATES = ["29C-123.45", "30A12345", "15H 012.34", "99Z-000.00", "98LD-123.45"]


@pytest.mark.parametrize("plate", FAKE_PLATES)
def test_plate_shapes_removed(plate):
    out = redact_text(f"Xe so {plate} da vao cong")
    assert plate not in out
    assert REDACTED in out


def test_sensitive_labelled_lines_removed():
    text = (
        "Bien so: SOMETHING 1\nTai xe: ten tai xe\nKhach hang: Cong ty X\n"
        "Customer: ACME\nTen PT/bien so / Name-Plate: SYN-0007"
    )
    out = redact_text(text)
    for secret in ("SOMETHING", "ten tai xe", "Cong ty X", "ACME", "SYN-0007"):
        assert secret not in out
    assert out.count(REDACTED) == 5


def test_useful_values_survive():
    text = (
        "So container: CSQU3054383\nKich co: 22G1 40HC\n"
        "Ngay gio: 12/10/2026 08:35\nNoi phat: ICD001"
    )
    assert redact_text(text) == text


def test_plate_never_reaches_extracted_fields_or_dump():
    text = "Container No: CSQU3054383\nPhuong tien: XE TAI 29C-123.45\nTai xe: AAA BBB"
    result = extract_fields(text)
    dump = json.dumps(result.fields.model_dump(mode="json"), ensure_ascii=False)
    assert "29C" not in dump and "123.45" not in dump and "AAA" not in dump
    assert result.fields.vehicle_mode.value == "truck"


def test_fixture_vehicle_name_not_in_output(fixture):
    data, gt = fixture("icd_valid_barge")
    result = extract_fields(read_text_pages(data)[0].text)
    dump = json.dumps(result.fields.model_dump(mode="json"))
    assert gt["vehicle_name"] not in dump
