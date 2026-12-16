import pytest

from bargelink_ocr.matching import match_travel_times
from bargelink_ocr.schemas import (
    TransactionType,
    TravelPair,
    TravelRecord,
    TravelRules,
)
from bargelink_ocr.stats import summarize_pairs


def pair(hours, *, dest="PORT001_BERTH", season="DRY", status="SYNTHETIC"):
    return TravelPair(
        container_number="CSQU3054383",
        origin_record_id="o",
        dest_record_id="d",
        origin_node="ICD001_BERTH",
        dest_node=dest,
        mode="BARGE",
        depart_utc="2026-10-12T01:00:00Z",
        arrive_utc="2026-10-12T19:00:00Z",
        travel_hours=hours,
        season=season,
        data_status=status,
    )


def test_below_min_samples_reports_no_distribution():
    rows = summarize_pairs([pair(10.0), pair(20.0)], min_samples=5)
    assert len(rows) == 1
    r = rows[0]
    assert r.insufficient_data and r.n == 2
    assert r.min_hours is None and r.mode_hours is None and r.max_hours is None
    assert r.histogram is None and r.p95_hours is None


def test_statistics_by_hand():
    hours = [10.0, 12.0, 14.0, 16.0, 18.0, 20.0, 22.0, 24.0, 26.0, 28.0]
    r = summarize_pairs([pair(h) for h in hours], min_samples=5)[0]
    assert not r.insufficient_data and r.n == 10
    assert (r.origin_node, r.dest_node, r.mode.value) == (
        "ICD001_BERTH",
        "PORT001_BERTH",
        "BARGE",
    )
    assert (r.min_hours, r.max_hours) == (10.0, 28.0)
    assert r.median_hours == 19.0
    assert r.p95_hours == 28.0  # nearest rank: ceil(0.95*10) = 10th value
    assert sum(r.histogram) == 10
    assert len(r.histogram_edges) == len(r.histogram) + 1
    assert r.histogram_edges[0] == 10.0 and r.histogram_edges[-1] == 28.0


def test_mode_is_centre_of_fullest_bin():
    hours = [10.0] * 6 + [29.0, 29.5, 30.0]
    r = summarize_pairs([pair(h) for h in hours], min_samples=5)[0]
    assert r.histogram_edges[0] <= r.mode_hours <= r.histogram_edges[1]
    assert r.mode_hours < 15


def test_identical_values_single_bin():
    r = summarize_pairs([pair(12.0) for _ in range(5)], min_samples=5)[0]
    assert r.histogram == [5]
    assert r.min_hours == r.max_hours == r.mode_hours == 12.0


def test_grouped_by_leg_season_and_status():
    pairs = [pair(10.0)] * 5 + [pair(30.0, season="FLOOD")] * 5
    pairs += [pair(11.0, dest="PORT001_GATE")] * 5
    pairs += [pair(9.0, status="VERIFIED")] * 5 + [pair(8.0, season=None)] * 5
    rows = summarize_pairs(pairs, min_samples=5)
    keys = {(r.dest_node, r.season, r.data_status) for r in rows}
    assert keys == {
        ("PORT001_BERTH", "DRY", "SYNTHETIC"),
        ("PORT001_BERTH", "FLOOD", "SYNTHETIC"),
        ("PORT001_GATE", "DRY", "SYNTHETIC"),
        ("PORT001_BERTH", "DRY", "VERIFIED"),
        ("PORT001_BERTH", None, "SYNTHETIC"),
    }
    assert all(not r.insufficient_data for r in rows)


def test_statuses_never_mixed():
    pairs = [pair(10.0, status="VERIFIED")] * 3 + [pair(20.0)] * 3
    rows = summarize_pairs(pairs, min_samples=5)
    assert len(rows) == 2 and all(r.insufficient_data for r in rows)


def test_empty_input():
    assert summarize_pairs([], 5) == []


def test_only_confirmed_records_reach_the_summary():
    records = []
    for i in range(6):
        out = TravelRecord(
            record_id=f"o{i}",
            status="confirmed" if i < 5 else "pending",
            container_number="CSQU3054383" if i == 0 else "MSCU6639870",
            issuer_code="ICD001",
            transaction_type=TransactionType.GATE_OUT,
            event_time_utc=f"2026-10-{10 + i:02d}T01:00:00Z",
            data_status="SYNTHETIC",
            season="DRY",
        )
        into = out.model_copy(
            update={
                "record_id": f"d{i}",
                "issuer_code": "PORT001",
                "transaction_type": TransactionType.GATE_IN,
                "event_time_utc": f"2026-10-{10 + i:02d}T{10 + i:02d}:00:00Z",
            }
        )
        records += [out, TravelRecord.model_validate(into.model_dump())]
    rules = TravelRules(min_hours=1, max_hours=72, min_samples=3)
    res = match_travel_times(records, rules)
    assert res.counts.not_confirmed == 2
    assert all(p.origin_record_id != "o5" for p in res.pairs)
    assert sum(r.n for r in res.summary) == len(res.pairs)


@pytest.mark.parametrize(
    ("min_samples", "insufficient"), [(1, False), (2, False), (3, True)]
)
def test_min_samples_is_taken_from_the_caller(min_samples, insufficient):
    rows = summarize_pairs([pair(10.0), pair(12.0)], min_samples=min_samples)
    assert rows[0].insufficient_data is insufficient
