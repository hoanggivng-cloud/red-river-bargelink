from fastapi.testclient import TestClient

from bargelink_ocr.app import app

client = TestClient(app)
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


def post(fields):
    body = {"extracted_fields": fields, "event_time_confirmed": True}
    return client.post("/v1/validate", json=body)


def test_valid_after_user_edit():
    body = post(GOOD).json()
    assert body["can_confirm"] is True and body["validation_errors"] == []
    assert body["contract_version"] == "0.3-proposed"


def test_user_fixes_wrong_number_then_can_confirm():
    bad = post({**GOOD, "container_number": "CSQU3O54383"}).json()
    assert bad["can_confirm"] is False
    assert bad["suggestions"][0]["value"] == "CSQU3054383"
    fixed = post({**GOOD, "container_number": bad["suggestions"][0]["value"]}).json()
    assert fixed["can_confirm"] is True


def test_wrong_check_digit_cannot_confirm():
    body = post({**GOOD, "container_number": "CSQU3054384"}).json()
    assert body["can_confirm"] is False
    assert body["validation_errors"][0]["code"] == "ISO6346_CHECK_DIGIT"


def test_unknown_field_is_rejected_so_plates_cannot_be_sent():
    r = post({**GOOD, "license_plate": "29C-123.45"})
    assert r.status_code == 422
    assert r.json()["code"] == "INVALID_REQUEST"
    assert "29C" not in r.text


def test_bad_time_format_rejected():
    assert post({**GOOD, "event_time_utc": "12/10/2026"}).status_code == 422


def test_impossible_calendar_dates_are_rejected_without_server_error():
    for when in (
        "2026-02-30T10:00:00Z",
        "2026-13-01T10:00:00Z",
        "2026-10-12T25:00:00Z",
        "0000-01-01T00:00:00Z",
    ):
        response = post({**GOOD, "event_time_utc": when})
        assert response.status_code == 422
        assert response.json() == {
            "code": "INVALID_REQUEST",
            "message": "Yêu cầu không hợp lệ.",
        }


def test_valid_leap_day_is_not_a_calendar_error():
    response = post({**GOOD, "event_time_utc": "2024-02-29T10:00:00Z"})
    assert response.status_code == 200
    assert response.json()["can_confirm"] is True
