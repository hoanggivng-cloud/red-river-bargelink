from datetime import UTC, datetime

import pytest

from bargelink_ocr.extract import extract_fields
from bargelink_ocr.pdf_text import read_text_pages
from bargelink_ocr.schemas import ExtractedFields
from bargelink_ocr.validation import validate_fields

NOW = datetime(2026, 11, 14, tzinfo=UTC)
GOOD = {
    "container_number": "CSQU3054383",
    "size_type_code": "22G1",
    "teu": 1,
    "issuer_code": "ICD001",
    "transaction_type": "GATE_OUT",
    "event_time_utc": "2026-10-12T01:35:00Z",
    "event_time_raw": "12/10/2026 08:35",
    "vehicle_mode": "barge",
}


def run(**overrides):
    fields = ExtractedFields(**{**GOOD, **overrides})
    return validate_fields(fields, now=NOW, event_time_confirmed=True)


def codes(result):
    return [e.code for e in result.errors]


def test_good_record_can_confirm():
    r = run()
    assert r.errors == [] and r.can_confirm and r.suggestions == []


@pytest.mark.parametrize("bad", ["CSQU3054384", "CSQU3054380", "MSCU6639871"])
def test_wrong_check_digit_blocks(bad):
    r = run(container_number=bad)
    assert codes(r) == ["ISO6346_CHECK_DIGIT"]
    assert not r.can_confirm
    assert "container_number" in r.needs_review


@pytest.mark.parametrize("bad", ["CSQU305438", "CSQA3054383", "csqu3054383", "X"])
def test_bad_syntax_blocks(bad):
    r = run(container_number=bad)
    assert codes(r) == ["ISO6346_SYNTAX"]
    assert not r.can_confirm


def test_lookalike_gives_suggestion_but_still_blocks_and_does_not_mutate():
    fields = ExtractedFields(**{**GOOD, "container_number": "CSQU3O54383"})
    r = validate_fields(fields, now=NOW)
    assert not r.can_confirm
    assert [s.value for s in r.suggestions] == ["CSQU3054383"]
    assert fields.container_number == "CSQU3O54383"


def test_wrong_check_digit_without_lookalike_has_no_suggestion():
    assert run(container_number="CSQU3054384").suggestions == []


def test_missing_fields_block():
    r = validate_fields(ExtractedFields(), now=NOW)
    assert codes(r).count("MISSING_FIELD") == 5
    assert not r.can_confirm


def test_unknown_issuer_blocks():
    assert codes(run(issuer_code="CANG LA")) == ["UNKNOWN_ISSUER"]
    assert not run(issuer_code="CANG LA").can_confirm


@pytest.mark.parametrize(
    ("size", "teu", "code"),
    [
        ("22R1", 1, "OUT_OF_SCOPE_EQUIPMENT"),
        ("L5G1", None, "OUT_OF_SCOPE_EQUIPMENT"),
        ("ZZZ", None, "UNKNOWN_SIZE_TYPE"),
        ("42G1", 1, "TEU_MISMATCH"),
    ],
)
def test_equipment_rules(size, teu, code):
    r = run(size_type_code=size, teu=teu)
    assert codes(r) == [code]
    assert not r.can_confirm


@pytest.mark.parametrize("when", ["2019-12-31T23:59:59Z", "2030-01-01T00:00:00Z"])
def test_time_out_of_range_blocks(when):
    r = run(event_time_utc=when)
    assert codes(r) == ["TIME_OUT_OF_RANGE"]
    assert not r.can_confirm


def test_unknown_vehicle_warns_but_does_not_block():
    r = run(vehicle_mode="unknown")
    assert codes(r) == ["VEHICLE_UNKNOWN"]
    assert r.errors[0].blocking is False
    assert r.can_confirm


def test_low_confidence_goes_to_review_without_blocking():
    r = validate_fields(
        ExtractedFields(**GOOD),
        confidence={"container_number": 0.5},
        now=NOW,
        event_time_confirmed=True,
    )
    assert r.needs_review == ["container_number"]
    assert r.can_confirm


def test_extraction_errors_are_not_duplicated():
    result = extract_fields("Ngay gio: 31/02/2026 08:35\nContainer No: CSQU3054383")
    r = validate_fields(
        result.fields, extraction_errors=result.errors, confidence=result.confidence
    )
    assert codes(r).count("INVALID_TIME") == 1
    assert "MISSING_FIELD" in codes(r)  # other fields are missing
    assert [e.field for e in r.errors].count("event_time_utc") == 1


def test_fixture_bad_check_digit_blocks(fixture):
    data, gt = fixture("icd_bad_check_digit")
    result = extract_fields(read_text_pages(data)[0].text)
    r = validate_fields(result.fields, extraction_errors=result.errors, now=NOW)
    assert gt["expected_can_confirm"] is False
    assert not r.can_confirm
    assert "ISO6346_CHECK_DIGIT" in codes(r)


def test_fixture_missing_time_blocks(fixture):
    data, _ = fixture("icd_missing_time")
    result = extract_fields(read_text_pages(data)[0].text)
    r = validate_fields(result.fields, extraction_errors=result.errors, now=NOW)
    assert not r.can_confirm and "MISSING_FIELD" in codes(r)


@pytest.mark.parametrize("name", ["icd_valid_barge", "port_valid_truck"])
def test_valid_fixtures_can_confirm(fixture, name):
    data, _ = fixture(name)
    result = extract_fields(read_text_pages(data)[0].text)
    r = validate_fields(
        result.fields,
        extraction_errors=result.errors,
        now=NOW,
        event_time_confirmed=True,
    )
    assert r.can_confirm, codes(r)


def test_naive_reference_time_is_treated_as_utc():
    naive = datetime(2026, 11, 14)  # no tzinfo: must not crash
    r = validate_fields(ExtractedFields(**GOOD), now=naive, event_time_confirmed=True)
    assert r.can_confirm
