import pytest
from fastapi.testclient import TestClient

from bargelink_ocr.app import app
from bargelink_ocr.limits import MAX_TRAVEL_RECORDS
from bargelink_ocr.matching import match_travel_times
from bargelink_ocr.schemas import TravelRecord, TravelRules

RULES = TravelRules(min_hours=1.0, max_hours=72.0)
CN = "CSQU3054383"  # valid ISO 6346
CN2 = "MSCU6639870"


def rec(rid, tx, t, *, cn=CN, status="confirmed", issuer=None, label="SYNTHETIC", **kw):
    at_icd = tx in ("GATE_OUT", "BARGE_LOAD")
    issuer = issuer or ("ICD001" if at_icd else "PORT001")
    return TravelRecord(
        record_id=rid,
        status=status,
        container_number=cn,
        issuer_code=issuer,
        transaction_type=tx,
        event_time_utc=t,
        data_status=label,
        **kw,
    )


def out(rid, t, **kw):
    return rec(rid, "GATE_OUT", t, **kw)


def into(rid, t, **kw):
    return rec(rid, "GATE_IN", t, **kw)


def reasons(res):
    return {e.record_id: e.reason.value for e in res.excluded}


def test_basic_pair_and_hours():
    res = match_travel_times(
        [out("a", "2026-10-12T01:00:00Z"), into("b", "2026-10-12T19:30:00Z")], RULES
    )
    assert len(res.pairs) == 1 and res.excluded == []
    p = res.pairs[0]
    assert p.travel_hours == 18.5
    assert (p.origin_record_id, p.dest_record_id) == ("a", "b")
    assert res.counts.paired == 1 and res.counts.received == 2


@pytest.mark.parametrize("status", ["pending", "rejected"])
def test_not_confirmed_never_enters_pairs(status):
    """Core rule: only confirmed records count (even if they would pair)."""
    res = match_travel_times(
        [
            out("a", "2026-10-12T01:00:00Z", status=status),
            into("b", "2026-10-12T19:00:00Z"),
        ],
        RULES,
    )
    assert res.pairs == []
    assert reasons(res) == {"a": "NOT_CONFIRMED", "b": "MISSING_COUNTERPART"}
    assert res.counts.not_confirmed == 1 and res.counts.confirmed == 1


def test_all_pending_gives_no_pairs():
    res = match_travel_times(
        [
            out("a", "2026-10-12T01:00:00Z", status="pending"),
            into("b", "2026-10-12T19:00:00Z", status="pending"),
        ],
        RULES,
    )
    assert res.pairs == [] and res.counts.not_confirmed == 2


def test_invalid_container_excluded():
    res = match_travel_times(
        [
            out("a", "2026-10-12T01:00:00Z", cn="CSQU3054384"),
            into("b", "2026-10-12T19:00:00Z", cn="CSQU3054384"),
        ],
        RULES,
    )
    assert res.pairs == []
    assert set(reasons(res).values()) == {"INVALID_CONTAINER"}


def test_duplicate_receipt_excluded_and_pair_still_formed():
    res = match_travel_times(
        [
            out("a", "2026-10-12T01:00:00Z"),
            out("a2", "2026-10-12T01:00:00Z"),
            into("b", "2026-10-12T19:00:00Z"),
        ],
        RULES,
    )
    assert len(res.pairs) == 1
    assert reasons(res) == {"a2": "DUPLICATE"}


def test_missing_counterpart_both_sides():
    res = match_travel_times(
        [
            out("a", "2026-10-12T01:00:00Z"),
            into("z", "2026-10-13T01:00:00Z", cn=CN2),
        ],
        RULES,
    )
    assert res.pairs == []
    assert reasons(res) == {"a": "MISSING_COUNTERPART", "z": "MISSING_COUNTERPART"}


def test_port_before_icd_is_negative_time():
    res = match_travel_times(
        [out("a", "2026-10-12T10:00:00Z"), into("b", "2026-10-12T02:00:00Z")], RULES
    )
    assert res.pairs == []
    assert reasons(res) == {"a": "NEGATIVE_TIME", "b": "NEGATIVE_TIME"}


@pytest.mark.parametrize(
    ("arrive", "reason"),
    [
        ("2026-10-12T01:30:00Z", "OUT_OF_RANGE"),
        ("2026-10-20T01:00:00Z", "OUT_OF_RANGE"),
    ],
)
def test_thresholds_come_from_caller(arrive, reason):
    res = match_travel_times(
        [out("a", "2026-10-12T01:00:00Z"), into("b", arrive)], RULES
    )
    assert res.pairs == [] and set(reasons(res).values()) == {reason}
    wide = TravelRules(min_hours=0.0, max_hours=500.0)
    ok = match_travel_times([out("a", "2026-10-12T01:00:00Z"), into("b", arrive)], wide)
    assert len(ok.pairs) == 1


def test_two_trips_of_the_same_container_pair_in_order():
    res = match_travel_times(
        [
            out("a1", "2026-10-01T00:00:00Z"),
            into("b1", "2026-10-01T10:00:00Z"),
            out("a2", "2026-10-05T00:00:00Z"),
            into("b2", "2026-10-05T12:00:00Z"),
        ],
        RULES,
    )
    assert [(p.origin_record_id, p.dest_record_id) for p in res.pairs] == [
        ("a1", "b1"),
        ("a2", "b2"),
    ]


def test_origin_without_port_followed_by_new_origin():
    res = match_travel_times(
        [
            out("a1", "2026-10-01T00:00:00Z"),
            out("a2", "2026-10-05T00:00:00Z"),
            into("b2", "2026-10-05T12:00:00Z"),
        ],
        RULES,
    )
    assert [p.origin_record_id for p in res.pairs] == ["a2"]
    assert reasons(res) == {"a1": "MISSING_COUNTERPART"}


def test_late_orphan_port_receipt_is_missing_not_negative():
    res = match_travel_times(
        [
            out("a1", "2026-10-01T00:00:00Z"),
            into("b1", "2026-10-01T10:00:00Z"),
            into("orphan", "2026-10-09T10:00:00Z"),
        ],
        RULES,
    )
    assert len(res.pairs) == 1
    assert reasons(res) == {"orphan": "MISSING_COUNTERPART"}


def test_wrong_direction_or_unknown_issuer():
    res = match_travel_times(
        [
            rec("x", "GATE_OUT", "2026-10-01T00:00:00Z", issuer="PORT001"),
            rec("y", "GATE_IN", "2026-10-01T10:00:00Z", issuer="ICD001"),
            rec("z", "GATE_IN", "2026-10-01T10:00:00Z", issuer="CANG LA"),
        ],
        RULES,
    )
    assert reasons(res) == {
        "x": "NOT_APPLICABLE",
        "y": "NOT_APPLICABLE",
        "z": "UNKNOWN_ISSUER",
    }


def test_label_is_synthetic_if_any_end_is_synthetic():
    res = match_travel_times(
        [
            out("a", "2026-10-12T01:00:00Z", label="VERIFIED"),
            into("b", "2026-10-12T19:00:00Z", label="SYNTHETIC"),
        ],
        RULES,
    )
    assert res.pairs[0].data_status == "SYNTHETIC"
    both = match_travel_times(
        [
            out("a", "2026-10-12T01:00:00Z", label="VERIFIED"),
            into("b", "2026-10-12T19:00:00Z", label="VERIFIED"),
        ],
        RULES,
    )
    assert both.pairs[0].data_status == "VERIFIED"


def test_season_taken_from_destination_record():
    res = match_travel_times(
        [
            out("a", "2026-10-12T01:00:00Z", season="DRY"),
            into("b", "2026-10-12T19:00:00Z", season="FLOOD"),
        ],
        RULES,
    )
    assert res.pairs[0].season == "FLOOD"


def test_counts_are_consistent():
    res = match_travel_times(
        [
            out("a", "2026-10-12T01:00:00Z"),
            into("b", "2026-10-12T19:00:00Z"),
            out("c", "2026-10-12T01:00:00Z", status="pending", cn=CN2),
        ],
        RULES,
    )
    c = res.counts
    assert (c.received, c.confirmed, c.not_confirmed, c.paired, c.excluded) == (
        3,
        2,
        1,
        1,
        1,
    )


def test_endpoint_roundtrip_with_example_files():
    from pathlib import Path

    root = Path(__file__).resolve().parents[1] / "contract" / "examples"
    client = TestClient(app)
    req = (root / "travel-request.example.json").read_text(encoding="utf-8")
    r = client.post(
        "/v1/travel-times", content=req, headers={"content-type": "application/json"}
    )
    assert r.status_code == 200
    body = r.json()
    assert len(body["pairs"]) == 1 and body["pairs"][0]["travel_hours"] == 18.0
    assert body["excluded"] == [{"record_id": "r3", "reason": "NOT_CONFIRMED"}]


def test_endpoint_rejects_unknown_status_and_extra_fields():
    client = TestClient(app)
    base = {
        "record_id": "a",
        "container_number": CN,
        "issuer_code": "ICD001",
        "transaction_type": "GATE_OUT",
        "event_time_utc": "2026-10-12T01:00:00Z",
        "data_status": "SYNTHETIC",
    }
    rules = {"min_hours": 1, "max_hours": 72}
    bad_status = {"records": [{**base, "status": "maybe"}], "rules": rules}
    extra = {"records": [{**base, "status": "confirmed", "plate": "x"}], "rules": rules}
    assert client.post("/v1/travel-times", json=bad_status).status_code == 422
    assert client.post("/v1/travel-times", json=extra).status_code == 422


@pytest.mark.parametrize("same_content", [True, False])
def test_duplicate_record_id_is_rejected_instead_of_silently_lost(same_content):
    from bargelink_ocr.errors import OcrServiceError

    first = out("a", "2026-10-12T01:00:00Z")
    second = first if same_content else into("a", "2026-10-12T19:00:00Z")
    with pytest.raises(OcrServiceError) as exc:
        match_travel_times([first, second], RULES)
    assert exc.value.code.value == "INVALID_REQUEST"
    response = TestClient(app).post(
        "/v1/travel-times",
        json={
            "records": [r.model_dump(mode="json") for r in (first, second)],
            "rules": RULES.model_dump(),
        },
    )
    assert response.status_code == 422
    assert response.json()["code"] == "INVALID_REQUEST"


@pytest.mark.parametrize(
    "rules",
    [
        {"min_hours": 24, "max_hours": 1},
        {"min_hours": 0, "max_hours": "Infinity"},
        {"min_hours": "NaN", "max_hours": 72},
    ],
)
def test_endpoint_rejects_invalid_time_bounds(rules):
    response = TestClient(app).post(
        "/v1/travel-times", json={"records": [], "rules": rules}
    )
    assert response.status_code == 422


def test_travel_endpoint_rejects_impossible_calendar_date():
    record = out("a", "2026-10-12T01:00:00Z").model_dump(mode="json")
    record["event_time_utc"] = "2026-02-30T10:00:00Z"
    response = TestClient(app).post(
        "/v1/travel-times", json={"records": [record], "rules": RULES.model_dump()}
    )
    assert response.status_code == 422


def test_negative_time_marks_each_early_port_receipt_with_one_later_origin():
    res = match_travel_times(
        [
            into("d1", "2026-10-01T00:00:00Z"),
            into("d2", "2026-10-02T00:00:00Z"),
            into("d3", "2026-10-03T00:00:00Z"),
            out("o1", "2026-10-04T00:00:00Z"),
            out("o2", "2026-10-05T00:00:00Z"),
        ],
        RULES,
    )
    assert res.pairs == []
    assert reasons(res) == {
        "d1": "NEGATIVE_TIME",
        "d2": "NEGATIVE_TIME",
        "o1": "NEGATIVE_TIME",
        "o2": "NEGATIVE_TIME",
        "d3": "MISSING_COUNTERPART",
    }


def test_many_unmatched_receipts_of_one_container_stay_fast():
    """The leftover classification used to be quadratic (about 45 s for 4000)."""
    import time
    from datetime import datetime, timedelta

    def stamp(minute: int) -> str:
        moment = datetime(2026, 10, 1) + timedelta(minutes=minute)
        return moment.strftime("%Y-%m-%dT%H:%M:%SZ")

    records = [into(f"d{i}", stamp(i)) for i in range(2000)]
    records += [out(f"o{i}", stamp(2000 + i)) for i in range(2000)]
    started = time.perf_counter()
    res = match_travel_times(records, RULES)
    assert time.perf_counter() - started < 10  # generous bound for slow CI
    assert res.pairs == [] and res.counts.excluded == 4000


def test_travel_endpoint_rejects_too_many_records():
    base = {
        "record_id": "r",
        "status": "confirmed",
        "container_number": CN,
        "issuer_code": "ICD001",
        "transaction_type": "GATE_OUT",
        "event_time_utc": "2026-10-12T01:00:00Z",
        "data_status": "SYNTHETIC",
    }
    records = [{**base, "record_id": f"r{i}"} for i in range(MAX_TRAVEL_RECORDS + 1)]
    response = TestClient(app).post(
        "/v1/travel-times", json={"records": records, "rules": RULES.model_dump()}
    )
    assert response.status_code == 422
    assert response.json()["code"] == "INVALID_REQUEST"
    assert CN not in response.text
