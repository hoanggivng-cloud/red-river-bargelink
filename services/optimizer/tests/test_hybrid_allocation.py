import copy
import hashlib
import json
import shutil
from pathlib import Path

import pytest
import rfc8785

from bargelink_optimizer import hybrid_allocation as allocation
from bargelink_optimizer import hybrid_research as hybrid
from bargelink_optimizer.research_base import SCENARIO as BASE_SCENARIO

ROOT = Path(__file__).resolve().parents[3]
REJECTED = {"HYB_MEDIUM_DRY_R4"} | {
    f"HYB_HIGH_{season}_R{replicate}"
    for season in ("DRY", "WET")
    for replicate in range(1, 6)
}


@pytest.fixture(scope="module")
def evidence():
    return json.loads((ROOT / allocation.ALLOCATION_PATH).read_bytes())


def test_committed_artifact_is_the_reproduced_export():
    committed = (ROOT / allocation.ALLOCATION_PATH).read_bytes()
    assert hashlib.sha256(committed).hexdigest() == allocation.ALLOCATION_SHA256
    assert committed == allocation.allocation_bytes(ROOT)


def test_covers_every_admitted_scenario_and_mode_only(evidence):
    admitted = [s["scenario_id"] for s in evidence["scenarios"]]
    assert admitted == [sid for sid in hybrid.SCENARIO_IDS if sid not in REJECTED]
    assert len(admitted) == 19
    assert all(list(s["modes"]) == list(hybrid.MODES) for s in evidence["scenarios"])
    assert {r["scenario_id"] for r in evidence["rejected"]} == REJECTED
    for row in evidence["rejected"]:
        assert row["reason"] == "conservative gross precheck failed"
        assert row["classification"] == "TV1_ADMISSION_REJECTION"
    assert BASE_SCENARIO not in json.dumps(evidence)


def test_artifact_is_bound_to_the_pinned_package(evidence, tmp_path):
    assert evidence["format"] == allocation.FORMAT
    assert evidence["manifest_sha256"] == hybrid.MANIFEST_SHA256
    assert evidence["evidence_sha256"] == hybrid.EVIDENCE_SHA256
    assert evidence["evidence_tv1_ref"] == hybrid.EVIDENCE_TV1_REF
    assert evidence["logistics_ready"] is False
    registry = {r["scenario_id"]: r for r in hybrid.load_registry(ROOT)}
    for scenario in evidence["scenarios"]:
        files = registry[scenario["scenario_id"]]["provenance"]["file_sha256"]
        assert scenario["input_sha256"] == {
            name: files[name] for name in allocation.INPUT_FILES
        }


def test_every_mode_passes_reconciliation_and_digest(evidence):
    for scenario in evidence["scenarios"]:
        teu = {s["shipment_id"]: s["teu"] for s in scenario["shipments"]}
        for mode, result in scenario["modes"].items():
            assert result["solve_status"] == "OPTIMAL"
            assert all(check["holds"] for check in result["checks"]), (
                scenario["scenario_id"],
                mode,
            )
            ids = [row["shipment_id"] for row in result["assignments"]]
            assert sorted(ids) == sorted(teu) and len(ids) == len(set(ids))
            decision = {
                "assignments": result["assignments"],
                "opened_trip_costs": result["opened_trip_costs"],
            }
            assert (
                hashlib.sha256(rfc8785.dumps(decision)).hexdigest()
                == result["decision_sha256"]
            )


def test_matches_the_pinned_solver_summaries(evidence):
    registry = {r["scenario_id"]: r for r in hybrid.load_registry(ROOT)}
    for scenario in evidence["scenarios"]:
        pinned = registry[scenario["scenario_id"]]["evidence"]["modes"]
        for mode, result in scenario["modes"].items():
            road = sum(r["option"] == "ROAD" for r in result["assignments"])
            barge = len(result["assignments"]) - road
            assert result["total_cost_vnd"] == pinned[mode]["total_cost_vnd"]
            assert result["total_co2e_kg"] == pinned[mode]["total_co2e_kg"]
            assert str(road) == pinned[mode]["road_lots"]
            assert str(barge) == pinned[mode]["barge_lots"]
            assert str(len(result["opened_trip_costs"])) == pinned[mode]["trips_opened"]


def test_known_scenario_allocation(evidence):
    scenario = next(
        s for s in evidence["scenarios"] if s["scenario_id"] == "HYB_MEDIUM_WET_R3"
    )
    green = scenario["modes"]["green"]
    assert green["total_cost_vnd"] == "290093500"
    assert green["total_co2e_kg"] == "8031"
    assert [r["trip_id"] for r in green["opened_trip_costs"]] == [
        "HYB_MEDIUM_WET_R3_J1",
        "HYB_MEDIUM_WET_R3_J2",
    ]
    assert green["trip_loads"] == [
        {
            "trip_id": "HYB_MEDIUM_WET_R3_J1",
            "teu": 48,
            "containers40": 15,
            "gross_kg": 575150,
            "kgco2e": 3834,
        },
        {
            "trip_id": "HYB_MEDIUM_WET_R3_J2",
            "teu": 1,
            "containers40": 0,
            "gross_kg": 12300,
            "kgco2e": 110,
        },
    ]


def test_timing_is_not_gantt_eligible(evidence):
    assert evidence["timing"]["gantt_eligible"] is False
    assert evidence["timing"]["status"] == "ASSUMED_NOT_APPROVED"
    for scenario in evidence["scenarios"]:
        for trip in scenario["trips"]:
            assert "departure_at" not in trip and "arrival_at" not in trip
            assert trip["assumed_departure_at"].endswith("Z")


def _first_mode_inputs():
    files = hybrid.load_scenario(ROOT, "HYB_MEDIUM_WET_R3")
    results = hybrid.solve_scenario_modes(files, ("cheapest",), 45)
    entry = next(
        r for r in hybrid.load_registry(ROOT) if r["scenario_id"] == "HYB_MEDIUM_WET_R3"
    )
    _, compat = hybrid._evidence(ROOT)
    payload = files["f5_input.json"]
    prechecks = files["tv1_prechecks.json"]
    return {
        "payload": payload,
        "shipments": allocation._shipments(payload, prechecks),
        "trips": allocation._trips(payload, prechecks, files["scenario.json"]),
        "entry": entry,
        "mode": "cheapest",
        "result": hybrid._jsonable(results["cheapest"]),
        "pinned": compat["HYB_MEDIUM_WET_R3/cheapest"],
    }


def test_untampered_mode_is_accepted():
    assert allocation._mode_evidence(**_first_mode_inputs())["checks"]


@pytest.mark.parametrize("tamper", ["duplicate", "drop", "move_to_road", "retrip"])
def test_tampered_allocation_is_rejected(tamper):
    inputs = _first_mode_inputs()
    result = copy.deepcopy(inputs["result"])
    rows = result["plan"]["assignments"]
    barge = next(i for i, r in enumerate(rows) if r["option"] == "MULTIMODAL")
    if tamper == "duplicate":
        rows.append(dict(rows[0]))
    elif tamper == "drop":
        rows.pop()
    elif tamper == "move_to_road":
        rows[barge] = {**rows[barge], "option": "ROAD", "trip_id": None}
    else:
        rows[barge] = {**rows[barge], "trip_id": "HYB_MEDIUM_WET_R3_C1"}
    inputs["result"] = result
    with pytest.raises(hybrid.HybridResearchError, match="evidence mismatch"):
        allocation._mode_evidence(**inputs)


def test_non_optimal_result_is_rejected():
    inputs = _first_mode_inputs()
    inputs["result"] = {**inputs["result"], "status": "TIMEOUT"}
    with pytest.raises(hybrid.HybridResearchError, match="not optimal"):
        allocation._mode_evidence(**inputs)


def test_altered_scenario_input_is_refused(tmp_path):
    target = tmp_path / hybrid.PACKAGE_DIR
    shutil.copytree(ROOT / hybrid.PACKAGE_DIR, target)
    path = target / "scenarios/HYB_LOW_DRY_R1/tv1_prechecks.json"
    path.write_text(path.read_text(encoding="utf-8") + " ", encoding="utf-8")
    with pytest.raises(hybrid.HybridResearchError, match="hash mismatch"):
        allocation.export_allocation(tmp_path)


def test_research_preview_still_holds_no_assignment():
    preview = json.loads((ROOT / hybrid.PREVIEW_PATH).read_bytes())
    assert "assignments" not in json.dumps(preview)
