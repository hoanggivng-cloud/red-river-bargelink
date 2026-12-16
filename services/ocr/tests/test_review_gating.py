"""A correct check digit is not proof of a correct reading (plan list + time)."""

import json
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient

from bargelink_ocr import settings
from bargelink_ocr.app import app
from bargelink_ocr.pipeline import process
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
    "vehicle_mode": "barge",
}
NOT_PLANNED = "TGHU7599330"  # valid check digit


@pytest.fixture
def plan(tmp_path, monkeypatch):
    path = tmp_path / "planned.json"
    path.write_text(json.dumps({"containers": ["CSQU3054383"]}), encoding="utf-8")
    monkeypatch.setenv("BARGELINK_OCR_PLANNED_FILE", str(path))
    settings.reset_cache()
    yield path
    settings.reset_cache()


def run(confirmed=True, **overrides):
    fields = ExtractedFields(**{**GOOD, **overrides})
    return validate_fields(fields, now=NOW, event_time_confirmed=confirmed)


def test_valid_check_digit_but_not_in_plan_needs_review(plan):
    r = run(container_number=NOT_PLANNED)
    assert r.fields_ok  # nothing is wrong with the check digit
    assert r.review_required
    assert r.review_reasons == ["NOT_IN_PLAN"]
    assert "container_number" in r.needs_review


def test_planned_container_is_not_flagged(plan):
    r = run()
    assert not r.review_required and r.review_reasons == [] and r.can_confirm


def test_plan_change_is_picked_up_without_restart(plan):
    assert run(container_number=NOT_PLANNED).review_required
    plan.write_text(json.dumps({"containers": [NOT_PLANNED]}), encoding="utf-8")
    import os

    os.utime(plan, ns=(1, 2_000_000_000_000_000_000))
    assert not run(container_number=NOT_PLANNED).review_required


def test_missing_plan_flags_every_container(tmp_path, monkeypatch):
    monkeypatch.setenv("BARGELINK_OCR_PLANNED_FILE", str(tmp_path / "none.json"))
    settings.reset_cache()
    assert run().review_reasons == ["PLAN_UNAVAILABLE"]
    settings.reset_cache()


def test_can_confirm_is_never_true_until_the_time_is_confirmed(plan):
    r = run(confirmed=False)
    assert r.fields_ok and not r.can_confirm
    assert r.review_reasons == ["EVENT_TIME_UNCONFIRMED"]
    assert not r.review_required  # nothing suspicious about the data itself
    assert "event_time_utc" in r.needs_review
    assert run(confirmed=True).can_confirm


def test_extract_never_returns_a_confirmable_record(fixture):
    for name in ("icd_valid_barge", "port_valid_truck"):
        data, _ = fixture(name)
        record = process(data, "gate-1", now=NOW).records[0]
        assert record.can_confirm is False
        assert "EVENT_TIME_UNCONFIRMED" in record.review_reasons
        assert "event_time_utc" in record.needs_review_fields


def test_validate_endpoint_needs_the_explicit_confirmation(plan):
    client = TestClient(app)
    silent = client.post("/v1/validate", json={"extracted_fields": GOOD}).json()
    assert silent["can_confirm"] is False
    body = {"extracted_fields": GOOD, "event_time_confirmed": True}
    assert client.post("/v1/validate", json=body).json()["can_confirm"] is True


def test_bad_check_digit_stays_blocked_even_when_time_confirmed(plan):
    r = run(container_number="CSQU3054384")
    assert not r.can_confirm and r.review_reasons == []
