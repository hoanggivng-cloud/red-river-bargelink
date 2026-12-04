"""Synthetic test cases and real solver runs; no operational data or mock success."""

from copy import deepcopy
from datetime import datetime, timedelta
from fractions import Fraction
from importlib.resources import files
from itertools import product
from pathlib import Path
from shutil import copy2

import pytest

from bargelink_optimizer.f5_input import prepare_problem
from bargelink_optimizer.milp import solve_plan
from bargelink_optimizer.research_base import RUN, load_base
from bargelink_optimizer.validator import validate_plan

ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture
def case():
    payload, external, loading, _ = load_base(ROOT)
    # One homogeneous test-only lot and trip, retaining explicit precheck evidence.
    sid, tid = (
        payload["model"]["shipments"][0]["id"],
        payload["model"]["trips"][0]["id"],
    )
    m = payload["model"]
    m["shipments"] = m["shipments"][:1]
    m["trips"] = m["trips"][:1]
    m["pairs"] = [p for p in m["pairs"] if p["shipment"] == sid and p["trip"] == tid]
    payload["road_costs"] = [r for r in payload["road_costs"] if r["shipment"] == sid]
    payload["multimodal_costs"] = [
        r
        for r in payload["multimodal_costs"]
        if r["shipment"] == sid and r["trip"] == tid
    ]
    payload["trip_costs"] = [r for r in payload["trip_costs"] if r["trip"] == tid]
    for group in ["road_times", "shipment_gross"]:
        external[group] = {sid: external[group][sid]}
    external["trip_weight_budgets"] = {tid: external["trip_weight_budgets"][tid]}
    loading = [r for r in loading if r["shipment"] == sid and r["trip"] == tid]
    payload["scenario_id"] = "TEST_ONLY_MILP"
    payload["generation_method"] = "Explicit test-only variant; not approved BASE data."
    return payload, external, loading


def solve(case, **kwargs):
    p, e, loading = case
    return solve_plan(
        p, external_checks=e, icd_loading_checks=loading, allow_synthetic=True, **kwargs
    )


def test_packaged_schema_matches_tv2():
    assert (
        files("bargelink_optimizer").joinpath("f5-input.schema.json").read_bytes()
        == (
            ROOT / "data/research/data-contract-v1-2026-11-24/f5-input.schema.json"
        ).read_bytes()
    )


def test_exact_fraction_and_input_immutability(case):
    p, _, _ = case
    s = p["model"]["shipments"][0]
    s["penalty_vnd_per_container"] = 1
    p["model"]["pairs"][0]["p_bps"] = 1
    before = deepcopy(case)
    result = solve(case)
    assert result["solve_status"] == "OPTIMAL"
    assert result["metrics"]["total_cost_vnd"] == "46408000001/10000"
    assert result["assignments"][0]["miss_probability"] == "0.0001"
    assert case == before


@pytest.mark.parametrize("change", ["capacity", "risk", "time", "terminal", "charter"])
def test_ineligible_multimodal_uses_road(case, change):
    p, _, _ = case
    m = p["model"]
    if change == "capacity":
        m["trips"][0]["capacity_teu"] = 0
    if change == "risk":
        m["pairs"][0]["p_bps"] = m["beta_bps"] + 1
    if change == "time":
        m["pairs"][0]["drayage_h"] = 100
    if change == "terminal":
        m["trips"][0]["terminal"] = "TEST_OTHER_TERMINAL"
    if change == "charter":
        m["trips"][0]["chartered"] = True
    result = solve(case)
    assert result["solve_status"] == "OPTIMAL"
    assert result["assignments"][0]["option"] == "ROAD"
    assert result["opened_trip_costs"] == []


def test_risk_and_emissions_equality(case):
    m = case[0]["model"]
    m["pairs"][0]["p_bps"] = m["beta_bps"]
    m["emission_cap_kgco2e"] = m["pairs"][0]["kgco2e"]
    assert solve(case)["assignments"][0]["option"] == "MULTIMODAL"
    m["emission_cap_kgco2e"] -= 1
    result = solve(case)
    assert result["solve_status"] == "INFEASIBLE"
    assert result["metrics"] is None and result["assignments"] == []


def test_conflicting_and_ineligible_locks(case):
    m = case[0]["model"]
    sid, tid = m["shipments"][0]["id"], m["trips"][0]["id"]
    m["locks"] = [{"shipment": sid, "option": "ROAD"}, {"shipment": sid, "option": tid}]
    assert solve(case)["solve_status"] == "INFEASIBLE"
    m["locks"] = [{"shipment": sid, "option": tid}]
    m["trips"][0]["capacity_teu"] = 0
    assert solve(case)["solve_status"] == "INFEASIBLE"


def test_fixed_cost_charter_and_odd_teu_capacity(case):
    p, e, _ = case
    m = p["model"]
    s, t = m["shipments"][0], m["trips"][0]
    s["n20"], s["n40"] = 0, 2
    t["capacity_teu"] = 3
    assert solve(case)["assignments"][0]["option"] == "ROAD"
    t["capacity_teu"] = 5
    t["chartered"] = True
    t["fixed_vnd"] = 101
    p["trip_costs"][0]["components"] = [{"code": "TEST_FIXED", "amount_vnd": 101}]
    m["max_chartered_trips"] = 1
    e["shipment_gross"][s["id"]]["kg_per_lot"] = 52000
    result = solve(case)
    assert result["assignments"][0]["option"] == "MULTIMODAL"
    assert result["metrics"]["total_cost_vnd"] == "9341701"
    assert len(result["opened_trip_costs"]) == 1


@pytest.mark.parametrize(
    "change",
    [
        "float",
        "extra",
        "pair",
        "cost",
        "mixed",
        "seed",
        "binding",
        "gross",
        "road",
        "loading",
        "version",
        "duplicate_shipment",
        "duplicate_pair",
        "lineage",
        "missing_evidence",
    ],
)
def test_fail_closed(case, change):
    p, e, loading = case
    m = p["model"]
    sid = m["shipments"][0]["id"]
    if change == "float":
        m["emission_cap_kgco2e"] = 1.5
    if change == "extra":
        m["unknown"] = 0
    if change == "pair":
        m["pairs"] = []
    if change == "cost":
        p["road_costs"] = []
    if change == "mixed":
        m["shipments"][0]["n40"] = 1
    if change == "seed":
        p["seed"] = 2147483648
    if change == "binding":
        m["pairs"][0]["shipment"] = "UNKNOWN"
    if change == "gross":
        e["trip_weight_budgets"][m["trips"][0]["id"]][
            "available_container_gross_kg"
        ] = 0
    if change == "road":
        e["road_times"][sid]["planned_elapsed_h"] = 100
    if change == "loading":
        loading[0]["earliest_loading_complete_utc"] = "2030-01-01T00:00:00Z"
    if change == "version":
        p["contract_version"] = "unknown"
    if change == "duplicate_shipment":
        m["shipments"].append(deepcopy(m["shipments"][0]))
    if change == "duplicate_pair":
        m["pairs"].append(deepcopy(m["pairs"][0]))
    if change == "lineage":
        e["shipment_gross"][sid].pop("source_ref")
    if change == "missing_evidence":
        e.pop("road_times")
    with pytest.raises(ValueError):
        solve(case)


def test_optin_and_objectives(case):
    p, e, loading = case
    with pytest.raises(ValueError, match="opt-in"):
        solve_plan(p, external_checks=e, icd_loading_checks=loading)
    with pytest.raises(ValueError, match="cheapest"):
        solve(case, objective_mode="green")
    with pytest.raises(ValueError, match="budget"):
        solve(case, time_budget_s=61)


def test_postsolve_validator_catches_tampering(case):
    result = solve(case)
    p, e, loading = case
    problem = prepare_problem(p, e, loading, allow_synthetic=True)
    result["assignments"][0]["assignment_cost_vnd"] = "0"
    result["assignments"].append(deepcopy(result["assignments"][0]))
    assert len(validate_plan(problem, result)["violations"]) >= 2


def test_three_lot_hand_calculation_and_capacity(case):
    p, e, loading = case
    m = p["model"]
    template = deepcopy(m["shipments"][0])
    sid, tid = template["id"], m["trips"][0]["id"]
    for index in range(1, 3):
        new_id = f"TEST_LOT_{index}"
        m["shipments"].append({**template, "id": new_id})
        m["pairs"].append({**m["pairs"][0], "shipment": new_id})
        for group in ["road_costs", "multimodal_costs"]:
            p[group].append({**deepcopy(p[group][0]), "shipment": new_id})
        for group in ["road_times", "shipment_gross"]:
            e[group][new_id] = deepcopy(e[group][sid])
        loading.append({**loading[0], "shipment": new_id})
    for row in m["shipments"]:
        row["truck_vnd_per_container"] = 10
        row["penalty_vnd_per_container"] = 0
    for row in m["pairs"]:
        row["multimodal_vnd_per_container"] = 2
    for row in p["road_costs"]:
        row["components"] = [{"code": "TEST_ROAD", "amount_vnd": 10}]
    for row in p["multimodal_costs"]:
        row["components"] = [{"code": "TEST_MULTI", "amount_vnd": 2}]
    m["trips"][0].update(capacity_teu=2, fixed_vnd=5)
    p["trip_costs"][0]["components"] = [{"code": "TEST_FIXED", "amount_vnd": 5}]
    result = solve(case)
    # Two lots on barge, one road, fixed cost once: 2*2 + 10 + 5 = 19.
    assert result["metrics"]["total_cost_vnd"] == "19"
    assert sum(a["option"] == "MULTIMODAL" for a in result["assignments"]) == 2
    assert result["verification"]["trip_loads"][tid]["teu"] == 2


def test_exact_time_and_gross_boundaries(case):
    p, e, _ = case
    m = p["model"]
    s, t, pair = m["shipments"][0], m["trips"][0], m["pairs"][0]
    dt = datetime.fromisoformat
    pair["drayage_h"] = (
        int((dt(t["departure_at"]) - dt(s["ready_at"])).total_seconds()) // 3600
    )
    pair["terminal_buffer_h"] = (
        int((dt(s["cutoff_at"]) - dt(t["arrival_at"])).total_seconds()) // 3600
    )
    budget = e["trip_weight_budgets"][t["id"]]
    budget["available_container_gross_kg"] = e["shipment_gross"][s["id"]]["kg_per_lot"]
    assert solve(case)["assignments"][0]["option"] == "MULTIMODAL"
    pair["terminal_buffer_h"] += 1
    assert solve(case)["assignments"][0]["option"] == "ROAD"


def test_no_trips_all_road_and_zero_objective(case):
    p, e, loading = case
    p["model"]["trips"] = []
    p["model"]["pairs"] = []
    p["model"]["shipments"][0]["truck_vnd_per_container"] = 0
    p["road_costs"][0]["components"] = [{"code": "TEST_FREE", "amount_vnd": 0}]
    p["trip_costs"] = []
    p["multimodal_costs"] = []
    e["trip_weight_budgets"] = {}
    loading.clear()
    result = solve(case)
    assert result["solve_status"] == "OPTIMAL"
    assert result["metrics"]["total_cost_vnd"] == "0"


def test_budget_exhaustion_before_solver_is_not_infeasible(case, monkeypatch):
    # Control only the clock; no mock solver success or timeout benchmark claim.
    ticks = iter([0, 46, 46])
    monkeypatch.setattr("bargelink_optimizer.milp.monotonic", lambda: next(ticks))
    result = solve(case)
    assert result["solve_status"] == "TIMEOUT"
    assert result["execution"]["solver_invoked"] is False
    assert result["assignments"] == [] and result["metrics"] is None


@pytest.mark.parametrize("seed", [0, 2147483647])
def test_seed_bounds_execute(case, seed):
    case[0]["seed"] = seed
    assert solve(case)["solve_status"] == "OPTIMAL"


def test_one_ten_thousandth_vnd_difference_is_not_rounded(case):
    p, _, _ = case
    m = p["model"]
    m["beta_bps"] = 10000
    m["shipments"][0].update(truck_vnd_per_container=100, penalty_vnd_per_container=1)
    m["pairs"][0].update(multimodal_vnd_per_container=99, p_bps=9999)
    p["road_costs"][0]["components"] = [{"code": "TEST_ROAD", "amount_vnd": 100}]
    p["multimodal_costs"][0]["components"] = [{"code": "TEST_MULTI", "amount_vnd": 99}]
    result = solve(case)
    assert result["assignments"][0]["option"] == "MULTIMODAL"
    assert result["metrics"]["total_cost_vnd"] == "999999/10000"


def test_unsafe_scaled_objective_rejected(case):
    p, _, _ = case
    m = p["model"]
    m["shipments"][0]["truck_vnd_per_container"] = 2**40 + 1
    p["road_costs"][0]["components"] = [{"code": "TEST_ROAD", "amount_vnd": 2**40 + 1}]
    m["shipments"][0]["penalty_vnd_per_container"] = 1
    m["pairs"][0]["p_bps"] = 1
    with pytest.raises(ValueError, match="solver range"):
        solve(case)


def test_pinned_runner_rejects_artifact_tampering(tmp_path):
    target = tmp_path / RUN
    target.mkdir(parents=True)
    for name in ["manifest.json", "decision.json"]:
        copy2(ROOT / RUN / name, target / name)
    decision = target / "decision.json"
    decision.write_text(
        decision.read_text().replace("APPROVED_RESEARCH_ONLY", "TEST_ONLY")
    )
    with pytest.raises(ValueError, match="artifact hash mismatch"):
        load_base(tmp_path)


def test_real_base_matches_independent_exhaustive_minimum():
    p, e, loading, _ = load_base(ROOT)
    result = solve((p, e, loading))
    assert result["solve_status"] == "OPTIMAL"
    assert result["verification"]["violations"] == []
    m = p["model"]
    trips = {t["id"]: t for t in m["trips"]}
    pairs = {(r["shipment"], r["trip"]): r for r in m["pairs"]}
    choices = []
    for s in m["shipments"]:
        options = [
            (
                None,
                Fraction((s["n20"] + s["n40"]) * s["truck_vnd_per_container"]),
                s["truck_kgco2e"],
            )
        ]
        for tid, t in trips.items():
            r = pairs[s["id"], tid]
            dt = datetime.fromisoformat
            if (
                s["terminal"] == t["terminal"]
                and t["icd"] == m["icd"]
                and dt(s["ready_at"]) + timedelta(hours=r["drayage_h"])
                <= dt(t["departure_at"])
                and dt(t["arrival_at"]) + timedelta(hours=r["terminal_buffer_h"])
                <= dt(s["cutoff_at"])
                and r["p_bps"] <= m["beta_bps"]
            ):
                options.append(
                    (
                        tid,
                        (s["n20"] + s["n40"])
                        * (
                            Fraction(r["multimodal_vnd_per_container"])
                            + Fraction(
                                s["penalty_vnd_per_container"] * r["p_bps"], 10000
                            )
                        ),
                        r["kgco2e"],
                    )
                )
        choices.append(options)
    best = None
    for allocation in product(*choices):
        if sum(a[2] for a in allocation) > m["emission_cap_kgco2e"]:
            continue
        used = {a[0] for a in allocation if a[0]}
        if sum(trips[t]["chartered"] for t in used) > m["max_chartered_trips"]:
            continue
        if any(
            sum(
                s["n20"] + 2 * s["n40"]
                for s, a in zip(m["shipments"], allocation, strict=True)
                if a[0] == tid
            )
            > t["capacity_teu"]
            for tid, t in trips.items()
        ):
            continue
        value = sum(a[1] for a in allocation) + sum(trips[t]["fixed_vnd"] for t in used)
        best = value if best is None else min(best, value)
    assert Fraction(result["metrics"]["total_cost_vnd"]) == best
    assert len(result["assignments"]) == 16
