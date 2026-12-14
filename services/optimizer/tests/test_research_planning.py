import hashlib
from copy import deepcopy
from pathlib import Path

import pytest
import rfc8785

from bargelink_optimizer import hybrid_research
from bargelink_optimizer.research_planning import (
    SolveRequest,
    prepare_selection,
    solve_selected,
)

ROOT = Path(__file__).resolve().parents[3]
SID = "HYB_MEDIUM_WET_R3"


def request_for(mode="cheapest", limit=None, count=None):
    payload = deepcopy(hybrid_research.load_scenario(ROOT, SID)["f5_input.json"])
    selected = [s["id"] for s in payload["model"]["shipments"]][:count]
    payload["model"]["shipments"] = [
        s for s in payload["model"]["shipments"] if s["id"] in selected
    ]
    payload["model"]["pairs"] = [
        p for p in payload["model"]["pairs"] if p["shipment"] in selected
    ]
    for key in ("road_costs", "multimodal_costs"):
        payload[key] = [p for p in payload[key] if p["shipment"] in selected]
    return SolveRequest(
        scenario_id=SID,
        shipment_ids=selected,
        mode=mode,
        beta_bps=payload["model"]["beta_bps"],
        input_sha256=hashlib.sha256(rfc8785.dumps(payload)).hexdigest(),
        epsilon_kgco2e=limit if mode == "balanced" else None,
        delta_vnd=limit if mode == "green" else None,
    )


@pytest.mark.parametrize(
    "mode,bound", [("cheapest", None), ("balanced", 8184), ("green", 5000000)]
)
def test_real_solver_modes_return_validated_current_decisions(mode, bound):
    request = request_for(mode, bound)
    response = solve_selected(ROOT, request)
    assert response["result"]["status"] == "OPTIMAL"
    plan = response["result"]["plan"]
    assert len(plan["assignments"]) == 26
    assert plan["verification"]["violations"] == []
    assert response["logistics_ready"] is False
    if mode == "cheapest":
        assert plan["metrics"]["total_cost_vnd"] == "287041000"


def test_subset_only_assigns_the_selected_lots_and_rejects_mismatched_digest():
    request = request_for(count=3)
    response = solve_selected(ROOT, request)
    assert {a["shipment_id"] for a in response["result"]["plan"]["assignments"]} == set(
        request.shipment_ids
    )
    request.input_sha256 = "0" * 64
    with pytest.raises(ValueError, match="digest"):
        prepare_selection(ROOT, request)


def test_infeasible_has_no_plan():
    response = solve_selected(ROOT, request_for("balanced", 0))
    assert response["result"]["status"] == "INFEASIBLE"
    assert response["result"]["plan"] is None


def test_unknown_or_duplicate_shipments_are_not_substituted():
    request = request_for(count=2)
    request.shipment_ids[1] = request.shipment_ids[0]
    with pytest.raises(ValueError, match="duplicate"):
        prepare_selection(ROOT, request)
    request.shipment_ids = ["FOREIGN_LOT"]
    with pytest.raises(ValueError, match="Unknown"):
        prepare_selection(ROOT, request)
