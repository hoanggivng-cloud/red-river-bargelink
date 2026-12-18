"""Synthetic saved-plan regressions; source datasets and solver logic stay unchanged."""

import hashlib
from copy import deepcopy
from fractions import Fraction

import pytest
import rfc8785
from fastapi.testclient import TestClient
from test_milp import case as milp_case

from bargelink_optimizer import app as service
from bargelink_optimizer import multiobjective
from bargelink_optimizer.saved_all_road import SavedAllRoadRequest, evaluate_saved


@pytest.fixture
def case():
    return milp_case.__wrapped__()


def digest(value):
    return hashlib.sha256(rfc8785.dumps(value)).hexdigest()


def saved_request(case, *, cheaper_road=False, epsilon=None, locked=False):
    payload, external, loading = deepcopy(case)
    model = payload["model"]
    shipment, pair, trip = model["shipments"][0], model["pairs"][0], model["trips"][0]
    shipment.update(
        truck_vnd_per_container=100, truck_kgco2e=100, penalty_vnd_per_container=0
    )
    pair.update(
        multimodal_vnd_per_container=200 if cheaper_road else 50, kgco2e=10, p_bps=0
    )
    trip["fixed_vnd"] = 0
    payload["road_costs"][0]["components"] = [{"code": "SYN_TEST", "amount_vnd": 100}]
    payload["multimodal_costs"][0]["components"] = [
        {"code": "SYN_TEST", "amount_vnd": pair["multimodal_vnd_per_container"]}
    ]
    payload["trip_costs"][0]["components"] = [{"code": "SYN_TEST", "amount_vnd": 0}]
    model["locks"] = (
        [{"shipment": shipment["id"], "option": trip["id"]}] if locked else []
    )
    mode = (
        "balanced" if epsilon is not None else "green" if cheaper_road else "cheapest"
    )
    options = (
        {"epsilon_kgco2e": epsilon}
        if epsilon is not None
        else {"delta_vnd": 10000}
        if cheaper_road
        else {}
    )
    result = multiobjective.solve_mode(
        payload,
        external_checks=external,
        icd_loading_checks=loading,
        mode=mode,
        allow_synthetic=True,
        **options,
    )
    assert result["status"] == "OPTIMAL"
    evidence = dict(
        f5_input=payload,
        input_sha256=digest(payload),
        external_checks=external,
        icd_loading_checks=loading,
        milp_result=result,
        cost_model_id="LEGACY",
        admission_policy="gross-candidates.v1",
    )
    return SavedAllRoadRequest(
        plan_id="synthetic-test-plan",
        snapshot_sha256="a" * 64,
        context_sha256=digest(evidence),
        calculator_version="saved-all-road.v1",
        evidence=evidence,
    )


@pytest.mark.parametrize("cheaper", [False, True])
def test_same_cost_formulas_and_both_delta_directions(case, cheaper, monkeypatch):
    request = saved_request(case, cheaper_road=cheaper)
    before = deepcopy(request.evidence)
    monkeypatch.setattr(
        multiobjective,
        "solve_mode",
        lambda *a, **k: pytest.fail("Baseline must not rerun MILP"),
    )
    result = evaluate_saved(request)
    comparison = result["comparison"]
    delta = Fraction(comparison["delta"]["vnd"])
    assert (delta < 0) if cheaper else (delta > 0)
    assert comparison["cost_model_id"] == "LEGACY"
    assert comparison["all_road"]["verification"]["violations"] == []
    assert sum(
        Fraction(a["assignment_cost_vnd"])
        for a in comparison["all_road"]["assignments"]
    ) == Fraction(comparison["all_road"]["metrics"]["total_cost_vnd"])
    assert request.evidence == before
    assert evaluate_saved(request) == result


def test_r7_and_r6_infeasible_references_keep_totals(case):
    for options, violation in [
        ({"epsilon": 10}, "R7: emissions exceeded"),
        ({"locked": True}, "R6: lock violated"),
    ]:
        response = evaluate_saved(saved_request(case, **options))
        road = response["comparison"]["all_road"]
        assert violation in road["verification"]["violations"]
        assert Fraction(road["metrics"]["total_cost_vnd"]) > 0
        assert response["comparison"]["delta"] is not None


def test_missing_tariff_or_precheck_is_rejected_without_inference(case):
    for field in ("road_costs", "external_checks"):
        request = saved_request(case)
        if field == "road_costs":
            request.evidence["f5_input"].pop(field)
            request.evidence["input_sha256"] = digest(request.evidence["f5_input"])
        else:
            request.evidence[field] = {}
        request.context_sha256 = digest(request.evidence)
        with pytest.raises((ValueError, KeyError)):
            evaluate_saved(request)


def test_foreign_hash_and_tampered_milp_are_rejected(case):
    request = saved_request(case)
    request.context_sha256 = "b" * 64
    with pytest.raises(ValueError, match="context hash"):
        evaluate_saved(request)
    request = saved_request(case)
    request.evidence["milp_result"]["plan"]["metrics"]["total_cost_vnd"] = "1"
    request.context_sha256 = digest(request.evidence)
    with pytest.raises(ValueError, match="Stored MILP"):
        evaluate_saved(request)


def test_http_gate_and_real_calculator(case, monkeypatch):
    client = TestClient(service.app)
    request = saved_request(case).model_dump()
    monkeypatch.setenv("RESEARCH_PLANNING_ENABLED", "false")
    assert (
        client.post("/internal/v1/research-planning/all-road", json=request).status_code
        == 403
    )
    monkeypatch.setenv("RESEARCH_PLANNING_ENABLED", "true")
    response = client.post("/internal/v1/research-planning/all-road", json=request)
    assert response.status_code == 200, response.text
    assert response.json()["calculator_version"] == "saved-all-road.v1"
