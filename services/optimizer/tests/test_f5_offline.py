"""Real SCIP, independent certificates, corrupted plans and toy regression."""

import csv
import importlib.util
import json
from fractions import Fraction
from itertools import product
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from bargelink_optimizer.f5_models import Assignment, F5Input, OfflinePlan
from bargelink_optimizer.f5_offline import vectors
from bargelink_optimizer.milp import solve_plan
from bargelink_optimizer.toy_milp import ToyPlan, ToyResult, solve_toy
from bargelink_optimizer.toy_validator import expected_cost, validate_toy
from bargelink_optimizer.validator import validate_plan

SERVICE = Path(__file__).resolve().parents[1]
FIXTURES = SERVICE / "tests/fixtures/f5"
CASES = sorted(p.stem for p in FIXTURES.glob("*.json"))


def load(name: str = "mixed") -> F5Input:
    return F5Input.model_validate_json((FIXTURES / f"{name}.json").read_bytes())


def candidate(
    inp: F5Input, choices: tuple[str, ...], opened: tuple[str, ...]
) -> OfflinePlan:
    return OfflinePlan(
        assignments=tuple(
            Assignment(
                shipment_id=s.id,
                option="ROAD" if c == "ROAD" else "MULTIMODAL",
                trip_id=None if c == "ROAD" else c,
            )
            for s, c in zip(inp.model.shipments, choices, strict=True)
        ),
        opened_trips=opened,
        expected_cost_vnd="0",
    )


@pytest.mark.parametrize("name", CASES)
def test_every_fixture_against_exhaustive_certificate(name: str) -> None:
    inp = load(name)
    choices = ("ROAD", *(j.id for j in inp.model.trips))
    feasible = []
    for pick in product(choices, repeat=len(inp.model.shipments)):
        for z in product((0, 1), repeat=len(inp.model.trips)):
            plan = candidate(
                inp,
                pick,
                tuple(j.id for j, v in zip(inp.model.trips, z, strict=True) if v),
            )
            v = vectors(inp, plan)
            if not validate_toy(inp.model, v):
                feasible.append(expected_cost(inp.model, v))
    got = solve_plan(inp)
    if not feasible:
        assert got["solve_status"] == "INFEASIBLE"
        assert got["plan"] is None
        assert got["validator"]["checked"] is False
    else:
        assert got["solve_status"] == "OPTIMAL"
        assert Fraction(got["plan"]["expected_cost_vnd"]) == min(feasible)
        assert got["validator"]["valid"] is True
        assert not got["validator"]["violations"]
        assert sum(Fraction(row["total_vnd"]) for row in got["cost_breakdown"]) == min(
            feasible
        )


@pytest.mark.parametrize(
    "name,total,modes",
    [
        ("all-road", 37000000, {"ROAD"}),
        ("all-multimodal", 19500000, {"MULTIMODAL"}),
        ("mixed", 23500000, {"ROAD", "MULTIMODAL"}),
        ("capacity", 24500000, {"MULTIMODAL"}),
        ("late-cutoff", 37000000, {"ROAD"}),
        ("risk-excluded", 37000000, {"ROAD"}),
        ("r7-cap", 24500000, {"MULTIMODAL"}),
    ],
)
def test_hand_totals_and_modes(name: str, total: int, modes: set[str]) -> None:
    result = solve_plan(load(name))
    assert Fraction(result["plan"]["expected_cost_vnd"]) == total
    assert {a["option"] for a in result["plan"]["assignments"]} == modes
    if name == "r7-cap":
        assert len(result["plan"]["opened_trips"]) == 2


def test_old_toy_result_is_preserved() -> None:
    inp = load()
    old = solve_toy(inp.model)
    new = solve_plan(inp)
    assert old.plan == vectors(inp, OfflinePlan.model_validate(new["plan"]))
    assert old.expected_cost_vnd == 23500000


@pytest.mark.parametrize(
    "rule", ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "COST_TOTAL"]
)
def test_corrupted_plans_or_policy_are_rejected_independently(rule: str) -> None:
    raw = load().model_dump(mode="json")
    inp = F5Input.model_validate(raw)
    plan = OfflinePlan.model_validate(solve_plan(inp)["plan"])
    if rule == "R1":
        plan = plan.model_copy(update={"assignments": plan.assignments[:-1]})
    elif rule == "R2":
        plan = plan.model_copy(update={"opened_trips": ()})
    elif rule == "R3":
        assignments = tuple(
            a.model_copy(update={"option": "MULTIMODAL", "trip_id": "J2"})
            if a.shipment_id == "S2"
            else a
            for a in plan.assignments
        )
        plan = plan.model_copy(
            update={"assignments": assignments, "opened_trips": ("J1", "J2")}
        )
    elif rule == "R4":
        raw["model"]["beta_bps"] = 999
    elif rule == "R5":
        raw["model"]["max_chartered_trips"] = 0
    elif rule == "R6":
        raw["model"]["locks"] = [{"shipment": "S1", "option": "ROAD"}]
    elif rule == "R7":
        raw["model"]["emission_cap_kgco2e"] = 219
    else:
        plan = plan.model_copy(update={"expected_cost_vnd": "23500001"})
    inp = F5Input.model_validate(raw)
    result = validate_plan(inp, plan)
    assert not result["valid"]
    assert rule in result["violations"]


@pytest.mark.parametrize(
    "change",
    ["unknown_trip", "duplicate_trip", "duplicate_lot", "unknown_lot", "bad_cost"],
)
def test_malformed_plan_is_not_accepted(change: str) -> None:
    inp = load()
    plan = OfflinePlan.model_validate(solve_plan(inp)["plan"])
    if change == "unknown_trip":
        plan = plan.model_copy(update={"opened_trips": ("unknown",)})
    elif change == "duplicate_trip":
        plan = plan.model_copy(update={"opened_trips": ("J1", "J1")})
    elif change == "duplicate_lot":
        plan = plan.model_copy(
            update={"assignments": (*plan.assignments, plan.assignments[0])}
        )
    elif change == "unknown_lot":
        plan = plan.model_copy(
            update={
                "assignments": (
                    plan.assignments[0].model_copy(update={"shipment_id": "unknown"}),
                    *plan.assignments[1:],
                )
            }
        )
    else:
        plan = plan.model_copy(update={"expected_cost_vnd": "1/0"})
    assert validate_plan(inp, plan)["valid"] is False


@pytest.mark.parametrize(
    "change",
    [
        "missing_cost",
        "bad_sum",
        "duplicate_component",
        "wrong_basis",
        "fractional_price",
        "bool_price",
        "null_price",
        "real",
        "odd_capacity",
        "naive_time",
        "unknown_key",
        "unknown_version",
        "duplicate_cost_record",
        "unsafe_objective",
        "empty_reason",
    ],
)
def test_input_guards(change: str) -> None:
    raw = load().model_dump(mode="json")
    if change == "missing_cost":
        raw["multimodal_costs"].pop()
    elif change == "bad_sum":
        raw["road_costs"][0]["components"][0]["amount_vnd"] += 1
    elif change == "duplicate_component":
        raw["road_costs"][0]["components"].append(raw["road_costs"][0]["components"][0])
    elif change == "wrong_basis":
        raw["road_costs"][0]["basis"] = "VND/TEU"
    elif change in ("fractional_price", "bool_price", "null_price"):
        raw["road_costs"][0]["components"][0]["amount_vnd"] = {
            "fractional_price": 1.5,
            "bool_price": True,
            "null_price": None,
        }[change]
    elif change == "real":
        raw["data_status"] = "real"
    elif change == "odd_capacity":
        raw["model"]["trips"][0]["capacity_teu"] = 3
    elif change == "naive_time":
        raw["model"]["shipments"][0]["ready_at"] = "2026-11-02T00:00:00"
    elif change == "unknown_key":
        raw["production"] = True
    elif change == "unknown_version":
        raw["contract_version"] = "f5.1"
    elif change == "duplicate_cost_record":
        raw["road_costs"].append(raw["road_costs"][0])
    elif change == "unsafe_objective":
        raw["model"]["shipments"][0]["truck_vnd_per_container"] = 2**53
        raw["road_costs"][0]["components"] = [{"code": "all", "amount_vnd": 2**53}]
    else:
        raw["model"]["reason"] = " "
    with pytest.raises(ValidationError):
        F5Input.model_validate(raw)


def test_boundary_times_and_probability_are_inclusive() -> None:
    raw = load().model_dump(mode="json")
    raw["model"]["shipments"][0]["ready_at"] = "2026-11-02T10:00:00Z"
    raw["model"]["shipments"][1]["cutoff_at"] = "2026-11-02T20:00:00Z"
    result = solve_plan(F5Input.model_validate(raw))
    assert result["solve_status"] == "OPTIMAL"
    assert result["plan"]["expected_cost_vnd"] == "23500000"


def test_exact_fractional_penalty_and_fixed_fee_once_per_trip() -> None:
    raw = load("all-multimodal").model_dump(mode="json")
    for s in raw["model"]["shipments"]:
        s["penalty_vnd_per_container"] = 1
    for pair in raw["model"]["pairs"]:
        pair["p_bps"] = 1
    result = solve_plan(F5Input.model_validate(raw))
    assert result["plan"]["expected_cost_vnd"] == str(
        Fraction(16000000) + Fraction(4, 10000)
    )
    fixed = [r for r in result["cost_breakdown"] if r["basis"] == "VND/trip"]
    assert len(fixed) == 1 and fixed[0]["total_vnd"] == "4000000"


def test_saved_plan_validator_does_not_call_scip(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    inp = load()
    plan = OfflinePlan.model_validate(solve_plan(inp)["plan"])
    import ortools.linear_solver.pywraplp as lp

    def fail(*args: Any, **kwargs: Any) -> None:
        raise AssertionError("validator invoked solver")

    monkeypatch.setattr(lp.Solver, "CreateSolver", fail)
    assert validate_plan(inp, plan)["valid"]


@pytest.mark.parametrize("status", ["TIMEOUT", "INFEASIBLE", "ERROR", "FEASIBLE"])
def test_termination_statuses_never_fabricate_plan(
    monkeypatch: pytest.MonkeyPatch, status: str
) -> None:
    import bargelink_optimizer.f5_offline as offline

    inp = load()
    if status == "FEASIBLE":
        stub = solve_toy(inp.model).model_copy(update={"status": status})
    else:
        stub = ToyResult(status=status, solver_version="termination-test")  # type: ignore[arg-type]
    monkeypatch.setattr(offline, "solve_toy", lambda *a, **k: stub)
    got = solve_plan(inp)
    assert got["solve_status"] == status
    assert (got["plan"] is not None) == (status == "FEASIBLE")
    assert got["validator"]["checked"] == (status == "FEASIBLE")


def test_objective_mismatch_and_corrupt_solver_plan_are_not_published(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    import bargelink_optimizer.f5_offline as offline

    inp = load()
    real = solve_toy(inp.model)
    for stub in [
        real.model_copy(update={"objective_scaled": 0}),
        real.model_copy(
            update={"plan": ToyPlan(road=(1, 1, 1), barge=(0,) * 6, opened=(0, 0))}
        ),
    ]:
        monkeypatch.setattr(offline, "solve_toy", lambda *a, _stub=stub, **k: _stub)
        got = solve_plan(inp)
        assert got["solve_status"] == "ERROR"
        assert got["plan"] is None
        assert got["validator"]["valid"] is False


def test_many_shipments_and_mixed_container_counts() -> None:
    raw = load("all-multimodal").model_dump(mode="json")
    template = raw["model"]["shipments"][0]
    raw["model"]["shipments"] = [
        dict(template, id=f"S{i:03}", n20=1, n40=1) for i in range(120)
    ]
    raw["model"]["pairs"] = [
        dict(raw["model"]["pairs"][0], shipment=s["id"], trip=j["id"])
        for s in raw["model"]["shipments"]
        for j in raw["model"]["trips"]
    ]
    raw["model"]["emission_cap_kgco2e"] = 100000
    for j in raw["model"]["trips"]:
        j["capacity_teu"] = 400
    raw["road_costs"] = [
        dict(raw["road_costs"][0], shipment=s["id"]) for s in raw["model"]["shipments"]
    ]
    raw["multimodal_costs"] = [
        dict(raw["multimodal_costs"][0], shipment=p["shipment"], trip=p["trip"])
        for p in raw["model"]["pairs"]
    ]
    inp = F5Input.model_validate(raw)
    result = solve_plan(inp, time_limit_ms=60000)
    assert result["solve_status"] == "OPTIMAL"
    assert len(result["plan"]["assignments"]) == 120
    assert result["validator"]["valid"]
    assert result["solver"]["elapsed_s"] < 60
    assert all(
        row["load_teu"] <= row["capacity_teu"]
        for row in result["validator"]["trip_loads"]
    )


def test_seeded_fixtures_and_registered_provenance() -> None:
    spec = importlib.util.spec_from_file_location(
        "f5_generator", SERVICE / "scripts/gen_f5_fixtures.py"
    )
    assert spec and spec.loader
    generator = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(generator)
    root = SERVICE.parents[1]
    with (root / "data/source_registry.csv").open(
        encoding="utf-8-sig", newline=""
    ) as f:
        rows = [r for r in csv.DictReader(f) if r["source_id"].startswith("SYN_F5_")]
    with (root / "data/param_catalog.csv").open(encoding="utf-8-sig", newline="") as f:
        catalog = {r["param_id"]: r for r in csv.DictReader(f)}
    assert len(rows) == len({r["source_id"] for r in rows})
    for name in CASES:
        raw = json.loads((FIXTURES / f"{name}.json").read_text())
        assert generator.build_case(name) == raw
        expected_fields = {path for path, _ in generator.numbers(raw)}
        actual = {
            r["field"] for r in rows if r["source_id"].startswith(f"SYN_F5_{name}_")
        }
        assert expected_fields == actual
    for row in rows:
        assert row["status"] == row["source_type"] == "synthetic"
        assert row["quote"] in (root / row["evidence_file"]).read_text()
        assert row["value"] in row["quote"]
        assert f"seed={generator.SEED}" in row["note"]
        assert row["source_url"] and row["accessed_at"]
        assert catalog[row["param_id"]]["unit"] == row["unit"]
    assert generator.build_case("mixed", generator.SEED + 1) != generator.build_case(
        "mixed"
    )


@pytest.mark.parametrize("budget", [0, -1, True, 1.5, 2**63])
def test_invalid_time_budget(budget: Any) -> None:
    with pytest.raises(ValueError):
        solve_plan(load(), time_limit_ms=budget)


def test_capacity_overflow_is_rejected_by_validator() -> None:
    good = load("all-multimodal")
    plan = OfflinePlan.model_validate(solve_plan(good)["plan"])
    raw = good.model_dump(mode="json")
    raw["model"]["trips"][0]["capacity_teu"] = 2
    assert "R2" in validate_plan(F5Input.model_validate(raw), plan)["violations"]


def test_scheduled_trips_do_not_consume_charter_limit() -> None:
    raw = load("all-multimodal").model_dump(mode="json")
    raw["model"]["max_chartered_trips"] = 0
    for j in raw["model"]["trips"]:
        j["chartered"] = False
    got = solve_plan(F5Input.model_validate(raw))
    assert got["solve_status"] == "OPTIMAL"
    assert got["plan"]["expected_cost_vnd"] == "19500000"
    assert got["validator"]["valid"]


def test_road_only_with_no_barge_trips() -> None:
    raw = load("all-road").model_dump(mode="json")
    raw["model"]["trips"] = []
    raw["model"]["pairs"] = []
    raw["multimodal_costs"] = []
    raw["trip_costs"] = []
    got = solve_plan(F5Input.model_validate(raw))
    assert got["solve_status"] == "OPTIMAL"
    assert got["plan"]["expected_cost_vnd"] == "37000000"
    assert all(a["option"] == "ROAD" for a in got["plan"]["assignments"])


@pytest.mark.parametrize("cheaper", [False, True])
def test_near_breakeven_is_not_decided_using_rounded_vnd(cheaper: bool) -> None:
    raw = load("all-multimodal").model_dump(mode="json")
    s = raw["model"]["shipments"][0]
    s.update(n20=1, n40=0, penalty_vnd_per_container=1)
    j = raw["model"]["trips"][0]
    j.update(fixed_vnd=0)
    pair = raw["model"]["pairs"][0]
    variable = 9999999 if cheaper else 10000000
    pair.update(p_bps=9999 if cheaper else 1, multimodal_vnd_per_container=variable)
    raw["model"].update(shipments=[s], trips=[j], pairs=[pair], beta_bps=10000)
    raw["road_costs"] = [raw["road_costs"][0]]
    raw["multimodal_costs"] = [
        {
            "shipment": s["id"],
            "trip": j["id"],
            "basis": "VND/container",
            "components": [{"code": "ALL", "amount_vnd": variable}],
        }
    ]
    raw["trip_costs"] = [
        {
            "trip": j["id"],
            "basis": "VND/trip",
            "components": [{"code": "FIXED", "amount_vnd": 0}],
        }
    ]
    got = solve_plan(F5Input.model_validate(raw))
    assert got["solve_status"] == "OPTIMAL"
    assert got["plan"]["assignments"][0]["option"] == (
        "MULTIMODAL" if cheaper else "ROAD"
    )
    assert Fraction(got["plan"]["expected_cost_vnd"]) == (
        Fraction(10000000) - Fraction(1, 10000) if cheaper else Fraction(10000000)
    )
