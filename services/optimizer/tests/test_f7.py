"""F7 baselines/benchmark on main's F5 core (real SCIP solver, no mock core)."""

import copy
import csv
import hashlib
import importlib.util
import json
import xml.etree.ElementTree as ET
from fractions import Fraction
from pathlib import Path
from typing import Any

import pytest

import bargelink_optimizer.f7_baselines as baselines
import bargelink_optimizer.f7_benchmark as bench
import bargelink_optimizer.milp as milp
from bargelink_optimizer.f7_baselines import (
    ALL_MULTIMODAL,
    ALL_ROAD,
    BASELINES,
    GREEDY,
    build_baseline,
    evaluate_baseline,
    plan_from_choices,
    savings,
)
from bargelink_optimizer.f7_benchmark import (
    CALIBRATION_SEEDS,
    F5,
    GENERATOR_CONFIG,
    GENERATOR_VERSION,
    HEURISTIC_FAILED,
    PROVEN_INFEASIBLE,
    RUNTIME_FIELDS,
    VALIDATION_SEEDS,
    F7Instance,
    audit_record,
    classify_failure,
    config_sha256,
    export,
    flat_rows,
    forbid_road,
    generate_instance,
    independent_check,
    instance_sha256,
    numeric_leaves,
    run_audited,
    run_instance,
    summarize,
    synthetic_prechecks,
)
from bargelink_optimizer.f7_charts import write_charts
from bargelink_optimizer.research_base import load_base
from bargelink_optimizer.validator import validate_plan

SERVICE = Path(__file__).resolve().parents[1]
ROOT = SERVICE.parents[1]
EXPECTED_BASE_TOTAL_VND = Fraction(152_556_800)


def strip_runtime(record: dict[str, Any]) -> dict[str, Any]:
    out = json.loads(json.dumps(record, default=str))
    for method in out["methods"].values():
        for key in RUNTIME_FIELDS:
            method.pop(key)
    return out


# --- a hand-computable 3-lot / 2-trip instance ---------------------------------
#
# Lots (truck 9,000,000 / container, truck 100 kgCO2e / container, 150 for a 40ft):
#   A 1x20ft (1 TEU)   B 1x40ft (2 TEU)   C 2x20ft (2 TEU)
# Trips: J1 cap 4 TEU fixed 3,000,000 (p=5%)    J2 cap 40 TEU fixed 5,000,000 (p=10%,
# chartered, max 1). Barge 3,000,000 / container + penalty 10,000,000 x p.
#   => J1 3,500,000 / container, J2 4,000,000 / container.
# ALL_ROAD = 4 containers x 9,000,000 = 36,000,000.
# Optimum = everything on J2: 4 x 4,000,000 + 5,000,000 = 21,000,000 (J1 holds 4 TEU
# so C cannot join A+B there; A+B on J1 + C on J2 = 10,000,000 + 13,000,000
# = 23,000,000).
# Both heuristics take the cheap marginal J1 first and end at 23,000,000.

TINY_RAW_TIMES = {
    "ready": "2026-11-02T00:00:00Z",
    "cutoff_A": "2026-11-08T06:00:00Z",  # 150 h
    "cutoff_B": "2026-11-08T16:00:00Z",  # 160 h
    "cutoff_C": "2026-11-09T02:00:00Z",  # 170 h
    "dep_J1": "2026-11-06T00:00:00Z",  # 96 h
    "arr_J1": "2026-11-06T06:00:00Z",
    "dep_J2": "2026-11-07T00:00:00Z",  # 120 h
    "arr_J2": "2026-11-07T06:00:00Z",
}


def tiny_instance(
    *,
    cap: int = 10_000,
    locks: list[dict[str, str]] | None = None,
) -> F7Instance:
    t = TINY_RAW_TIMES
    lots = [("A", 1, 0, t["cutoff_A"], 100), ("B", 0, 1, t["cutoff_B"], 150)]
    lots.append(("C", 2, 0, t["cutoff_C"], 200))
    shipments, road_costs = [], []
    for sid, n20, n40, cutoff, kg in lots:
        shipments.append(
            {
                "id": sid,
                "park": "SYN-IP-A",
                "terminal": "SYN-PORT",
                "n20": n20,
                "n40": n40,
                "ready_at": t["ready"],
                "cutoff_at": cutoff,
                "truck_vnd_per_container": 9_000_000,
                "penalty_vnd_per_container": 10_000_000,
                "truck_kgco2e": kg,
            }
        )
        road_costs.append(
            {
                "shipment": sid,
                "basis": "VND/container",
                "components": [{"code": "TRUCK", "amount_vnd": 9_000_000}],
            }
        )
    trips = [
        {
            "id": "J1",
            "icd": "SYN-ICD",
            "terminal": "SYN-PORT",
            "departure_at": t["dep_J1"],
            "arrival_at": t["arr_J1"],
            "capacity_teu": 4,
            "fixed_vnd": 3_000_000,
            "chartered": False,
        },
        {
            "id": "J2",
            "icd": "SYN-ICD",
            "terminal": "SYN-PORT",
            "departure_at": t["dep_J2"],
            "arrival_at": t["arr_J2"],
            "capacity_teu": 40,
            "fixed_vnd": 5_000_000,
            "chartered": True,
        },
    ]
    trip_costs = [
        {
            "trip": j["id"],
            "basis": "VND/trip",
            "components": [{"code": "BARGE", "amount_vnd": j["fixed_vnd"]}],
        }
        for j in trips
    ]
    pairs, multimodal = [], []
    for s in shipments:
        for j, bps in (("J1", 500), ("J2", 1000)):
            pairs.append(
                {
                    "shipment": s["id"],
                    "trip": j,
                    "multimodal_vnd_per_container": 3_000_000,
                    "p_bps": bps,
                    "drayage_h": 2,
                    "terminal_buffer_h": 2,
                    "kgco2e": 40 * (s["n20"] + s["n40"]) + 20 * s["n40"],
                }
            )
            multimodal.append(
                {
                    "shipment": s["id"],
                    "trip": j,
                    "basis": "VND/container",
                    "components": [{"code": "BARGE_VAR", "amount_vnd": 3_000_000}],
                }
            )
    payload = {
        "contract_version": "f5-offline.1",
        "scenario_id": "f7-tiny",
        "data_status": "synthetic",
        "seed": 1,
        "generation_method": "hand-built F7 unit-test instance",
        "model": {
            "status": "synthetic",
            "reason": "SYNTHETIC unit test; no real data.",
            "industrial_parks": ["SYN-IP-A"],
            "icd": "SYN-ICD",
            "terminal": "SYN-PORT",
            "beta_bps": 1000,
            "max_chartered_trips": 1,
            "emission_cap_kgco2e": cap,
            "shipments": shipments,
            "trips": trips,
            "pairs": pairs,
            "locks": locks or [],
        },
        "road_costs": road_costs,
        "multimodal_costs": multimodal,
        "trip_costs": trip_costs,
    }
    external, loading = synthetic_prechecks(payload, GENERATOR_CONFIG["prechecks"])
    return F7Instance(payload, external, loading)


# --- baselines -------------------------------------------------------------


def test_hand_computed_three_lot_instance() -> None:
    inst = tiny_instance()
    road = evaluate_baseline(inst.problem, ALL_ROAD)
    assert road["feasible"] and road["cost"] == Fraction(36_000_000)
    assert road["plan"]["opened_trip_costs"] == []
    assert road["metrics"]["barge_teu_share"] == 0
    assert road["metrics"]["trip_utilization"] is None
    mm = evaluate_baseline(inst.problem, ALL_MULTIMODAL)
    gr = evaluate_baseline(inst.problem, GREEDY)
    assert mm["cost"] == gr["cost"] == Fraction(23_000_000)
    assert {a["option"] for a in mm["plan"]["assignments"]} == {"MULTIMODAL"}
    record = run_audited(inst)
    assert record["audit_issues"] == []
    f5 = record["methods"][F5]
    assert f5["status"] == "OPTIMAL" and f5["cost"] == Fraction(21_000_000)
    assert {a["trip_id"] for a in f5["plan"]["assignments"]} == {"J2"}
    assert f5["metrics"]["opened_trips"] == 1
    assert f5["metrics"]["barge_teu_share"] == 1
    assert f5["metrics"]["trip_utilization"] == pytest.approx(
        5 / 40
    )  # 1 + 2 + 2 TEU on a 40 TEU trip
    assert f5["optimality_gap_pct"] == pytest.approx(0, abs=1e-6)
    assert record["methods"][F5]["saving_vs_all_road"] == {
        "vnd": Fraction(15_000_000),
        "pct": pytest.approx(15 / 36 * 100),
    }
    assert record["methods"][GREEDY]["f5_saving_vs_method"] == {
        "vnd": Fraction(2_000_000),
        "pct": pytest.approx(2 / 23 * 100),
    }


def test_all_road_violates_r7_when_the_cap_is_below_truck_emissions() -> None:
    row = evaluate_baseline(tiny_instance(cap=300).problem, ALL_ROAD)  # trucks emit 450
    assert not row["feasible"] and row["violations"] == ["R7: emissions exceeded"]
    assert row["cost"] is None and row["plan"] is None and row["metrics"] is None


def test_all_road_is_rejected_under_a_barge_lock() -> None:
    inst = tiny_instance(locks=[{"shipment": "A", "option": "J1"}])
    row = evaluate_baseline(inst.problem, ALL_ROAD)
    assert not row["feasible"] and "R6: lock violated" in row["violations"]
    assert row["cost"] is None and row["plan"] is None
    # The locked baselines honour the lock and stay validator-clean.
    for name in (ALL_MULTIMODAL, GREEDY):
        locked = evaluate_baseline(inst.problem, name)
        assert locked["feasible"]
        chosen = {a["shipment_id"]: a["trip_id"] for a in locked["plan"]["assignments"]}
        assert chosen["A"] == "J1"


@pytest.mark.parametrize("n,seed", [(10, 20261119), (30, 20261119), (60, 20261120)])
def test_every_feasible_baseline_obeys_r1_to_r7_on_generated_instances(
    n: int, seed: int
) -> None:
    inst = generate_instance(n, seed)
    for method in BASELINES:
        row = evaluate_baseline(inst.problem, method)
        if row["feasible"]:
            assert validate_plan(inst.problem, row["plan"])["violations"] == []
            problems, independent = independent_check(inst, row["plan"])
            assert problems == [] and independent == row["cost"]
        else:
            assert row["cost"] is None and row["plan"] is None
            assert row["metrics"] is None


def test_greedy_is_feasible_and_respects_capacity_at_120_lots() -> None:
    inst = generate_instance(120, 20261117)
    gr = evaluate_baseline(inst.problem, GREEDY)
    assert gr["feasible"] and len(gr["plan"]["assignments"]) == 120
    trips = {t["id"]: t for t in inst.payload["model"]["trips"]}
    for tid, load in validate_plan(inst.problem, gr["plan"])["trip_loads"].items():
        assert load["teu"] <= trips[tid]["capacity_teu"]
    mm = evaluate_baseline(inst.problem, ALL_MULTIMODAL)
    if mm["feasible"]:
        assert {a["option"] for a in mm["plan"]["assignments"]} == {"MULTIMODAL"}


def test_all_multimodal_reports_failure_for_lot_without_eligible_trip() -> None:
    inst = generate_instance(10, 20261117)
    row = evaluate_baseline(inst.problem, ALL_MULTIMODAL)
    assert not row["feasible"]
    assert row["reason"].startswith("NO_FEASIBLE_OPTION:")
    assert row["cost"] is None


def test_baseline_rejected_by_validator_has_no_cost(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    inst = tiny_instance()
    # Every lot on the 4-TEU trip J1: 5 TEU, violates R2.
    overloaded = plan_from_choices(
        inst.problem, {s: ("MULTIMODAL", "J1") for s in ("A", "B", "C")}
    )
    monkeypatch.setattr(baselines, "build_baseline", lambda *_: (overloaded, None))
    row = evaluate_baseline(inst.problem, GREEDY)
    assert row["status"] == "NO_FEASIBLE_PLAN"
    assert row["reason"] == "VALIDATOR_REJECTED"
    assert "R2: capacity exceeded" in row["violations"]
    assert row["cost"] is None and row["plan"] is None


def test_unknown_baseline_is_rejected() -> None:
    with pytest.raises(ValueError):
        build_baseline(tiny_instance().problem, "RANDOM")


def test_baselines_on_the_pinned_base_never_beat_the_optimum() -> None:
    payload, external, loading, _ = load_base(ROOT)
    inst = F7Instance(payload, external, loading)
    f5 = inst.solve(60)
    assert f5["solve_status"] == "OPTIMAL"
    assert Fraction(f5["metrics"]["total_cost_vnd"]) == EXPECTED_BASE_TOTAL_VND
    for name in BASELINES:
        row = evaluate_baseline(inst.problem, name)
        if row["feasible"]:
            assert row["cost"] >= EXPECTED_BASE_TOTAL_VND
            assert independent_check(inst, row["plan"]) == ([], row["cost"])


# --- savings -----------------------------------------------------------------


def test_savings_arithmetic_and_sign() -> None:
    got = savings(Fraction(200), Fraction(150))
    assert got == {"vnd": Fraction(50), "pct": 25.0}
    worse = savings(Fraction(100), Fraction(125))
    assert worse and worse["vnd"] == -25 and worse["pct"] == -25.0
    assert savings(Fraction(7), Fraction(7)) == {"vnd": Fraction(0), "pct": 0.0}
    exact = savings(Fraction(3), Fraction(2))
    assert exact and exact["vnd"] == 1 and exact["pct"] == pytest.approx(100 / 3)


def test_savings_never_compare_with_missing_or_degenerate_plans() -> None:
    assert savings(None, Fraction(1)) is None
    assert savings(Fraction(1), None) is None
    assert savings(Fraction(0), Fraction(0)) is None


def conflicting_locks() -> F7Instance:
    """Two contradictory locks on lot A: R6 can never hold, so F5 is INFEASIBLE."""
    return tiny_instance(
        locks=[
            {"shipment": "A", "option": "ROAD"},
            {"shipment": "A", "option": "J1"},
        ]
    )


def test_infeasible_scenario_has_no_savings_anywhere() -> None:
    rec = run_instance(conflicting_locks())
    assert rec["methods"][F5]["status"] == "INFEASIBLE"
    assert all(not m["feasible"] for m in rec["methods"].values())
    for m in rec["methods"].values():
        assert m["saving_vs_all_road"] is None
        assert m["f5_saving_vs_method"] is None
        assert m["cost"] is None and m["plan"] is None


# --- cross-method consistency ---------------------------------------------


def test_f5_is_never_costlier_than_a_feasible_baseline_when_optimal() -> None:
    for n, seed in [(10, 20261119), (30, 20261117), (30, 20261119)]:
        rec = run_instance(generate_instance(n, seed))
        f5 = rec["methods"][F5]
        assert f5["status"] == "OPTIMAL" and f5["feasible"]
        for name in BASELINES:
            m = rec["methods"][name]
            if m["feasible"]:
                assert f5["cost"] <= m["cost"]
                assert m["f5_saving_vs_method"]["vnd"] >= 0
            else:
                assert m["f5_saving_vs_method"] is None
        assert f5["optimality_gap_pct"] is not None
        assert f5["optimality_gap_pct"] == pytest.approx(0, abs=0.05)


def test_there_is_exactly_one_f5_core() -> None:
    """F7 must call main's milp.solve_plan; no second MILP/validator/input model."""
    assert bench.solve_plan is milp.solve_plan
    for name in ("toy_milp", "toy_validator", "f5_offline"):
        assert importlib.util.find_spec(f"bargelink_optimizer.{name}") is None
    for module in (bench, baselines):
        text = Path(module.__file__).read_text(encoding="utf-8")
        assert "pywraplp" not in text and "BoolVar" not in text


# --- reproducibility ---------------------------------------------------------


def test_generator_is_deterministic_and_seed_sensitive() -> None:
    a = generate_instance(30, 20261117)
    b = generate_instance(30, 20261117)
    assert (a.payload, a.external, a.loading) == (b.payload, b.external, b.loading)
    assert instance_sha256(a) != instance_sha256(generate_instance(30, 20261118))
    assert a.payload["data_status"] == "synthetic"


@pytest.mark.parametrize("n", [10, 30, 60, 120])
def test_generated_instances_pass_main_prechecks_with_complete_sidecars(n: int) -> None:
    inst = generate_instance(n, 20261117)
    model = inst.payload["model"]
    assert len(model["shipments"]) == n
    assert len(model["pairs"]) == n * len(model["trips"])
    assert len(inst.loading) == len(model["pairs"])
    assert model["beta_bps"] == 1000 and inst.payload["data_status"] == "synthetic"
    # No mixed 20/40 lot (main's core rejects them) and every trip leaves after
    # every lot is ready.
    assert all(not (s["n20"] and s["n40"]) for s in model["shipments"])
    assert min(t["departure_at"] for t in model["trips"]) > max(
        s["ready_at"] for s in model["shipments"]
    )
    assert inst.problem.payload["scenario_id"] == inst.scenario_id


def test_benchmark_run_is_reproducible_except_runtime() -> None:
    first = run_instance(generate_instance(30, 20261118))
    second = run_instance(generate_instance(30, 20261118))
    assert strip_runtime(first) == strip_runtime(second)


def test_generator_is_frozen_by_version_config_and_golden_digests() -> None:
    assert GENERATOR_VERSION == "f7-gen.2"
    assert config_sha256() == (
        "2e9f4e0c9beb725dd09d3be03a8f1c09a177c30f051b97fee1ce1f5f201148ed"
    )
    golden = {
        (10, 20261117): (
            "f06765ab18ebb5812c76287edacfb9f71fa33f079eb45fd5488140f83028dfbc"
        ),
        (30, 20261119): (
            "376ba2d35eac4601bef86e4e32b547f9e4b41d25c7b79c2807943f9e99cf322d"
        ),
        (60, 20261120): (
            "7eee03df16200194d1c43142caf0868b3878a642b1bfde8d7e665467bf473af5"
        ),
        (120, 20261121): (
            "387f0f6accaa7fca2425bd454290ffa2fdcb6df429474dcba96d95e7f41b8b0b"
        ),
        (10, 20270101): (
            "76cfb379c653dfb1be95eeb6b581178e92e2ab1a360548ed57df6287103cf762"
        ),
        (120, 20270110): (
            "6e9ce41d171837eccb8938e7d1c78f066f713ea25534aae6de89ed963b2ef295"
        ),
    }
    for (n, seed), digest in golden.items():
        assert instance_sha256(generate_instance(n, seed)) == digest


def test_validation_seeds_are_independent_of_calibration_seeds() -> None:
    assert not set(CALIBRATION_SEEDS) & set(VALIDATION_SEEDS)
    assert len(VALIDATION_SEEDS) >= 2 * len(CALIBRATION_SEEDS)
    assert len(set(VALIDATION_SEEDS)) == len(VALIDATION_SEEDS)
    digests = {instance_sha256(generate_instance(30, s)) for s in VALIDATION_SEEDS}
    assert len(digests) == len(VALIDATION_SEEDS)


# --- audit and failure classification -------------------------------------


def test_audit_accepts_real_runs_and_flags_tampering() -> None:
    inst = generate_instance(10, 20261119)
    record = run_instance(inst)
    assert audit_record(inst, record) == []
    forged = copy.deepcopy(record)
    forged["methods"][GREEDY]["cost"] = Fraction(1)
    assert any("GREEDY" in i for i in audit_record(inst, forged))
    inst2 = generate_instance(10, 20261117)
    rec2 = run_instance(inst2)
    assert not rec2["methods"][ALL_MULTIMODAL]["feasible"]
    rec2["methods"][ALL_MULTIMODAL]["f5_saving_vs_method"] = {
        "vnd": Fraction(1),
        "pct": 1.0,
    }
    assert any("ALL_MULTIMODAL" in i for i in audit_record(inst2, rec2))
    rec3 = run_instance(inst2)
    rec3["methods"][ALL_MULTIMODAL]["failure_class"] = None
    assert any("not classified" in i for i in audit_record(inst2, rec3))


def test_audit_flags_a_plan_that_the_validator_would_reject() -> None:
    inst = tiny_instance()
    record = run_instance(inst)
    bad = plan_from_choices(
        inst.problem, {s: ("MULTIMODAL", "J1") for s in ("A", "B", "C")}
    )
    record["methods"][GREEDY]["plan"] = bad
    assert any("validator rejects" in i for i in audit_record(inst, record))


def test_proven_infeasible_all_multimodal_has_an_independent_witness() -> None:
    inst = generate_instance(10, 20261117)
    row = run_instance(inst)["methods"][ALL_MULTIMODAL]
    assert row["failure_class"] == PROVEN_INFEASIBLE and row["witness_cost"] is None
    # Independent necessary condition: some lot has no eligible trip at all.
    elig = baselines.eligibility(inst.problem)
    served = {sid for (sid, _tid), ok in elig.items() if ok}
    assert served != {s["id"] for s in inst.payload["model"]["shipments"]}
    assert forbid_road(inst).solve(60)["solve_status"] == "INFEASIBLE"


def test_forbid_road_forces_all_barge_and_matches_heuristic_ceiling() -> None:
    inst = generate_instance(10, 20261119)
    heuristic = evaluate_baseline(inst.problem, ALL_MULTIMODAL)
    assert heuristic["feasible"]
    original = copy.deepcopy(inst.payload)
    forced = forbid_road(inst).solve(60)
    assert forced["solve_status"] == "OPTIMAL"
    assert {a["option"] for a in forced["assignments"]} == {"MULTIMODAL"}
    assert Fraction(forced["metrics"]["total_cost_vnd"]) <= heuristic["cost"]
    assert inst.payload == original  # the original instance is untouched


def test_heuristic_miss_is_not_reported_as_infeasible(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    inst = generate_instance(10, 20261119)
    real = evaluate_baseline(inst.problem, ALL_MULTIMODAL)
    monkeypatch.setattr(
        baselines, "build_baseline", lambda *_: (None, "NO_FEASIBLE_OPTION:S000")
    )
    record = run_instance(inst)
    for name in (ALL_MULTIMODAL, GREEDY):
        row = record["methods"][name]
        assert not row["feasible"] and row["failure_class"] == HEURISTIC_FAILED
        assert row["f5_saving_vs_method"] is None  # never compared
    witness = record["methods"][ALL_MULTIMODAL]["witness_cost"]
    assert witness is not None and witness <= real["cost"]
    assert record["methods"][GREEDY]["witness_cost"] == record["methods"][F5]["cost"]


def test_all_road_and_scenario_failures_are_proven() -> None:
    locked = tiny_instance(locks=[{"shipment": "A", "option": "J1"}])
    assert (
        run_instance(locked)["methods"][ALL_ROAD]["failure_class"] == PROVEN_INFEASIBLE
    )
    inf = run_instance(conflicting_locks())["methods"]
    assert inf[GREEDY]["failure_class"] == PROVEN_INFEASIBLE
    assert inf[ALL_MULTIMODAL]["failure_class"] == PROVEN_INFEASIBLE
    assert inf[F5]["failure_class"] is None  # F5 reports its own solver status


def test_timeout_is_unknown_not_proven(monkeypatch: pytest.MonkeyPatch) -> None:
    inst = generate_instance(10, 20261117)
    monkeypatch.setattr(
        bench,
        "solve_plan",
        lambda *a, **k: {"solve_status": "TIMEOUT", "assignments": []},
    )
    got = classify_failure(
        inst, ALL_MULTIMODAL, {"status": "OPTIMAL", "feasible": True}, time_budget_s=1
    )
    assert got["failure_class"] == "UNKNOWN"


# --- summary pairing -----------------------------------------------------------


def test_summary_pairs_only_instances_where_both_plans_are_valid() -> None:
    records = [run_instance(generate_instance(10, s)) for s in CALIBRATION_SEEDS]
    rows = flat_rows(records, "calibration")
    summary = {(r["method"]): r for r in summarize(rows)}
    for name in BASELINES:
        both = sum(
            1
            for rec in records
            if rec["methods"][name]["feasible"] and rec["methods"][F5]["feasible"]
        )
        assert summary[name]["f5_paired"] == both
        failed = sum(1 for rec in records if not rec["methods"][name]["feasible"])
        assert summary[name]["feasible"] + failed == summary[name]["instances"]
        assert (
            summary[name]["failures_proven_infeasible"]
            + summary[name]["failures_heuristic"]
            + summary[name]["failures_unknown"]
            == failed
        )
    mm = summary[ALL_MULTIMODAL]
    assert mm["paired_with_all_road"] == mm["feasible"]
    assert mm["feasible"] < mm["instances"]


# --- exports and provenance -------------------------------------------------


def registry_header(name: str) -> list[str]:
    path = ROOT / "data" / name
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return next(csv.reader(stream))


def test_export_charts_and_provenance_are_complete(tmp_path: Path) -> None:
    results = {
        "calibration": [
            run_audited(generate_instance(10, s), 60) for s in (20261117, 20261119)
        ]
        + [run_audited(generate_instance(30, 20261119), 60)],
        "validation": [run_audited(generate_instance(10, 20270101), 60)],
    }
    registry = ROOT / "data" / "source_registry.csv"
    before = hashlib.sha256(registry.read_bytes()).hexdigest()
    paths = export(results, tmp_path, time_budget_s=60)
    assert hashlib.sha256(registry.read_bytes()).hexdigest() == before
    data = json.loads(paths["json"].read_text(encoding="utf-8"))
    assert data["meta"]["data_status"] == "synthetic"
    assert data["meta"]["generator_version"] == GENERATOR_VERSION
    assert data["meta"]["generator_config_sha256"] == config_sha256()
    assert data["meta"]["audit"]["issues"] == []
    assert len(data["rows"]) == 4 * sum(len(v) for v in results.values())
    header = paths["results_csv"].read_text(encoding="utf-8").splitlines()[0]
    for column in (
        "suite",
        "cost_vnd",
        "runtime_s",
        "optimality_gap_pct",
        "barge_teu_share",
        "trip_utilization",
        "saving_vs_all_road_pct",
        "f5_saving_vs_method_pct",
        "failure_class",
        "feasible",
        "instance_sha256",
    ):
        assert column in header.split(",")
    assert {r["suite"] for r in data["summary"]} == {"calibration", "validation"}
    for suite in ("calibration", "validation"):
        summary = summarize(flat_rows(results[suite], suite))
        charts = write_charts(summary, tmp_path / suite, label=suite)
        assert len(charts) == 5
        for chart in charts:
            text = chart.read_text(encoding="utf-8")
            assert ET.fromstring(text).tag.endswith("svg")
            assert "SYNTHETIC" in text and suite in text


def test_export_refuses_to_hide_unaudited_records(tmp_path: Path) -> None:
    record = run_instance(generate_instance(10, 20261119))  # no audit_issues key
    paths = export({"calibration": [record]}, tmp_path, time_budget_s=60)
    data = json.loads(paths["json"].read_text(encoding="utf-8"))
    assert any("not audited" in i for i in data["meta"]["audit"]["issues"])


def test_provenance_matches_registry_shape_and_never_collides(tmp_path: Path) -> None:
    results = {"calibration": [run_audited(generate_instance(10, 20261119), 60)]}
    paths = export(results, tmp_path, time_budget_s=60)
    with paths["provenance_csv"].open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    with paths["param_catalog_csv"].open(encoding="utf-8", newline="") as stream:
        catalog = list(csv.DictReader(stream))
    assert list(rows[0]) == registry_header("source_registry.csv")
    assert list(catalog[0]) == registry_header("param_catalog.csv")
    ids = [r["source_id"] for r in rows]
    assert len(ids) == len(set(ids)) and ids == [c["param_id"] for c in catalog]
    with (ROOT / "data/source_registry.csv").open(
        encoding="utf-8-sig", newline=""
    ) as stream:
        existing = {r["source_id"] for r in csv.DictReader(stream)}
    assert not existing & set(ids)
    assert all(i.startswith("SYN_F7_") for i in ids)
    for r in rows:
        assert r["status"] == r["source_type"] == "synthetic"
        assert r["quote"] == f"{r['field']} = {r['value']}"
        assert r["evidence_file"].endswith("f7_generator_config.json")
        assert r["note"] and r["unit"] and r["owner"] == "TV1"
    config = json.loads(paths["config_json"].read_text(encoding="utf-8"))
    assert config["config_sha256"] == config_sha256()
    fields = {r["field"] for r in rows}
    for path, _ in numeric_leaves(GENERATOR_CONFIG):
        assert f"generator.{path}" in fields
    assert {"seeds.calibration.0": "20261119"}.items() <= {
        (r["field"], r["value"]) for r in rows
    }


def test_no_f7_artifact_is_written_into_the_repository_by_default() -> None:
    spec = importlib.util.spec_from_file_location(
        "run_f7_defaults", SERVICE / "scripts" / "run_f7.py"
    )
    assert spec and spec.loader
    cli = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(cli)
    default = cli.SERVICE / ".cache" / "f7"
    ignored = (ROOT / ".gitignore").read_text(encoding="utf-8").splitlines()
    assert ".cache/" in ignored
    assert default.relative_to(ROOT).parts[2] == ".cache"


def test_run_f7_cli_end_to_end_audits_and_writes_everything(tmp_path: Path) -> None:
    spec = importlib.util.spec_from_file_location(
        "run_f7_cli", SERVICE / "scripts" / "run_f7.py"
    )
    assert spec and spec.loader
    cli = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(cli)
    code = cli.main(
        [
            "--sizes",
            "10",
            "--calibration-seeds",
            "20261119",
            "--validation-seeds",
            "20270101",
            "--out-dir",
            str(tmp_path),
        ]
    )
    assert code == 0
    for name in (
        "f7_results.csv",
        "f7_summary.csv",
        "f7_benchmark.json",
        "f7_generator_config.json",
        "f7_provenance.csv",
        "f7_param_catalog.csv",
        "calibration/f7_f5_savings.svg",
        "validation/f7_runtime.svg",
    ):
        assert (tmp_path / name).is_file()
