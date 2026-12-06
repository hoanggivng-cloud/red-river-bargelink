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
from bargelink_optimizer.f5_models import Assignment, F5Input, OfflinePlan
from bargelink_optimizer.f5_offline import vectors
from bargelink_optimizer.f7_baselines import (
    ALL_MULTIMODAL,
    ALL_ROAD,
    BASELINES,
    GREEDY,
    eligible,
    evaluate_baseline,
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
    audit_record,
    classify_failure,
    config_sha256,
    export,
    flat_rows,
    forbid_road,
    generate_instance,
    instance_sha256,
    numeric_leaves,
    run_audited,
    run_fixtures,
    run_instance,
    summarize,
)
from bargelink_optimizer.f7_charts import write_charts
from bargelink_optimizer.milp import solve_plan
from bargelink_optimizer.toy_validator import expected_cost, validate_toy
from bargelink_optimizer.validator import validate_plan

SERVICE = Path(__file__).resolve().parents[1]
FIXTURES = Path(__file__).parent / "fixtures" / "f5"


def load(name: str) -> F5Input:
    return F5Input.model_validate(
        json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))
    )


def strip_runtime(record: dict[str, Any]) -> dict[str, Any]:
    out = json.loads(json.dumps(record, default=str))
    for method in out["methods"].values():
        for key in RUNTIME_FIELDS:
            method.pop(key)
    return out


# --- baselines -------------------------------------------------------------


def with_cap(inp: F5Input, cap: int) -> F5Input:
    return inp.model_copy(
        update={"model": inp.model.model_copy(update={"emission_cap_kgco2e": cap})}
    )


def test_all_road_respects_r7_on_the_mixed_fixture() -> None:
    # mixed has cap 250 but trucks emit 200+100+100: ALL_ROAD must be rejected.
    row = evaluate_baseline(load("mixed"), ALL_ROAD)
    assert not row["feasible"] and row["violations"] == ["R7"]
    assert row["cost"] is None


def test_all_road_is_exact_sum_of_truck_costs_and_opens_nothing() -> None:
    inp = with_cap(load("mixed"), 1000)
    row = evaluate_baseline(inp, ALL_ROAD)
    # Hand calculation: S1 2 x 10M + S2 1 x 9M + S3 1 x 8M.
    assert row["cost"] == Fraction(37_000_000)
    assert row["feasible"] and row["plan"].opened_trips == ()
    assert {a.option for a in row["plan"].assignments} == {"ROAD"}
    assert row["metrics"]["barge_teu_share"] == 0
    assert row["metrics"]["trip_utilization"] is None


def test_all_road_infeasible_under_barge_lock_or_emission_cap() -> None:
    locked = load("infeasible")  # locks S1 to a trip
    row = evaluate_baseline(locked, ALL_ROAD)
    assert not row["feasible"] and "R6" in row["violations"]
    assert row["cost"] is None and row["plan"] is None


@pytest.mark.parametrize("name", [p.stem for p in sorted(FIXTURES.glob("*.json"))])
@pytest.mark.parametrize("method", BASELINES)
def test_baselines_on_every_f5_fixture_are_validator_clean_or_have_no_cost(
    name: str, method: str
) -> None:
    inp = load(name)
    row = evaluate_baseline(inp, method)
    if row["feasible"]:
        checked = validate_plan(inp, row["plan"])
        assert checked["valid"] and checked["violations"] == []
        # Independent arithmetic (toy_validator) agrees with the component total.
        v = vectors(inp, row["plan"])
        assert validate_toy(inp.model, v) == ()
        assert expected_cost(inp.model, v) == row["cost"]
    else:
        assert row["cost"] is None and row["plan"] is None
        assert row["metrics"] is None


@pytest.mark.parametrize("n,seed", [(10, 20261119), (30, 20261119), (60, 20261120)])
def test_every_feasible_baseline_obeys_r1_to_r7_on_generated_instances(
    n: int, seed: int
) -> None:
    inp = generate_instance(n, seed)
    for method in BASELINES:
        row = evaluate_baseline(inp, method)
        if row["feasible"]:
            assert validate_plan(inp, row["plan"])["violations"] == []


def test_all_multimodal_never_uses_road_and_greedy_is_feasible() -> None:
    inp = generate_instance(120, 20261117)
    mm = evaluate_baseline(inp, ALL_MULTIMODAL)
    gr = evaluate_baseline(inp, GREEDY)
    assert mm["feasible"]
    assert {a.option for a in mm["plan"].assignments} == {"MULTIMODAL"}
    assert gr["feasible"]
    assert len(gr["plan"].assignments) == 120
    assert all(
        t["load_teu"] <= t["capacity_teu"]
        for t in validate_plan(inp, gr["plan"])["trip_loads"]
    )


def test_all_multimodal_reports_failure_for_lot_without_eligible_trip() -> None:
    # Seed chosen where some lot has no eligible trip: heuristic cannot place it.
    inp = generate_instance(10, 20261117)
    row = evaluate_baseline(inp, ALL_MULTIMODAL)
    assert not row["feasible"]
    assert row["reason"].startswith("NO_FEASIBLE_OPTION:")
    assert row["cost"] is None


def test_baseline_rejected_by_validator_has_no_cost(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    inp = load("mixed")
    # S1 and S2 on a too-small, unopened trip: violates R2 (and more).
    bad = OfflinePlan(
        assignments=tuple(
            Assignment(shipment_id=s.id, option="MULTIMODAL", trip_id="J1")
            for s in inp.model.shipments
        ),
        opened_trips=(),
        expected_cost_vnd="1",
    )
    monkeypatch.setattr(baselines, "build_baseline", lambda *_: (bad, None))
    row = evaluate_baseline(inp, GREEDY)
    assert row["status"] == "NO_FEASIBLE_PLAN"
    assert row["reason"] == "VALIDATOR_REJECTED" and row["violations"]
    assert row["cost"] is None


def test_unknown_baseline_is_rejected() -> None:
    with pytest.raises(ValueError):
        evaluate_baseline(load("mixed"), "RANDOM")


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


def test_infeasible_scenario_has_no_savings_anywhere() -> None:
    rec = run_instance(load("infeasible"))
    assert all(not m["feasible"] for m in rec["methods"].values())
    for m in rec["methods"].values():
        assert m["saving_vs_all_road"] is None
        assert m["f5_saving_vs_method"] is None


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


def test_fixtures_suite_reuses_f5_fixtures() -> None:
    recs = run_fixtures(FIXTURES)
    assert [r["scenario_id"] for r in recs] == [
        load(p.stem).scenario_id for p in sorted(FIXTURES.glob("*.json"))
    ]
    mixed = next(r for r in recs if r["scenario_id"] == "mixed")
    # ALL_ROAD violates R7 on this fixture, so it carries no cost and no saving.
    assert mixed["methods"][F5]["feasible"]
    assert not mixed["methods"][ALL_ROAD]["feasible"]
    assert mixed["methods"][ALL_ROAD]["f5_saving_vs_method"] is None


# --- reproducibility ---------------------------------------------------------


def test_generator_is_deterministic_and_seed_sensitive() -> None:
    a = generate_instance(30, 20261117).model_dump(mode="json")
    assert a == generate_instance(30, 20261117).model_dump(mode="json")
    assert a != generate_instance(30, 20261118).model_dump(mode="json")
    assert a["data_status"] == "synthetic"


@pytest.mark.parametrize("n", [10, 30, 60, 120])
def test_generated_instances_have_requested_size_and_complete_costs(n: int) -> None:
    inp = generate_instance(n, 20261117)
    assert len(inp.model.shipments) == n
    assert len(inp.model.pairs) == n * len(inp.model.trips)
    assert inp.model.beta_bps == 1000 and inp.data_status == "synthetic"


def test_benchmark_run_is_reproducible_except_runtime() -> None:
    first = run_instance(generate_instance(30, 20261118))
    second = run_instance(generate_instance(30, 20261118))
    assert strip_runtime(first) == strip_runtime(second)


def test_generator_is_frozen_by_version_config_and_golden_digests() -> None:
    assert GENERATOR_VERSION == "f7-gen.1"
    assert config_sha256() == (
        "c3716a7c332d0271eba310c508559076b841d2fb8da6eef262001ac46402c39e"
    )
    golden = {
        (
            10,
            20261117,
        ): "724afe14095d8575e575a34b6496d74f95da413bfa3cfa775f71d685fb00ae93",
        (
            30,
            20261119,
        ): "b457cf7d7a2fc6de534e2f8b0c1ac10a78f86c4fe6dc59936fa67699d971efb8",
        (
            60,
            20261120,
        ): "ba2fa32012c9fe55261b9ee7dae08072f60ccb6e84f2e2e3708e3c281979bc8e",
        (
            120,
            20261121,
        ): "02e5aac45963fabc14f0a75bd31491dbe4def23ffe8dca4b0842eb84fcb33826",
        (
            10,
            20270101,
        ): "ec0808490f9471db6b90771632bc066ff8b67e482fb4e2e1c3918edbea801517",
        (
            120,
            20270110,
        ): "5bb1da41eb1940f9e765c706153fdbe8a51880e0e53fc484be48bb51178ced76",
    }
    for (n, seed), digest in golden.items():
        assert instance_sha256(generate_instance(n, seed)) == digest


def test_validation_seeds_are_independent_of_calibration_seeds() -> None:
    assert not set(CALIBRATION_SEEDS) & set(VALIDATION_SEEDS)
    assert len(VALIDATION_SEEDS) >= 2 * len(CALIBRATION_SEEDS)
    assert len(set(VALIDATION_SEEDS)) == len(VALIDATION_SEEDS)
    # Different seeds must give different instances, not a relabelled copy.
    digests = {instance_sha256(generate_instance(30, s)) for s in VALIDATION_SEEDS}
    assert len(digests) == len(VALIDATION_SEEDS)


# --- audit and failure classification -------------------------------------


def test_audit_accepts_real_runs_and_flags_tampering() -> None:
    inp = generate_instance(10, 20261119)
    record = run_instance(inp)
    assert audit_record(inp, record) == []
    # A cheaper-than-possible baseline cost is not reproducible from its plan.
    forged = copy.deepcopy(record)
    forged["methods"][GREEDY]["cost"] = Fraction(1)
    assert any("GREEDY" in i for i in audit_record(inp, forged))
    # A saving attached to a plan that failed validation must be flagged.
    inp2 = generate_instance(10, 20261117)
    rec2 = run_instance(inp2)
    assert not rec2["methods"][ALL_MULTIMODAL]["feasible"]
    rec2["methods"][ALL_MULTIMODAL]["f5_saving_vs_method"] = {
        "vnd": Fraction(1),
        "pct": 1.0,
    }
    assert any("ALL_MULTIMODAL" in i for i in audit_record(inp2, rec2))
    # An unclassified baseline failure is an audit issue too.
    rec3 = run_instance(inp2)
    rec3["methods"][ALL_MULTIMODAL]["failure_class"] = None
    assert any("not classified" in i for i in audit_record(inp2, rec3))


def test_proven_infeasible_all_multimodal_has_an_independent_witness() -> None:
    inp = generate_instance(10, 20261117)
    row = run_instance(inp)["methods"][ALL_MULTIMODAL]
    assert row["failure_class"] == PROVEN_INFEASIBLE and row["witness_cost"] is None
    # Independent necessary condition: some lot has no eligible trip at all.
    trips = {j.id: j for j in inp.model.trips}
    shipments = {s.id: s for s in inp.model.shipments}
    served = {
        p.shipment
        for p in inp.model.pairs
        if eligible(inp, shipments[p.shipment], trips[p.trip], p)
    }
    assert served != set(shipments)
    # And the F5 solver proves the all-barge variant infeasible.
    assert solve_plan(forbid_road(inp))["solve_status"] == "INFEASIBLE"


def test_forbid_road_forces_all_barge_and_matches_heuristic_ceiling() -> None:
    inp = generate_instance(10, 20261119)
    heuristic = evaluate_baseline(inp, ALL_MULTIMODAL)
    assert heuristic["feasible"]
    forced = solve_plan(forbid_road(inp))
    assert forced["solve_status"] == "OPTIMAL"
    assert {a["option"] for a in forced["plan"]["assignments"]} == {"MULTIMODAL"}
    # The exact all-barge optimum can never exceed any heuristic all-barge plan.
    assert Fraction(forced["plan"]["expected_cost_vnd"]) <= heuristic["cost"]
    # Original coefficients are untouched.
    assert forbid_road(inp).model.pairs == inp.model.pairs


def test_heuristic_miss_is_not_reported_as_infeasible(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    inp = generate_instance(10, 20261119)
    real = evaluate_baseline(inp, ALL_MULTIMODAL)
    monkeypatch.setattr(
        baselines, "build_baseline", lambda *_: (None, "NO_FEASIBLE_OPTION:S000")
    )
    record = run_instance(inp)
    for name in (ALL_MULTIMODAL, GREEDY):
        row = record["methods"][name]
        assert not row["feasible"] and row["failure_class"] == HEURISTIC_FAILED
        assert row["f5_saving_vs_method"] is None  # never compared
    # Witness = exact all-barge optimum, at most what the real heuristic found.
    witness = record["methods"][ALL_MULTIMODAL]["witness_cost"]
    assert witness is not None and witness <= real["cost"]
    assert record["methods"][GREEDY]["witness_cost"] == record["methods"][F5]["cost"]


def test_all_road_and_scenario_failures_are_proven() -> None:
    mixed = run_instance(load("mixed"))["methods"][ALL_ROAD]
    assert mixed["failure_class"] == PROVEN_INFEASIBLE
    inf = run_instance(load("infeasible"))["methods"]
    assert inf[GREEDY]["failure_class"] == PROVEN_INFEASIBLE
    assert inf[ALL_MULTIMODAL]["failure_class"] == PROVEN_INFEASIBLE
    assert inf[F5]["failure_class"] is None  # F5 reports its own solver status


def test_timeout_is_unknown_not_proven(monkeypatch: pytest.MonkeyPatch) -> None:
    inp = generate_instance(10, 20261117)
    monkeypatch.setattr(
        bench,
        "solve_plan",
        lambda *a, **k: {"solve_status": "TIMEOUT", "plan": None},
    )
    got = classify_failure(
        inp, ALL_MULTIMODAL, {"status": "OPTIMAL", "feasible": True}, time_limit_ms=1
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
    # ALL_MULTIMODAL fails on most calibration seeds at 10 lots: the mean saving
    # versus ALL_ROAD must come from its own feasible instances only.
    mm = summary[ALL_MULTIMODAL]
    assert mm["paired_with_all_road"] == mm["feasible"]
    assert mm["feasible"] < mm["instances"]


# --- exports and provenance -------------------------------------------------


def registry_header(name: str) -> list[str]:
    path = SERVICE.parents[1] / "data" / name
    with path.open(encoding="utf-8-sig", newline="") as stream:
        return next(csv.reader(stream))


def test_export_charts_and_provenance_are_complete(tmp_path: Path) -> None:
    results = {
        "calibration": [
            run_audited(generate_instance(10, s)) for s in (20261117, 20261119)
        ]
        + [run_audited(generate_instance(30, 20261119))],
        "validation": [run_audited(generate_instance(10, 20270101))],
        "fixtures": run_fixtures(FIXTURES),
    }
    registry = SERVICE.parents[1] / "data" / "source_registry.csv"
    before = hashlib.sha256(registry.read_bytes()).hexdigest()
    paths = export(results, tmp_path, time_limit_ms=60000)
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


def test_provenance_matches_registry_shape_and_never_collides(tmp_path: Path) -> None:
    results = {"calibration": [run_audited(generate_instance(10, 20261119))]}
    paths = export(results, tmp_path, time_limit_ms=60000)
    with paths["provenance_csv"].open(encoding="utf-8", newline="") as stream:
        rows = list(csv.DictReader(stream))
    with paths["param_catalog_csv"].open(encoding="utf-8", newline="") as stream:
        catalog = list(csv.DictReader(stream))
    assert list(rows[0]) == registry_header("source_registry.csv")
    assert list(catalog[0]) == registry_header("param_catalog.csv")
    ids = [r["source_id"] for r in rows]
    assert len(ids) == len(set(ids)) and ids == [c["param_id"] for c in catalog]
    with (SERVICE.parents[1] / "data/source_registry.csv").open(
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
    # Every seed actually run is registered with its suite.
    assert {"seeds.calibration.0": "20261119"}.items() <= {
        (r["field"], r["value"]) for r in rows
    }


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
            "--skip-fixtures",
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
