import hashlib
from copy import deepcopy
from fractions import Fraction
from pathlib import Path

import pytest
import rfc8785

from bargelink_optimizer import hybrid_research
from bargelink_optimizer.research_cost_alignment import MODEL_ID, overlay
from bargelink_optimizer.research_planning import SolveRequest, solve_selected

ROOT = Path(__file__).resolve().parents[3]
SID = "HYB_MEDIUM_WET_R3"


def request(variant="BASE", mode="cheapest", epsilon=None, subset=None, sid=SID):
    original = hybrid_research.load_scenario(ROOT, sid)["f5_input.json"]
    data = overlay(ROOT, original, variant)
    ids = subset or [s["id"] for s in data["model"]["shipments"]]
    data["model"]["shipments"] = [
        s for s in data["model"]["shipments"] if s["id"] in ids
    ]
    data["model"]["pairs"] = [p for p in data["model"]["pairs"] if p["shipment"] in ids]
    for key in ("road_costs", "multimodal_costs"):
        data[key] = [c for c in data[key] if c["shipment"] in ids]
    return SolveRequest(
        scenario_id=sid,
        shipment_ids=ids,
        mode=mode,
        beta_bps=1000,
        epsilon_kgco2e=epsilon,
        input_sha256=hashlib.sha256(rfc8785.dumps(data)).hexdigest(),
        cost_model_id=MODEL_ID,
        cost_variant=variant,
    )


@pytest.mark.parametrize(
    "variant",
    [
        "BASE",
        "BUNDLED_LIFTS",
        "ROAD_TERMINAL_BUNDLED",
        "STORAGE_DOUBLE",
        "TOLLS_SEPARATE",
        "FX_LOW",
        "FX_HIGH",
        "CHARTER_LOW",
        "CHARTER_HIGH",
    ],
)
def test_real_tlc_solve_same_input_all_road_and_validation(variant):
    response = solve_selected(ROOT, request(variant))
    result = response["result"]
    compare = response["cost_comparison"]
    assert result["status"] == "OPTIMAL"
    assert result["plan"]["verification"]["violations"] == []
    assert compare["all_road"]["verification"]["violations"] == []
    assert len(result["plan"]["assignments"]) == 26
    assert Fraction(compare["delta"]["vnd"]) == Fraction(
        compare["all_road"]["metrics"]["total_cost_vnd"]
    ) - Fraction(result["plan"]["metrics"]["total_cost_vnd"])
    if variant == "BASE":
        assert result["plan"]["metrics"]["total_cost_vnd"] == "352269640"
        assert compare["all_road"]["metrics"]["total_cost_vnd"] == "376798800"
        assert compare["delta"]["co2e_kg"] == "3023"
    if variant == "ROAD_TERMINAL_BUNDLED":
        assert result["plan"]["metrics"]["total_cost_vnd"] == "286169080"
        assert (
            len(
                [
                    a
                    for a in result["plan"]["assignments"]
                    if a["option"] == "MULTIMODAL"
                ]
            )
            == 5
        )


def test_all_road_not_declared_feasible_under_balanced_cap():
    response = solve_selected(ROOT, request(mode="balanced", epsilon=9525))
    assert response["result"]["plan"]["verification"]["violations"] == []
    assert response["cost_comparison"]["all_road"]["verification"]["violations"] == [
        "R7: emissions exceeded"
    ]


def test_subset_and_unapproved_input_rejection():
    req = request(subset=[SID + "_L002"])
    reply = solve_selected(ROOT, req)
    assert len(reply["cost_comparison"]["all_road"]["assignments"]) == 1
    # Same F4 single-lot amounts, no scheduled fixed charter fee.
    assert (
        reply["cost_comparison"]["all_road"]["metrics"]["total_cost_vnd"] == "12880400"
    )
    req.input_sha256 = "0" * 64
    with pytest.raises(ValueError, match="digest"):
        solve_selected(ROOT, req)


def test_overlay_does_not_modify_source_or_admit_another_scenario():
    source = hybrid_research.load_scenario(ROOT, SID)["f5_input.json"]
    before = deepcopy(source)
    overlay(ROOT, source, "BASE")
    assert source == before
    other = hybrid_research.load_scenario(ROOT, "HYB_HIGH_WET_R1")["f5_input.json"]
    with pytest.raises(ValueError, match="not admitted"):
        overlay(ROOT, other, "BASE")
    with pytest.raises(ValueError, match="Unknown"):
        overlay(ROOT, source, "invented_discount")


def test_shared_charter_fixed_cost_once_on_copy_with_existing_R6_locks():
    from bargelink_optimizer import multiobjective
    from bargelink_optimizer.f5_input import prepare_problem
    from bargelink_optimizer.validator import validate_plan

    files = hybrid_research.load_scenario(ROOT, SID)
    payload = overlay(ROOT, files["f5_input.json"], "BASE")
    payload["model"]["locks"] = [
        dict(shipment=SID + "_" + lot, option=SID + "_C1") for lot in ("L002", "L011")
    ]
    checks = files["tv1_prechecks.json"]
    result = multiobjective.solve_mode(
        payload,
        external_checks=checks["external_checks"],
        icd_loading_checks=checks["icd_loading_checks"],
        mode="cheapest",
        allow_synthetic=True,
        time_budget_s=45,
    )
    assert result["status"] == "OPTIMAL"
    fixed = [
        f for f in result["plan"]["opened_trip_costs"] if f["trip_id"] == SID + "_C1"
    ]
    assert fixed == [dict(trip_id=SID + "_C1", cost_vnd="109200000")]
    problem = prepare_problem(
        payload,
        checks["external_checks"],
        checks["icd_loading_checks"],
        allow_synthetic=True,
    )
    assert (
        validate_plan(problem, result["plan"], emission_cap_kgco2e=None)["violations"]
        == []
    )


@pytest.mark.parametrize(
    "sid",
    [
        s
        for s in hybrid_research.SCENARIO_IDS
        if not s.startswith("HYB_HIGH_") and s != "HYB_MEDIUM_DRY_R4"
    ],
)
def test_multi_scenario_current_solver_and_comparison(sid):
    reply = solve_selected(ROOT, request(sid=sid))
    assert reply["scenario_id"] == sid
    assert reply["result"]["status"] == "OPTIMAL"
    assert reply["result"]["plan"]["verification"]["violations"] == []
    assert reply["cost_comparison"]["all_road"]["verification"]["violations"] == []
    expected = {
        s["id"]
        for s in hybrid_research.load_scenario(ROOT, sid)["f5_input.json"]["model"][
            "shipments"
        ]
    }
    assert {
        a["shipment_id"] for a in reply["result"]["plan"]["assignments"]
    } == expected


@pytest.mark.parametrize(
    "sid",
    [
        s
        for s in hybrid_research.SCENARIO_IDS
        if s.startswith("HYB_HIGH_") or s == "HYB_MEDIUM_DRY_R4"
    ],
)
def test_multi_scenario_source_admission_is_not_bypassed(sid):
    from bargelink_optimizer.research_planning import SolveRequest, prepare_selection

    source = hybrid_research.load_scenario(ROOT, sid)["f5_input.json"]
    req = SolveRequest(
        scenario_id=sid,
        shipment_ids=[s["id"] for s in source["model"]["shipments"]],
        mode="cheapest",
        beta_bps=1000,
        input_sha256="0" * 64,
        cost_model_id=MODEL_ID,
        cost_variant="BASE",
    )
    with pytest.raises(ValueError, match="gross precheck"):
        prepare_selection(ROOT, req)


def test_registry_and_individual_artifact_tampering_fail_closed(tmp_path):
    import shutil

    directory = Path("data/research") / MODEL_ID / "multi-scenario-v1"
    destination = tmp_path / directory
    destination.mkdir(parents=True)
    for file in ("registry.json", SID + ".json"):
        shutil.copyfile(ROOT / directory / file, destination / file)
    source = hybrid_research.load_scenario(ROOT, SID)["f5_input.json"]
    overlay(tmp_path, source, "BASE")
    registry = destination / "registry.json"
    original = registry.read_bytes()
    registry.write_bytes(original + b" ")
    with pytest.raises(ValueError, match="registry digest"):
        overlay(tmp_path, source, "BASE")
    registry.write_bytes(original)
    artifact = destination / (SID + ".json")
    artifact.write_bytes(artifact.read_bytes() + b" ")
    with pytest.raises(ValueError, match="artifact changed"):
        overlay(tmp_path, source, "BASE")
