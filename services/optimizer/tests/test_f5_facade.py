"""F5Input facade (TV2 pipeline compatibility) over the canonical F5 core.

Also covers the agreed canonical ICD rules. The facade defines no rules of its own.
"""

import ast
import json
from copy import deepcopy
from datetime import datetime
from pathlib import Path

import pytest

from bargelink_optimizer import f5_models
from bargelink_optimizer.f5_input import prepare_problem, validate_payload
from bargelink_optimizer.f5_models import F5Input
from bargelink_optimizer.research_base import load_base

ROOT = Path(__file__).resolve().parents[3]
FIXTURES = sorted((Path(__file__).parent / "fixtures" / "f5").glob("*.json"))
SRC = Path(f5_models.__file__).parent


def _payload(path):
    return json.loads(path.read_bytes())


def test_fixture_set_is_the_eight_synthetic_scenarios():
    assert len(FIXTURES) == 8
    assert all(_payload(p)["data_status"] == "synthetic" for p in FIXTURES)


@pytest.mark.parametrize("path", FIXTURES, ids=lambda p: p.stem)
def test_facade_accepts_what_canonical_accepts(path):
    payload = _payload(path)
    canonical = validate_payload(deepcopy(payload), allow_synthetic=True)
    view = F5Input.model_validate(payload)
    assert view.contract_version == canonical["contract_version"] == "f5-offline.1"
    assert [s.id for s in view.model.shipments] == [
        s["id"] for s in canonical["model"]["shipments"]
    ]


def test_facade_derived_fields_utc_and_read_only():
    view = F5Input.model_validate(_payload(FIXTURES[0]))
    s, t = view.model.shipments[0], view.model.trips[0]
    assert s.count == s.n20 + s.n40 and s.teu == s.n20 + 2 * s.n40
    assert (
        isinstance(s.ready_at, datetime) and s.ready_at.utcoffset().total_seconds() == 0
    )
    assert isinstance(t.arrival_at, datetime)
    assert view.locks == () and isinstance(view.model.shipments, tuple)
    with pytest.raises(AttributeError):
        view.scenario_id = "x"
    with pytest.raises(AttributeError):
        _ = view.no_such_field


def test_facade_does_not_mutate_input_and_json_entry_point():
    payload = _payload(FIXTURES[0])
    before = deepcopy(payload)
    F5Input.model_validate(payload)
    F5Input.model_validate_json(json.dumps(payload))
    assert payload == before
    assert F5Input.model_json_schema()["type"] == "object"


def test_facade_has_no_rules_of_its_own():
    tree = ast.parse((SRC / "f5_models.py").read_text(encoding="utf-8"))
    raised = {
        getattr(n.exc.func, "id", None) if isinstance(n.exc, ast.Call) else None
        for n in ast.walk(tree)
        if isinstance(n, ast.Raise)
    }
    assert raised == {"AttributeError"}  # only attribute access errors, no validation
    assert not [n for n in ast.walk(tree) if isinstance(n, ast.Assert)]
    imported = {
        (n.module or "") if isinstance(n, ast.ImportFrom) else a.name
        for n in ast.walk(tree)
        if isinstance(n, (ast.Import, ast.ImportFrom))
        for a in (n.names if isinstance(n, ast.Import) else [n])
    }
    assert not {
        m
        for m in imported
        if m.split(".")[0] in {"jsonschema", "pydantic", "ortools", "pulp"}
    }
    assert "bargelink_optimizer.f5_input" in imported


def test_no_dependency_on_cache_worktrees_or_pydantic_core():
    for path in SRC.glob("*.py"):
        text = path.read_text(encoding="utf-8")
        assert ".cache/worktrees" not in text and "toy_milp" not in text, path.name
    assert not (SRC / "toy_milp.py").exists()


def _mutations():
    def blank_model_icd(d):
        d["model"]["icd"] = "   "

    def empty_model_icd(d):
        d["model"]["icd"] = ""

    def trip_icd_mismatch(d):
        d["model"]["trips"][0]["icd"] = "OTHER-ICD"

    def trip_icd_blank(d):
        d["model"]["trips"][0]["icd"] = " "

    return [
        blank_model_icd,
        empty_model_icd,
        trip_icd_mismatch,
        trip_icd_blank,
    ]


@pytest.mark.parametrize("mutate", _mutations(), ids=lambda f: f.__name__)
def test_agreed_icd_rules_rejected_by_canonical_and_facade(mutate):
    payload = _payload(FIXTURES[0])
    mutate(payload)
    with pytest.raises(ValueError):
        validate_payload(deepcopy(payload), allow_synthetic=True)
    with pytest.raises(ValueError):
        F5Input.model_validate(payload)


@pytest.mark.parametrize("mutate", _mutations(), ids=lambda f: f.__name__)
def test_agreed_icd_rules_rejected_on_solver_path(mutate):
    payload, external, loading, _ = load_base(ROOT)
    mutate(payload)
    with pytest.raises(ValueError):
        prepare_problem(payload, external, loading, allow_synthetic=True)


def test_odd_capacity_is_not_forced_even_by_canonical():
    """D12 / F5_CORE_V1: Q is not forced even.

    The 40FT <= floor(Q/2) bound is enforced by the solver and validator
    (test_milp.py::test_fixed_cost_charter_and_odd_teu_capacity).
    """
    payload = _payload(FIXTURES[0])
    payload["model"]["trips"][0]["capacity_teu"] = 47
    assert validate_payload(deepcopy(payload), allow_synthetic=True)
    assert F5Input.model_validate(payload).model.trips[0].capacity_teu == 47


def test_validate_payload_is_the_first_half_of_prepare_problem():
    payload, external, loading, _ = load_base(ROOT)
    problem = prepare_problem(
        deepcopy(payload), external, loading, allow_synthetic=True
    )
    assert validate_payload(deepcopy(payload), allow_synthetic=True) == problem.payload


def test_synthetic_opt_in_required():
    with pytest.raises(ValueError):
        validate_payload(_payload(FIXTURES[0]), allow_synthetic=False)
