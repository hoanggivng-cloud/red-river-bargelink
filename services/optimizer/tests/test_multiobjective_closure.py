"""TV1-08G closure tests: portable evidence paths, provenance, optimality proof,
lexicographic invariants and primary-vs-tie-break objective metadata.

The solver is real wherever the claim is about the solver (a patched ``pywraplp``
changes only what the solver *reports*, to prove the checks refuse an unproven
OPTIMAL); the time budget is scripted with the shared fake clock.
"""

import hashlib
import json
import math
import subprocess
from fractions import Fraction
from pathlib import Path, PurePosixPath, PureWindowsPath

import pytest
from ortools.linear_solver import pywraplp
from test_multiobjective import base, kw, scripted

from bargelink_optimizer import evidence_provenance as prov
from bargelink_optimizer import multiobjective as mo
from bargelink_optimizer.base_regression import (
    EVIDENCE,
    EVIDENCE_SHA256,
    compare,
    repo_relative_posix,
)
from bargelink_optimizer.milp import (
    objective_tolerance,
    optimality_evidence,
    solve_epsilon,
    solve_plan,
)

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE_DIR = Path(__file__).resolve().parents[1] / "evidence"
SCRIPT = ROOT / "services/optimizer/scripts/run_multiobjective_synthetic.py"
LOCKED = "services/optimizer/evidence/base-control-milp-v1.json"


# ===================================================== FIX-01: portable paths
@pytest.mark.parametrize(
    ("path", "root"),
    [
        (
            PureWindowsPath(r"E:\DATTSM\services\optimizer\evidence\x.json"),
            PureWindowsPath(r"E:\DATTSM"),
        ),
        (
            PureWindowsPath("c:/work/repo/services/optimizer/evidence/x.json"),
            PureWindowsPath("C:/work/repo"),
        ),
        (
            PurePosixPath("/home/runner/work/repo/services/optimizer/evidence/x.json"),
            PurePosixPath("/home/runner/work/repo"),
        ),
    ],
)
def test_repo_relative_posix_is_identical_on_windows_and_linux(path, root):
    assert repo_relative_posix(path, root) == "services/optimizer/evidence/x.json"


@pytest.mark.parametrize(
    ("path", "root"),
    [
        (PureWindowsPath(r"D:\other\x.json"), PureWindowsPath(r"E:\DATTSM")),
        (PurePosixPath("/etc/passwd"), PurePosixPath("/home/runner/repo")),
        (PurePosixPath("/repo/a/../../x"), PurePosixPath("/repo")),
        (PurePosixPath("/repo/dir:name/x"), PurePosixPath("/repo")),
    ],
)
def test_repo_relative_posix_refuses_paths_that_are_not_portable(path, root):
    with pytest.raises(ValueError):
        repo_relative_posix(path, root)


def test_a_backslash_in_a_posix_name_is_not_smuggled_into_evidence():
    with pytest.raises(ValueError, match="not a portable"):
        repo_relative_posix(PurePosixPath("/repo/a\\b/x"), PurePosixPath("/repo"))


def test_compare_reports_the_locked_evidence_path_with_forward_slashes():
    path = compare(ROOT)["base_evidence"]["path"]
    assert path == LOCKED == EVIDENCE.as_posix()
    assert "\\" not in path and prov.is_portable_path(path)


def strings(value):
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for k, v in value.items():
            yield from strings(k)
            yield from strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from strings(v)


@pytest.mark.parametrize(
    "name", ["base-control-regression-tv1-08.json", "multiobjective-synthetic-v1.json"]
)
def test_committed_evidence_has_no_machine_paths(name):
    import re

    data = json.loads((EVIDENCE_DIR / name).read_text("utf-8"))
    drive = re.compile(r"(^|[^A-Za-z0-9])[A-Za-z]:[\\/]")
    for text in strings(data):
        assert "\\" not in text, text
        assert not drive.search(text), text
        assert not text.startswith(("/home/", "/Users/", "/mnt/", "/tmp/")), text


# ===================================================== FIX-02: provenance
HEAD, TREE = "a" * 40, "b" * 40
MILP = "services/optimizer/src/bargelink_optimizer/milp.py"


def fake_git(entries, *, fail=False):
    def run(command, **_):
        if fail:
            raise FileNotFoundError("git")
        args = tuple(command[3:])
        out = {
            ("rev-parse", "HEAD"): HEAD + "\n",
            ("rev-parse", "HEAD^{tree}"): TREE + "\n",
            ("rev-parse", "--abbrev-ref", "HEAD"): "feature/x\n",
        }.get(args)
        if args[0] == "status":
            out = "".join(entry + "\0" for entry in entries)
        return subprocess.CompletedProcess(command, 0, stdout=out, stderr="")

    return run


def block(entries, **kwargs):
    return prov.provenance(
        ROOT,
        script=SCRIPT,
        solver_version="ortools 0; SCIP 0",
        base_input_sha256={"manifest.json": "0" * 64},
        run=fake_git(entries, **kwargs),
    )


def test_uncommitted_code_is_not_attributed_to_head():
    git = block([f" M {MILP}", "?? services/optimizer/tests/new.py"])["git"]
    assert git["head_commit"] == HEAD and git["head_tree"] == TREE
    assert git["working_tree_dirty"] is True and git["source_dirty"] is True
    assert git["dirty_sources"] == [MILP]
    assert git["code_commit"] is None  # HEAD does not contain this code


def test_untracked_new_source_counts_as_dirty():
    new = "services/optimizer/src/bargelink_optimizer/multiobjective.py"
    git = block([f"?? {new}"])["git"]
    assert git["source_dirty"] is True and git["code_commit"] is None


def test_clean_tree_names_head_as_the_code_commit():
    git = block([])["git"]
    assert git["working_tree_dirty"] is False and git["source_dirty"] is False
    assert git["code_commit"] == HEAD


def test_unrelated_changes_do_not_hide_a_clean_source():
    git = block([" M docs/model/milp-spec.md"])["git"]
    assert git["working_tree_dirty"] is True and git["source_dirty"] is False
    assert git["code_commit"] == HEAD
    assert git["changed_paths_outside_scope"] == 1


def test_missing_git_is_recorded_not_guessed():
    git = block([], fail=True)["git"]
    assert git["available"] is False
    assert git["head_commit"] is None and git["code_commit"] is None
    assert git["working_tree_dirty"] is None and git["source_dirty"] is None


def test_porcelain_parsing_handles_renames_and_backslashes():
    raw = " M a/b.py\0R  new/name.py\0old/name.py\0?? c\\d.py\0"
    assert prov.changed_paths(raw) == ["a/b.py", "c/d.py", "new/name.py"]


def test_provenance_binds_the_code_the_inputs_and_the_solver():
    out = block([])
    assert out["dataset_status"] == "SYNTHETIC"
    files = out["source_files_sha256"]
    assert (
        MILP in files
        and "services/optimizer/scripts/run_multiobjective_synthetic.py" in files
    )
    assert out["source_snapshot_sha256"] == prov.snapshot_sha256(files)
    assert all(prov.is_portable_path(p) for p in files)
    assert out["base_input_sha256"] == {"manifest.json": "0" * 64}
    locked = out["locked_base_evidence"]
    assert locked["path"] == LOCKED
    assert locked["sha256"] == locked["expected_sha256"] == EVIDENCE_SHA256
    assert out["solver"]["solver_version"] == "ortools 0; SCIP 0"
    assert out["solver"]["python"]


def test_snapshot_hash_is_order_independent_and_sensitive():
    one = {"a": "1" * 64, "b": "2" * 64}
    assert prov.snapshot_sha256(one) == prov.snapshot_sha256(
        dict(reversed(one.items()))
    )
    assert prov.snapshot_sha256(one) != prov.snapshot_sha256({**one, "b": "3" * 64})
    assert prov.snapshot_sha256(one) != prov.snapshot_sha256({"a": "1" * 64})


def test_source_hash_ignores_the_line_ending(tmp_path):
    lf, crlf = tmp_path / "lf.py", tmp_path / "crlf.py"
    lf.write_bytes(b"x = 1\ny = 2\n")
    crlf.write_bytes(b"x = 1\r\ny = 2\r\n")
    assert prov.sha256_lf(lf) == prov.sha256_lf(crlf)
    assert prov.sha256_lf(lf) == hashlib.sha256(b"x = 1\ny = 2\n").hexdigest()


@pytest.mark.parametrize(
    "name", ["multiobjective-synthetic-v1.json", "base-control-regression-tv1-08.json"]
)
def test_committed_evidence_carries_consistent_provenance(name):
    data = json.loads((EVIDENCE_DIR / name).read_text("utf-8"))
    p = data["provenance"]
    assert p["dataset_status"] == "SYNTHETIC"
    assert p["source_snapshot_sha256"] == prov.snapshot_sha256(p["source_files_sha256"])
    assert p["base_input_sha256"] == compare(ROOT)["input"]["artifact_sha256"]
    assert p["locked_base_evidence"]["sha256"] == EVIDENCE_SHA256
    git = p["git"]
    if git["source_dirty"]:
        assert git["code_commit"] is None  # never HEAD for uncommitted code
    elif git["available"]:
        assert git["code_commit"] == git["head_commit"]
    assert all(prov.is_portable_path(path) for path in p["source_files_sha256"])


@pytest.mark.parametrize(
    "name", ["multiobjective-synthetic-v1.json", "base-control-regression-tv1-08.json"]
)
def test_committed_evidence_is_not_stale(name):
    """Regenerate with scripts/run_multiobjective_synthetic.py or
    check_base_regression.py when this fails: the recorded source hashes must be those
    of the current code."""
    recorded = json.loads((EVIDENCE_DIR / name).read_text("utf-8"))["provenance"]
    stale = [
        path
        for path, digest in recorded["source_files_sha256"].items()
        if prov.sha256_lf(ROOT / path) != digest
    ]
    assert stale == []


# ===================================================== FIX-03: optimality proof
def evidence(claimed="OPTIMAL", objective=1000, solver=1000.0, bound=1000.0, unit=1):
    return optimality_evidence(
        claimed=claimed,
        objective=objective,
        solver_objective=solver,
        best_bound=bound,
        unit=Fraction(unit),
    )


def test_closed_bound_proves_optimality():
    out = evidence()
    assert out["proven_optimal"] is True and out["bound_closes_gap"] is True
    assert out["absolute_gap_scaled"] == 0 and out["objective"] == "1000"


def test_an_integer_objective_is_proven_with_a_gap_below_one():
    out = evidence(bound=999.5)  # no integer lies in [999.5, 1000)
    assert out["proven_optimal"] is True and out["absolute_gap_scaled"] == 0.5


def test_a_gap_of_one_or_more_leaves_room_for_a_better_integer():
    for bound in (999.0, 998.5, 0.0, -math.inf):
        out = evidence(bound=bound)
        assert out["proven_optimal"] is False, bound
        assert out["bound_closes_gap"] is False, bound


def test_a_bound_above_the_incumbent_is_inconsistent_not_proof():
    out = evidence(bound=1000.5)
    assert out["bound_consistent"] is False and out["proven_optimal"] is False
    assert evidence(bound=math.inf)["proven_optimal"] is False
    assert evidence(bound=math.nan)["proven_optimal"] is False


def test_float_noise_within_the_tolerance_is_accepted():
    tol = objective_tolerance(1000.0)
    assert evidence(bound=1000.0 + tol / 2)["proven_optimal"] is True
    assert evidence(bound=1000.0 + 10 * tol)["proven_optimal"] is False


def test_tolerance_grows_with_the_magnitude_of_a_large_objective():
    big = 2**40
    assert objective_tolerance(0.0) == 1e-5
    assert objective_tolerance(float(big)) > 1e-5
    out = evidence(objective=big, solver=float(big), bound=float(big))
    assert out["proven_optimal"] is True


def test_a_feasible_claim_is_never_upgraded_even_with_a_closed_bound():
    out = evidence(claimed="FEASIBLE")
    assert out["bound_closes_gap"] is True and out["proven_optimal"] is False


def test_evidence_converts_scaled_units_to_the_natural_unit():
    out = evidence(objective=381392, solver=381392.0, bound=381391.5, unit=400)
    assert out["objective"] == "152556800" and out["objective_scaled"] == "381392"
    assert out["best_bound"] == 381391.5 * 400 and out["absolute_gap"] == 0.5 * 400


def test_every_real_solve_carries_checked_evidence():
    p, e, loading = base()
    plan = solve_plan(p, **kw(e, loading))
    cost = solve_epsilon(
        p,
        **kw(e, loading),
        minimize="cost",
        emission_cap_kgco2e=None,
        cost_cap_vnd=None,
    )
    co2 = solve_epsilon(
        p,
        **kw(e, loading),
        minimize="emissions",
        emission_cap_kgco2e=None,
        cost_cap_vnd=None,
    )
    for result, key in [
        (plan, "total_cost_vnd"),
        (cost, "total_cost_vnd"),
        (co2, "total_co2e_kg"),
    ]:
        ev = result["execution"]["optimality"]
        assert result["solve_status"] == "OPTIMAL"
        assert ev["proven_optimal"] is True and ev["claimed_by_solver"] == "OPTIMAL"
        assert Fraction(ev["objective"]) == Fraction(result["metrics"][key])
        assert ev["bound_consistent"] is True and ev["bound_closes_gap"] is True
        assert -ev["tolerance_scaled"] <= ev["absolute_gap_scaled"] < 1  # integer
        assert ev["solver_parameters"]["limits/gap"] == "0"
    # the exact objective is also the locked BASE one
    assert plan["execution"]["objective_scaled"] == "381392"
    assert plan["execution"]["optimality"]["objective_scaled"] == "381392"


def test_phase_times_are_recorded_for_epsilon_solves_only():
    p, e, loading = base()
    assert "phase_s" not in solve_plan(p, **kw(e, loading))["execution"]
    result = solve_epsilon(
        p,
        **kw(e, loading),
        minimize="cost",
        emission_cap_kgco2e=None,
        cost_cap_vnd=None,
    )
    phases = result["execution"]["phase_s"]
    assert set(phases) == {"prepare", "model", "solve", "post_checks"}
    assert all(v >= 0 for v in phases.values())
    assert sum(phases.values()) <= result["execution"]["elapsed_s"] + 1e-6


def test_solve_plan_keeps_its_result_shape_apart_from_the_evidence():
    p, e, loading = base()
    result = solve_plan(p, **kw(e, loading))
    assert "objective" not in result and "phase_s" not in result["execution"]
    assert set(result["execution"]) == {
        "elapsed_s",
        "seed",
        "time_budget_s",
        "objective_scale",
        "solver_status_code",
        "solver_invoked",
        "objective_scaled",
        "solver_best_bound_scaled",
        "branch_and_bound_nodes",
        "optimality",
    }


def test_infeasible_has_no_proof_of_optimality():
    p, e, loading = base()
    result = solve_epsilon(
        p, **kw(e, loading), minimize="cost", emission_cap_kgco2e=0, cost_cap_vnd=None
    )
    assert result["solve_status"] == "INFEASIBLE"
    assert result["execution"]["optimality"]["proven_optimal"] is False


def patch_solver(monkeypatch, *, status=None, bound=None):
    """Change only what the solver *reports*: its status and/or its best bound."""
    if status is not None:
        real = pywraplp.Solver.Solve
        monkeypatch.setattr(
            pywraplp.Solver, "Solve", lambda self, *a: (real(self, *a), status)[1]
        )
    if bound is not None:
        monkeypatch.setattr(pywraplp.Objective, "BestBound", bound)


@pytest.mark.parametrize(
    "bound",
    [
        lambda self: -1.0,
        lambda self: self.Value() - 1.0,
        lambda self: self.Value() + 0.5,
        lambda self: -math.inf,
    ],
    ids=["far-below", "gap-of-one", "above-incumbent", "minus-inf"],
)
def test_optimal_without_a_closed_bound_raises_instead_of_returning_optimal(
    monkeypatch, bound
):
    p, e, loading = base()
    patch_solver(monkeypatch, bound=bound)
    for call in (
        lambda: solve_plan(p, **kw(e, loading)),
        lambda: solve_epsilon(
            p,
            **kw(e, loading),
            minimize="emissions",
            emission_cap_kgco2e=None,
            cost_cap_vnd=None,
        ),
    ):
        with pytest.raises(RuntimeError, match="does not prove"):
            call()


def test_a_bound_inside_the_integer_gap_is_still_a_proof(monkeypatch):
    p, e, loading = base()
    patch_solver(monkeypatch, bound=lambda self: self.Value() - 0.5)
    result = solve_plan(p, **kw(e, loading))
    assert result["solve_status"] == "OPTIMAL"
    assert result["execution"]["optimality"]["proven_optimal"] is True


def test_a_solver_feasible_status_stays_feasible(monkeypatch):
    p, e, loading = base()
    patch_solver(monkeypatch, status=pywraplp.Solver.FEASIBLE)
    result = solve_plan(p, **kw(e, loading))
    ev = result["execution"]["optimality"]
    assert result["solve_status"] == "FEASIBLE"
    assert ev["bound_closes_gap"] is True  # the bound is tight, still not upgraded
    assert ev["proven_optimal"] is False and ev["claimed_by_solver"] == "FEASIBLE"


@pytest.mark.parametrize(
    ("mode", "extra"),
    [
        ("cheapest", {}),
        ("green", {"delta_vnd": 10**9}),
        ("balanced", {"epsilon_kgco2e": 10**6}),
    ],
)
def test_a_feasible_stage_never_becomes_a_plan_in_any_mode(monkeypatch, mode, extra):
    p, e, loading = base()
    patch_solver(monkeypatch, status=pywraplp.Solver.FEASIBLE)
    result = mo.solve_mode(p, mode=mode, **extra, **kw(e, loading))
    assert result["status"] == "TIMEOUT"
    assert result["plan"] is None and result["summary"] is None
    first = result["stages"][0]
    assert first["solve_status"] == "FEASIBLE"
    assert first["optimality"]["proven_optimal"] is False
    assert len(result["stages"]) == 1  # nothing was built on an unproven stage


def test_an_unproven_optimal_stage_is_a_solver_error_not_a_plan(monkeypatch):
    p, e, loading = base()
    patch_solver(monkeypatch, bound=lambda self: -1.0)
    result = mo.solve_mode(p, mode="cheapest", **kw(e, loading))
    assert result["status"] == "SOLVER_ERROR" and result["failed_stage"] == "min_cost"
    assert "does not prove" in result["stages"][0]["error"]
    assert result["plan"] is None and result["summary"] is None


def test_an_optimal_result_without_evidence_is_refused_by_the_orchestrator(monkeypatch):
    p, e, loading = base()
    scripted(monkeypatch, [("OPTIMAL", 1)], evidence=False)
    result = mo.solve_mode(p, mode="cheapest", **kw(e, loading))
    assert result["status"] == "SOLVER_ERROR" and result["failed_stage"] == "min_cost"
    first = result["stages"][0]
    assert first["solve_status"] == "SOLVER_ERROR"
    assert "without optimality evidence" in first["error"]
    assert result["plan"] is None and len(result["stages"]) == 1


# ===================================================== FIX-03: lexicographic checks
LEX = [
    # mode, extra, per-stage (cost, co2e), the check that must fail
    ("cheapest", {}, [("100", "10"), ("101", "9")], "tie_break_keeps_primary_cost"),
    (
        "cheapest",
        {},
        [("100", "10"), ("100", "11")],
        "tie_break_co2e_not_above_primary",
    ),
    (
        "balanced",
        {"epsilon_kgco2e": 10},
        [("100", "10"), ("100", "11")],
        "epsilon_holds_in_both_stages",
    ),
    (
        "green",
        {"delta_vnd": 20},
        [("100", "10"), ("120", "8"), ("110", "7")],
        "tie_break_keeps_primary_co2e",
    ),
    (
        "green",
        {"delta_vnd": 20},
        [("100", "10"), ("130", "8"), ("110", "8")],
        "primary_cost_between_c_min_and_cap",
    ),
    (
        "green",
        {"delta_vnd": 20},
        [("100", "10"), ("120", "11"), ("110", "11")],
        "primary_co2e_not_above_c_min_plan",
    ),
    (
        "green",
        {"delta_vnd": 20},
        [("100", "10"), ("120", "8"), ("125", "8")],
        "tie_break_cost_between_c_min_and_primary",
    ),
]


@pytest.mark.parametrize(("mode", "extra", "values", "broken"), LEX)
def test_a_broken_lexicographic_invariant_fails_closed(
    monkeypatch, mode, extra, values, broken
):
    p, e, loading = base()
    scripted(monkeypatch, [("OPTIMAL", 1)] * len(values), values=values)
    result = mo.solve_mode(p, mode=mode, **extra, **kw(e, loading))
    assert result["status"] == "SOLVER_ERROR"
    assert result["failed_stage"] == "lexicographic_check"
    assert result["plan"] is None and result["summary"] is None
    failed = [c["check"] for c in result["lexicographic_checks"] if not c["holds"]]
    assert broken in failed


@pytest.mark.parametrize(
    ("mode", "extra", "checks"),
    [
        ("cheapest", {}, 2),
        ("balanced", {"epsilon_kgco2e": 10**6}, 3),
        ("green", {"delta_vnd": 10**9}, 4),
    ],
)
def test_real_solves_satisfy_every_lexicographic_invariant(mode, extra, checks):
    p, e, loading = base()
    result = mo.solve_mode(p, mode=mode, **extra, **kw(e, loading))
    assert result["status"] == "OPTIMAL"
    assert len(result["lexicographic_checks"]) == checks
    assert all(c["holds"] for c in result["lexicographic_checks"])
    for stage in result["stages"]:
        assert stage["optimality"]["proven_optimal"] is True


# ===================================================== FIX-05: objective metadata
ROLES = {
    "cheapest": {"min_cost": "primary", "tie_break_min_co2e": "tie_break"},
    "balanced": {"min_cost": "primary", "tie_break_min_co2e": "tie_break"},
    "green": {
        "c_min": "reference",
        "min_co2e": "primary",
        "tie_break_min_cost": "tie_break",
    },
}


@pytest.mark.parametrize(
    ("mode", "extra"),
    [
        ("cheapest", {}),
        ("balanced", {"epsilon_kgco2e": 3000}),
        ("green", {"delta_vnd": 500_000}),
    ],
)
def test_stage_roles_and_the_mode_objective_are_explicit(mode, extra):
    p, e, loading = base()
    result = mo.solve_mode(p, mode=mode, **extra, **kw(e, loading))
    assert result["status"] == "OPTIMAL"
    assert {s["stage"]: s["role"] for s in result["stages"]} == ROLES[mode]
    obj = result["objective"]
    assert obj["mode"] == mode and obj["definition"] == mo.DEFINITIONS[mode]
    assert obj["tie_break_changes_primary"] is False
    assert obj["payload_emission_cap_applied"] is False
    assert result["plan"]["objective"] == obj  # the plan states the mode's objective
    tie = obj["tie_break"]
    assert tie["stage"] == "tie_break_min_co2e" or tie["stage"] == "tie_break_min_cost"
    assert result["plan"]["final_stage"]["minimize"] == tie["minimize"]


def test_cheapest_minimises_cost_and_only_breaks_ties_on_emissions():
    p, e, loading = base()
    result = mo.solve_mode(p, mode="cheapest", **kw(e, loading))
    obj = result["objective"]
    assert (obj["primary"]["minimize"], obj["primary"]["unit"]) == ("cost", "VND")
    assert obj["primary"]["emission_cap_kgco2e"] is None  # cheapest has no R7
    assert obj["primary"]["cost_cap_vnd"] is None and obj["reference"] is None
    assert (obj["tie_break"]["minimize"], obj["tie_break"]["unit"]) == (
        "emissions",
        "kgCO2e",
    )
    # the plan's last solve is the tie-break, which is what the old field showed
    assert result["plan"]["final_stage"]["minimize"] == "emissions"
    assert obj["primary"]["value"] == result["summary"]["total_cost_vnd"]
    assert obj["tie_break"]["cost_cap_vnd"] == obj["primary"]["value"]


def test_balanced_minimises_cost_under_the_emission_cap():
    p, e, loading = base()
    result = mo.solve_mode(p, mode="balanced", epsilon_kgco2e=3000, **kw(e, loading))
    obj = result["objective"]
    assert obj["primary"]["minimize"] == "cost"
    assert obj["primary"]["emission_cap_kgco2e"] == 3000
    assert obj["tie_break"]["minimize"] == "emissions"
    assert obj["tie_break"]["emission_cap_kgco2e"] == 3000
    assert obj["primary"]["value"] == result["summary"]["total_cost_vnd"]


def test_green_minimises_emissions_under_the_cost_limit():
    p, e, loading = base()
    result = mo.solve_mode(p, mode="green", delta_vnd=500_000, **kw(e, loading))
    obj = result["objective"]
    c_min = Fraction(result["reference"]["c_min_vnd"])
    assert obj["reference"]["minimize"] == "cost"
    assert obj["reference"]["value"] == str(c_min)
    assert obj["primary"]["minimize"] == "emissions"
    assert obj["primary"]["cost_cap_vnd"] == str(c_min + 500_000)
    assert obj["primary"]["value"] == result["summary"]["total_co2e_kg"]
    assert obj["tie_break"]["minimize"] == "cost"
    assert obj["tie_break"]["emission_cap_kgco2e"] == int(obj["primary"]["value"])
    assert result["plan"]["final_stage"]["minimize"] == "cost"


def test_objective_block_of_a_failed_mode_does_not_invent_values():
    p, e, loading = base()
    result = mo.solve_mode(p, mode="balanced", epsilon_kgco2e=0, **kw(e, loading))
    assert result["status"] == "INFEASIBLE" and result["plan"] is None
    primary = result["objective"]["primary"]
    assert primary["solve_status"] == "INFEASIBLE" and primary["value"] is None
    assert result["objective"]["tie_break"] is None  # never reached


# ===================================================== time budget breakdown
def test_budget_splits_validation_solver_and_tie_break_time(monkeypatch):
    p, e, loading = base()
    scripted(monkeypatch, [("OPTIMAL", 2.0), ("FEASIBLE", 3.5)])
    result = mo.solve_mode(p, mode="cheapest", time_budget_s=45, **kw(e, loading))
    assert result["status"] == "TIMEOUT"
    budget = result["budget"]
    assert budget["validation_s"] == 0.0  # the fake clock only moves inside a stage
    assert budget["solver_stages_s"] == 5.5
    assert budget["tie_break_s"] == 3.5
    assert budget["status"] == "WITHIN_BUDGET"
    assert result["stages"][1]["solve_status"] == "FEASIBLE"


def test_real_solves_report_a_consistent_time_breakdown():
    p, e, loading = base()
    result = mo.solve_mode(p, mode="cheapest", **kw(e, loading))
    budget = result["budget"]
    assert budget["validation_s"] > 0
    assert budget["tie_break_s"] <= budget["solver_stages_s"] <= budget["elapsed_s"]
    for stage in result["stages"]:
        assert sum(stage["phase_s"].values()) == pytest.approx(stage["elapsed_s"])
