"""Node ids, enums and bounds change by editing config files only."""

import json
import shutil
import subprocess
import sys
from datetime import UTC, datetime
from pathlib import Path

import pytest

from bargelink_ocr import settings
from bargelink_ocr.extract import extract_fields
from bargelink_ocr.f10_adapter import to_time_distributions
from bargelink_ocr.matching import match_travel_times
from bargelink_ocr.schemas import SummaryRow, TravelRecord, TravelRules

ROOT = Path(__file__).resolve().parents[1]
TEMPORARY_IDS = {"ICD001_GATE", "ICD001_BERTH", "PORT001_GATE", "PORT001_BERTH"}


def receipt(event_text, issuer="ICD001"):
    return extract_fields(
        f"Noi phat: {issuer}\nLoai giao dich / Transaction: {event_text}\n"
    ).fields


@pytest.mark.parametrize(
    ("text", "issuer", "event", "node"),
    [
        ("XUAT ICD (GATE-OUT)", "ICD001", "GATE_OUT", "ICD001_GATE"),
        ("HA BAI (GATE-IN)", "PORT001", "GATE_IN", "PORT001_GATE"),
        ("XEP LEN SA LAN", "ICD001", "BARGE_LOAD", "ICD001_BERTH"),
        ("DO TU SA LAN", "PORT001", "BARGE_DISCHARGE", "PORT001_BERTH"),
    ],
)
def test_gate_events_map_to_gate_and_barge_events_to_berth(text, issuer, event, node):
    f = receipt(text, issuer)
    assert f.transaction_type.value == event
    assert f.node_id == node


def test_shipped_config_uses_the_temporary_ids():
    assert set(settings.nodes().node_ids.values()) == TEMPORARY_IDS


def rec(rid, tx, issuer, time, **kw):
    return TravelRecord(
        record_id=rid,
        status="confirmed",
        container_number="CSQU3054383",
        issuer_code=issuer,
        transaction_type=tx,
        event_time_utc=time,
        data_status="SYNTHETIC",
        **kw,
    )


def barge_pairs():
    records = [
        rec("o", "BARGE_LOAD", "ICD001", "2026-10-12T00:00:00Z", season="DRY"),
        rec("d", "BARGE_DISCHARGE", "PORT001", "2026-10-12T15:00:00Z", season="DRY"),
    ]
    return match_travel_times(records, TravelRules(min_samples=1))


def test_barge_leg_uses_berth_nodes_and_default_bounds():
    res = barge_pairs()
    pair = res.pairs[0]
    assert (pair.origin_node, pair.dest_node, pair.mode.value) == (
        "ICD001_BERTH",
        "PORT001_BERTH",
        "BARGE",
    )
    bounds = settings.transit_bounds()
    assert bounds.status == "PLACEHOLDER"
    assert (TravelRules().min_hours, TravelRules().max_hours) == (8, 30)


def test_gate_and_berth_events_do_not_pair_with_each_other():
    records = [
        rec("o", "BARGE_LOAD", "ICD001", "2026-10-12T00:00:00Z"),
        rec("d", "GATE_IN", "PORT001", "2026-10-12T15:00:00Z"),
    ]
    assert match_travel_times(records, TravelRules()).pairs == []


def test_f10_adapter_matches_the_requested_format():
    stamp = datetime(2026, 12, 4, 5, 0, tzinfo=UTC)
    out = to_time_distributions(barge_pairs().summary, stamp)
    assert out == [
        {
            "contract_version": "0.1.0",
            "leg": {"from": "ICD001_BERTH", "to": "PORT001_BERTH", "mode": "BARGE"},
            "season": "DRY",
            "dist_type": "TRIANGULAR",
            "params": {"min_h": 15.0, "mode_h": 15.0, "max_h": 15.0},
            "histogram": [{"lo_h": 15.0, "hi_h": 15.0, "count": 1}],
            "n_samples": 1,
            "data_status": "SYNTHETIC",
            "source": "ocr-f10",
            "computed_at": "2026-12-04T05:00:00Z",
        }
    ]


def test_f10_adapter_skips_rows_it_cannot_describe():
    base = {
        "origin_node": "ICD001_BERTH",
        "dest_node": "PORT001_BERTH",
        "mode": "BARGE",
        "data_status": "SYNTHETIC",
        "n": 1,
    }
    rows = [
        SummaryRow(**base, season="DRY", insufficient_data=True),
        SummaryRow(**base, season=None, insufficient_data=False),
    ]
    assert to_time_distributions(rows) == []


def test_editing_only_config_files_changes_ids_enums_and_bounds(tmp_path):
    """Run in a fresh interpreter so import-time values are re-read."""
    cfg = tmp_path / "config"
    shutil.copytree(ROOT / "config", cfg)

    def patch(name, change):
        path = cfg / name
        data = json.loads(path.read_text(encoding="utf-8"))
        change(data)
        path.write_text(json.dumps(data), encoding="utf-8")

    patch("nodes.json", lambda d: d["nodes"][1].update(node_id="NEW_BERTH_ID"))
    patch("enums.json", lambda d: d["season"].append("NEAP"))
    patch("transit_bounds.json", lambda d: d.update(min_hours=2, max_hours=99))
    script = (
        "from bargelink_ocr.extract import extract_fields;"
        "from bargelink_ocr.schemas import TravelRecord, TravelRules;"
        "f = extract_fields('Noi phat: ICD001\\nTransaction: XEP LEN SA LAN').fields;"
        "r = TravelRecord(record_id='a', status='confirmed',"
        " container_number='CSQU3054383', issuer_code='ICD001',"
        " transaction_type='BARGE_LOAD', event_time_utc='2026-10-12T00:00:00Z',"
        " data_status='SYNTHETIC', season='NEAP');"
        "print(f.node_id, r.season, TravelRules().min_hours, TravelRules().max_hours)"
    )
    import os

    env = {**os.environ, "BARGELINK_OCR_CONFIG_DIR": str(cfg)}
    done = subprocess.run(
        [sys.executable, "-c", script],
        capture_output=True,
        text=True,
        env=env,
        check=True,
    )
    assert done.stdout.split() == ["NEW_BERTH_ID", "NEAP", "2.0", "99.0"]


@pytest.mark.parametrize(
    "bad", [{"season": "dry"}, {"season": "WET"}, {"data_status": "real"}]
)
def test_values_outside_the_configured_enums_are_rejected(bad):
    from pydantic import ValidationError

    base = {"season": "DRY", "data_status": "SYNTHETIC", **bad}
    with pytest.raises(ValidationError):
        TravelRecord(
            record_id="a",
            status="confirmed",
            container_number="CSQU3054383",
            issuer_code="ICD001",
            transaction_type="GATE_OUT",
            event_time_utc="2026-10-12T00:00:00Z",
            **base,
        )
