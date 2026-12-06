"""F5 HTTP adapter (planning-optimizer-http.v1): real SCIP, no HTTP route.

Synthetic data only. Solver is injected only to force failure/timeout/feasible
paths that a wall-clock race cannot reproduce reliably.
"""

import copy
import json
import re
from collections.abc import Callable
from fractions import Fraction
from functools import cache
from pathlib import Path
from typing import Any

import pytest

from bargelink_optimizer import f5_http_adapter as adapter
from bargelink_optimizer.f5_http_adapter import (
    HTTP_CONTRACT,
    RESPONSE_KEYS,
    AdapterError,
    AdapterLimits,
    AdapterPolicy,
    handle_solve,
    jcs_sha256,
    parse_json_body,
    probability_string,
    vnd_string,
)
from bargelink_optimizer.f5_models import F5Input
from bargelink_optimizer.milp import solve_plan

SERVICE = Path(__file__).resolve().parents[1]
ROOT = SERVICE.parents[1]
FIXTURES = SERVICE / "tests/fixtures/f5"
BASE_PATH = (
    ROOT / "data/research/research-dataset-v1-2026-11-24/runs/"
    "base-control-approved-v1-2026-11-24/f5_input.json"
)
CONTRACT_DOC = ROOT / "docs/api/f5-http-integration-contract-v1.md"
ALLOW = AdapterPolicy(allow_synthetic=True)
Solver = Callable[..., dict[str, Any]]


def load_json(path: Path) -> dict[str, Any]:
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return data


def envelope(f5_input: dict[str, Any], **override: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "contract_version": HTTP_CONTRACT,
        "input_schema_version": "f5-offline.1",
        "request_id": "11111111-1111-4111-8111-111111111111",
        "plan_id": "22222222-2222-4222-8222-222222222222",
        "idempotency_key": "plan-22222222-attempt-1",
        "input_sha256": jcs_sha256(f5_input),
        "objective_mode": "cheapest",
        "time_budget_s": 45,
        "provenance": {
            "data_status": "synthetic",
            "approval_status": "APPROVED_RESEARCH_ONLY",
            "scenario_id": f5_input["scenario_id"],
            "decision_id": "TEST_DECISION",
            "input_snapshot_sha256": "a" * 64,
            "source_lock_sha256": "b" * 64,
            "precheck_evidence_sha256": "c" * 64,
        },
        "f5_input": f5_input,
    }
    body.update(override)
    return body


def base_envelope() -> dict[str, Any]:
    return envelope(load_json(BASE_PATH))


def error_of(response: adapter.AdapterResponse) -> dict[str, Any]:
    error: dict[str, Any] = response.body["error"]
    return error


@cache
def base_ok() -> adapter.AdapterResponse:
    return handle_solve(base_envelope(), policy=ALLOW)


def run(body: dict[str, Any], **kwargs: Any) -> adapter.AdapterResponse:
    return handle_solve(body, policy=kwargs.pop("policy", ALLOW), **kwargs)


# ------------------------------------------------------------ valid request


def test_base_returns_contract_response_with_exactly_13_keys() -> None:
    response = base_ok()
    assert response.status_code == 200
    body = response.body
    assert tuple(body) == RESPONSE_KEYS and len(body) == 13
    env = base_envelope()
    for key in ("request_id", "plan_id", "idempotency_key", "input_sha256"):
        assert body[key] == env[key]
    assert body["contract_version"] == HTTP_CONTRACT
    assert body["input_schema_version"] == "f5-offline.1"
    assert body["solve_status"] == "OPTIMAL"
    assert body["termination_reason"] == "OPTIMALITY_PROVEN"
    assert body["solver_version"].startswith("OR-Tools/SCIP 10")
    assert body["diagnostics"] == []


def test_base_numbers_match_approved_run() -> None:
    body = base_ok().body
    assert body["metrics"] == {"total_cost_vnd": "152556800", "total_co2e_kg": "3000"}
    assert len(body["assignments"]) == 16
    assert [o["trip_id"] for o in body["opened_trip_costs"]] == ["SYN_J1", "SYN_J2"]
    assert all(o["cost_vnd"] == "0" for o in body["opened_trip_costs"])
    inp = F5Input.model_validate(load_json(BASE_PATH))
    teu = {s.id: s.teu for s in inp.model.shipments}
    barge = sum(teu[a["shipment_id"]] for a in body["assignments"] if a["trip_id"])
    assert (barge, sum(teu.values()) - barge) == (15, 23)


def test_response_equals_direct_solver_cost_and_assignments() -> None:
    inp = F5Input.model_validate(load_json(BASE_PATH))
    direct = solve_plan(inp)
    got = [
        (a["shipment_id"], a["option"], a["trip_id"])
        for a in base_ok().body["assignments"]
    ]
    want = [
        (a["shipment_id"], a["option"], a["trip_id"])
        for a in direct["plan"]["assignments"]
    ]
    assert got == want
    assert (
        base_ok().body["metrics"]["total_cost_vnd"]
        == direct["plan"]["expected_cost_vnd"]
    )


def test_response_round_trips_json_without_floats() -> None:
    def no_float(value: str) -> float:
        raise AssertionError(f"float in response: {value}")

    text = json.dumps(base_ok().body)
    assert json.loads(text, parse_float=no_float) == base_ok().body


def test_time_budget_is_converted_to_solver_milliseconds() -> None:
    seen: list[int] = []

    def spy(inp: F5Input, *, time_limit_ms: int) -> dict[str, Any]:
        seen.append(time_limit_ms)
        return solve_plan(inp, time_limit_ms=time_limit_ms)

    env = base_envelope()
    env["time_budget_s"] = 7
    assert run(env, solver=spy).status_code == 200
    assert seen == [7000]


# ----------------------------------------------------------------- envelope


def test_parse_json_body_rejects_duplicate_keys_and_nan() -> None:
    for raw in (b'{"a":1,"a":2}', b'{"a":NaN}', b"\xff", b"[1"):
        with pytest.raises(AdapterError) as exc:
            parse_json_body(raw)
        assert exc.value.status == 400 and exc.value.code == "INVALID_ENVELOPE"


@pytest.mark.parametrize(
    "key",
    [
        "contract_version",
        "input_schema_version",
        "request_id",
        "plan_id",
        "idempotency_key",
        "input_sha256",
        "objective_mode",
        "time_budget_s",
        "provenance",
        "f5_input",
    ],
)
def test_missing_envelope_field(key: str) -> None:
    env = base_envelope()
    del env[key]
    response = run(env)
    assert response.status_code == 400
    assert error_of(response)["code"] == "INVALID_ENVELOPE"
    assert error_of(response)["retryable"] is False
    assert error_of(response)["details"][0]["path"] == key


def test_unknown_envelope_field_is_rejected() -> None:
    response = run({**base_envelope(), "extra": 1})
    assert response.status_code == 400
    assert error_of(response)["code"] == "INVALID_ENVELOPE"


@pytest.mark.parametrize(
    ("key", "value"),
    [
        ("request_id", "not-a-uuid"),
        ("plan_id", 7),
        ("idempotency_key", "   "),
        ("input_sha256", "A" * 64),
        ("input_sha256", "ab"),
        ("time_budget_s", 0),
        ("time_budget_s", 61),
        ("time_budget_s", True),
        ("time_budget_s", 45.0),
        ("time_budget_s", "45"),
        ("objective_mode", 1),
        ("provenance", []),
        ("f5_input", []),
    ],
)
def test_wrong_envelope_types_and_ranges(key: str, value: Any) -> None:
    response = run({**base_envelope(), key: value})
    assert response.status_code == 400
    assert error_of(response)["code"] == "INVALID_ENVELOPE"


@pytest.mark.parametrize(
    "mutate",
    [
        lambda p: p.pop("decision_id"),
        lambda p: p.update(extra="x"),
        lambda p: p.update(source_lock_sha256="zz"),
        lambda p: p.update(decision_id=""),
        lambda p: p.update(approval_status=5),
    ],
)
def test_malformed_provenance_is_a_400(mutate: Callable[[dict[str, Any]], Any]) -> None:
    env = base_envelope()
    mutate(env["provenance"])
    response = run(env)
    assert response.status_code == 400
    assert error_of(response)["code"] == "INVALID_ENVELOPE"


@pytest.mark.parametrize("key", ["contract_version", "input_schema_version"])
@pytest.mark.parametrize("value", ["planning-optimizer-http.v2", "f5-offline.2", "x"])
def test_unsupported_versions(key: str, value: str) -> None:
    response = run({**base_envelope(), key: value})
    assert response.status_code == 400
    assert error_of(response)["code"] == "UNSUPPORTED_SCHEMA_VERSION"


def test_unsupported_inner_f5_contract_version() -> None:
    raw = load_json(BASE_PATH)
    raw["contract_version"] = "f5-offline.2"
    response = run(envelope(raw))
    assert response.status_code == 400
    assert error_of(response)["code"] == "UNSUPPORTED_SCHEMA_VERSION"


def test_error_envelope_has_backend_keys_and_echoes_correlation() -> None:
    env = base_envelope()
    env["objective_mode"] = "green"
    body = run(env).body
    assert set(body) == {
        "contract_version",
        "request_id",
        "plan_id",
        "idempotency_key",
        "input_schema_version",
        "input_sha256",
        "error",
    }
    assert set(body["error"]) == {"code", "message", "retryable", "details"}
    for key in ("request_id", "plan_id", "idempotency_key", "input_sha256"):
        assert body[key] == env[key]


# --------------------------------------------------------------- JCS digest


def test_hash_mismatch_is_rejected() -> None:
    response = run({**base_envelope(), "input_sha256": "0" * 64})
    assert response.status_code == 400
    assert error_of(response)["code"] == "INVALID_ENVELOPE"
    assert error_of(response)["details"][0]["path"] == "input_sha256"


def test_modified_input_with_old_hash_is_rejected() -> None:
    env = base_envelope()
    env["f5_input"]["seed"] = 5
    assert error_of(run(env))["code"] == "INVALID_ENVELOPE"


def test_base_jcs_vector_and_key_order_independence() -> None:
    raw = load_json(BASE_PATH)
    expected = "090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036"
    assert jcs_sha256(raw) == expected
    reordered = {k: raw[k] for k in reversed(list(raw))}
    assert jcs_sha256(reordered) == expected
    env = envelope(reordered)
    assert env["input_sha256"] == expected
    assert run(env).status_code == 200


def test_contract_example_hash_matches_rfc8785() -> None:
    text = CONTRACT_DOC.read_text(encoding="utf-8")
    block = re.search(r"```json\n(\{\n  \"contract_version\".*?)\n```", text, re.S)
    assert block
    example = json.loads(block.group(1))
    assert jcs_sha256(example["f5_input"]) == example["input_sha256"]


def test_non_canonicalizable_input_is_a_400() -> None:
    env = base_envelope()
    env["f5_input"]["seed"] = 2**60  # outside RFC 8785 safe integers
    response = run({**env, "input_sha256": "0" * 64})
    assert response.status_code == 400
    assert error_of(response)["code"] == "INVALID_F5_INPUT"


# ----------------------------------------------------------- synthetic guard


def test_synthetic_blocked_without_server_switch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv(adapter.ENV_ALLOW_SYNTHETIC, raising=False)
    response = handle_solve(base_envelope())
    assert response.status_code == 422
    assert error_of(response)["code"] == "PROVENANCE_NOT_ALLOWED"
    assert response.body["error"]["retryable"] is False


@pytest.mark.parametrize(
    ("value", "status"), [("true", 200), ("TRUE", 422), ("1", 422)]
)
def test_server_switch_is_exactly_true(
    monkeypatch: pytest.MonkeyPatch, value: str, status: int
) -> None:
    monkeypatch.setenv(adapter.ENV_ALLOW_SYNTHETIC, value)
    assert handle_solve(base_envelope()).status_code == status


def test_explicit_policy_false_beats_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(adapter.ENV_ALLOW_SYNTHETIC, "true")
    response = handle_solve(
        base_envelope(), policy=AdapterPolicy(allow_synthetic=False)
    )
    assert error_of(response)["code"] == "PROVENANCE_NOT_ALLOWED"


@pytest.mark.parametrize(
    "mutate",
    [
        lambda e: e["provenance"].update(data_status="real"),
        lambda e: e["provenance"].update(approval_status="EXAMPLE_ONLY_NOT_APPROVED"),
        lambda e: e["provenance"].update(scenario_id="OTHER"),
    ],
)
def test_provenance_metadata_must_match(
    mutate: Callable[[dict[str, Any]], Any],
) -> None:
    env = base_envelope()
    mutate(env)
    response = run(env)
    assert response.status_code == 422
    assert error_of(response)["code"] == "PROVENANCE_NOT_ALLOWED"


def test_f5_input_marked_real_is_not_allowed() -> None:
    raw = load_json(BASE_PATH)
    raw["data_status"] = "real"
    response = run(envelope(raw))
    assert response.status_code == 422
    assert error_of(response)["code"] == "PROVENANCE_NOT_ALLOWED"


def test_endpoint_is_not_pinned_to_base() -> None:
    raw = load_json(FIXTURES / "mixed.json")
    response = run(envelope(raw))
    assert response.status_code == 200 and response.body["solve_status"] == "OPTIMAL"


def test_custom_approval_allowlist() -> None:
    env = base_envelope()
    env["provenance"]["approval_status"] = "OTHER_LABEL"
    assert run(env).status_code == 422
    policy = AdapterPolicy(
        allow_synthetic=True, allowed_approval_statuses=frozenset({"OTHER_LABEL"})
    )
    assert handle_solve(env, policy=policy).status_code == 200


# ----------------------------------------------------------------- objective


@pytest.mark.parametrize("mode", ["balanced", "green", "greenest", "CHEAPEST", ""])
def test_unsupported_objective(mode: str) -> None:
    response = run({**base_envelope(), "objective_mode": mode})
    assert response.status_code == 422
    assert error_of(response)["code"] == "UNSUPPORTED_OBJECTIVE"


def test_structural_400_wins_over_objective_422() -> None:
    env = base_envelope()
    del env["plan_id"]
    env["objective_mode"] = "green"
    assert run(env).status_code == 400


# ------------------------------------------------------- F5 schema / D12 / PD


def test_extra_field_in_f5_input_is_invalid_f5_input() -> None:
    raw = load_json(BASE_PATH)
    raw["unexpected"] = 1
    response = run(envelope(raw))
    assert response.status_code == 400
    assert error_of(response)["code"] == "INVALID_F5_INPUT"


def test_validation_details_do_not_echo_input_values() -> None:
    raw = load_json(BASE_PATH)
    raw["seed"] = 1.5
    response = run(envelope(raw))
    assert error_of(response)["code"] == "INVALID_F5_INPUT"
    assert "1.5" not in json.dumps(response.body)


def test_capacity_47_teu_is_unsupported_not_invalid() -> None:
    """D12 PENDING_DECISION: schema allows 47, the solver sandbox rejects odd Q."""
    raw = load_json(BASE_PATH)
    raw["model"]["trips"][0]["capacity_teu"] = 47
    response = run(envelope(raw))
    assert response.status_code == 422
    assert error_of(response)["code"] == "UNSUPPORTED_F5_FEATURE"
    assert "D12" in json.dumps(response.body)


def test_capacity_47_mixed_with_other_errors_stays_400() -> None:
    raw = load_json(BASE_PATH)
    raw["model"]["trips"][0]["capacity_teu"] = 47
    raw["unexpected"] = 1
    assert error_of(run(envelope(raw)))["code"] == "INVALID_F5_INPUT"


def test_size_limits() -> None:
    policy = AdapterPolicy(allow_synthetic=True, limits=AdapterLimits(max_shipments=2))
    response = handle_solve(base_envelope(), policy=policy)
    assert response.status_code == 422
    assert error_of(response)["code"] == "UNSUPPORTED_F5_FEATURE"
    policy = AdapterPolicy(allow_synthetic=True, limits=AdapterLimits(max_trips=1))
    assert handle_solve(base_envelope(), policy=policy).status_code == 422


def test_non_empty_locks_are_unsupported() -> None:
    raw = load_json(BASE_PATH)
    shipment = raw["model"]["shipments"][0]["id"]
    raw["model"]["locks"] = [{"shipment": shipment, "option": "ROAD"}]
    response = run(envelope(raw))
    assert response.status_code == 422
    assert error_of(response)["code"] == "UNSUPPORTED_F5_FEATURE"


# --------------------------------------------------- solver outcome mapping


def test_infeasible_fixture_uses_locks_which_http_v1_rejects() -> None:
    raw = load_json(FIXTURES / "infeasible.json")
    response = run(envelope(raw))
    assert response.status_code == 422
    assert error_of(response)["code"] == "UNSUPPORTED_F5_FEATURE"


def test_infeasible_returns_200_without_plan() -> None:
    raw = load_json(BASE_PATH)
    raw["model"]["emission_cap_kgco2e"] = 0  # every option emits > 0 kg (R7)
    response = run(envelope(raw))
    assert response.status_code == 200
    body = response.body
    assert tuple(body) == RESPONSE_KEYS
    assert body["solve_status"] == "INFEASIBLE"
    assert body["termination_reason"] == "NO_FEASIBLE_SOLUTION"
    assert body["assignments"] == [] and body["opened_trip_costs"] == []
    assert body["metrics"] is None and body["diagnostics"] == []


def real_then(patch: Callable[[dict[str, Any]], None]) -> Solver:
    def solver(inp: F5Input, *, time_limit_ms: int) -> dict[str, Any]:
        result = copy.deepcopy(solve_plan(inp, time_limit_ms=time_limit_ms))
        patch(result)
        return result

    return solver


def test_timeout_without_incumbent_is_200_time_limit() -> None:
    def patch(result: dict[str, Any]) -> None:
        result.update(solve_status="TIMEOUT", plan=None, cost_breakdown=[])

    response = run(base_envelope(), solver=real_then(patch))
    assert response.status_code == 200
    body = response.body
    assert (body["solve_status"], body["termination_reason"]) == (
        "TIMEOUT",
        "TIME_LIMIT",
    )
    assert body["assignments"] == [] and body["metrics"] is None


def test_timeout_carrying_a_plan_is_never_published() -> None:
    def patch(result: dict[str, Any]) -> None:
        result["solve_status"] = "TIMEOUT"

    response = run(base_envelope(), solver=real_then(patch))
    assert response.status_code == 500


def test_feasible_incumbent_maps_to_time_limit() -> None:
    def patch(result: dict[str, Any]) -> None:
        result["solve_status"] = "FEASIBLE"

    response = run(base_envelope(), solver=real_then(patch))
    assert response.status_code == 200
    assert response.body["solve_status"] == "FEASIBLE"
    assert response.body["termination_reason"] == "TIME_LIMIT"
    assert response.body["metrics"]["total_cost_vnd"] == "152556800"


def test_solver_exception_is_sanitized_500() -> None:
    def boom(inp: F5Input, *, time_limit_ms: int) -> dict[str, Any]:
        raise RuntimeError("SECRET path C:\\private\\file")

    response = run(base_envelope(), solver=boom)
    assert response.status_code == 500
    assert error_of(response)["code"] == "SOLVER_INTERNAL_ERROR"
    assert error_of(response)["retryable"] is False
    assert "SECRET" not in json.dumps(response.body)


def test_solver_error_status_is_500() -> None:
    response = run(
        base_envelope(),
        solver=real_then(lambda r: r.update(solve_status="ERROR", plan=None)),
    )
    assert response.status_code == 500


def test_failed_independent_validation_is_never_a_200() -> None:
    def patch(result: dict[str, Any]) -> None:
        result["validator"]["valid"] = False
        result["validator"]["violations"] = ["R2"]

    assert run(base_envelope(), solver=real_then(patch)).status_code == 500


def test_wrong_total_cost_is_never_a_200() -> None:
    def patch(result: dict[str, Any]) -> None:
        result["plan"]["expected_cost_vnd"] = "152556801"

    response = run(base_envelope(), solver=real_then(patch))
    assert response.status_code == 500
    assert error_of(response)["code"] == "SOLVER_INTERNAL_ERROR"


def test_corrupted_assignment_is_never_a_200() -> None:
    def patch(result: dict[str, Any]) -> None:
        result["plan"]["assignments"][0]["trip_id"] = "NOPE"

    assert run(base_envelope(), solver=real_then(patch)).status_code == 500


# ----------------------------------------- PD-5: opened trips without load


def road_only_input(fixed_j1: int) -> dict[str, Any]:
    raw = load_json(FIXTURES / "all-road.json")
    raw["model"]["trips"][0]["fixed_vnd"] = fixed_j1
    for record in raw["trip_costs"]:
        if record["trip"] == "J1":
            record["components"] = [{"code": "FIXED", "amount_vnd": fixed_j1}]
    return raw


def open_unused_j1(extra_cost: int) -> Solver:
    def patch(result: dict[str, Any]) -> None:
        plan = result["plan"]
        assert all(a["option"] == "ROAD" for a in plan["assignments"])
        plan["opened_trips"] = ["J1"]
        plan["expected_cost_vnd"] = str(int(plan["expected_cost_vnd"]) + extra_cost)

    return real_then(patch)


def test_unused_open_trip_with_zero_fixed_cost_is_preserved_losslessly() -> None:
    raw = road_only_input(0)
    response = run(envelope(raw), solver=open_unused_j1(0))
    assert response.status_code == 200
    body = response.body
    assert body["opened_trip_costs"] == []  # Backend: selected = has a MULTIMODAL lot
    assert [d["code"] for d in body["diagnostics"]] == [
        "UNUSED_OPENED_TRIP_ZERO_FIXED_COST"
    ]
    assert all(a["option"] == "ROAD" for a in body["assignments"])
    assert body["metrics"]["total_cost_vnd"] == "37000000"


def test_unused_open_trip_with_fixed_cost_fails_closed() -> None:
    raw = road_only_input(4_000_000)
    response = run(envelope(raw), solver=open_unused_j1(4_000_000))
    assert response.status_code == 500
    assert error_of(response)["code"] == "SOLVER_INTERNAL_ERROR"
    assert "plan.opened_trips" in json.dumps(response.body)


def test_real_solver_never_leaves_costly_trip_open_on_optimal() -> None:
    response = run(envelope(road_only_input(4_000_000)))
    assert response.status_code == 200
    assert response.body["opened_trip_costs"] == []
    assert response.body["diagnostics"] == []


# ------------------------------------------------------------------ numerics


def test_vnd_grammar() -> None:
    assert vnd_string(Fraction(0)) == "0"
    assert vnd_string(Fraction(6, 3)) == "2"
    assert vnd_string(Fraction(10, 4)) == "5/2"
    big = Fraction(16000000) + Fraction(4, 10000)
    assert Fraction(vnd_string(big)) == big and "/" in vnd_string(big)
    with pytest.raises(ValueError):
        vnd_string(Fraction(-1))


def test_probability_from_basis_points_is_exact() -> None:
    assert probability_string(0) == "0"
    assert probability_string(1) == "0.0001"
    assert probability_string(200) == "0.02"
    assert probability_string(1234) == "0.1234"
    assert probability_string(5000) == "0.5"
    assert probability_string(10000) == "1"
    for bps in (0, 1, 7, 200, 999, 5000, 10000):
        assert Fraction(probability_string(bps)) == Fraction(bps, 10000)


def test_fractional_penalty_is_serialised_as_reduced_rational() -> None:
    raw = load_json(FIXTURES / "all-multimodal.json")
    for s in raw["model"]["shipments"]:
        s["penalty_vnd_per_container"] = 1
    for pair in raw["model"]["pairs"]:
        pair["p_bps"] = 1
    response = run(envelope(raw))
    assert response.status_code == 200
    body = response.body
    # S1: 2 containers x 1 VND x 1/10000 = 1/5000 on top of integer base cost.
    costs = {a["shipment_id"]: a["assignment_cost_vnd"] for a in body["assignments"]}
    assert any("/" in c for c in costs.values())
    for value in costs.values():
        assert str(Fraction(value)) == value  # canonical, reduced
    assert body["metrics"]["total_cost_vnd"] == str(
        Fraction(16000000) + Fraction(4, 10000)
    )
    assert [a["miss_probability"] for a in body["assignments"]] == ["0.0001"] * 3
    assert len(body["opened_trip_costs"]) == 1
    assert body["opened_trip_costs"][0]["cost_vnd"] == "4000000"  # once per trip


def test_co2e_is_whole_kilogram_integer_string_per_lot() -> None:
    body = base_ok().body
    inp = F5Input.model_validate(load_json(BASE_PATH))
    trucks = {s.id: s.truck_kgco2e for s in inp.model.shipments}
    pairs = {(p.shipment, p.trip): p.kgco2e for p in inp.model.pairs}
    for a in body["assignments"]:
        want = (
            trucks[a["shipment_id"]]
            if a["trip_id"] is None
            else pairs[a["shipment_id"], a["trip_id"]]
        )
        assert a["co2e_kg"] == str(want)
        assert (a["miss_probability"] is None) == (a["option"] == "ROAD")
    assert body["metrics"]["total_co2e_kg"] == str(
        sum(int(a["co2e_kg"]) for a in body["assignments"])
    )


def test_totals_equal_sum_of_parts() -> None:
    body = base_ok().body
    parts = sum(Fraction(a["assignment_cost_vnd"]) for a in body["assignments"]) + sum(
        Fraction(o["cost_vnd"]) for o in body["opened_trip_costs"]
    )
    assert Fraction(body["metrics"]["total_cost_vnd"]) == parts


# --------------------------------------- independent response consistency


def valid_parts() -> tuple[dict[str, Any], F5Input, dict[str, Any]]:
    env = base_envelope()
    inp = F5Input.model_validate(env["f5_input"])
    return env, inp, copy.deepcopy(base_ok().body)


def test_check_response_accepts_the_valid_base_response() -> None:
    env, inp, body = valid_parts()
    adapter.check_response(env, inp, body)


@pytest.mark.parametrize(
    "mutate",
    [
        lambda b: b["assignments"][0].update(assignment_cost_vnd="1"),
        lambda b: b["assignments"][0].update(co2e_kg="61"),
        lambda b: b["assignments"][0].update(miss_probability="0.03"),
        lambda b: b["assignments"][1].update(option="MULTIMODAL"),
        lambda b: b["assignments"].pop(),
        lambda b: b["opened_trip_costs"].pop(),
        lambda b: b["opened_trip_costs"][0].update(cost_vnd="1"),
        lambda b: b["metrics"].update(total_cost_vnd="152556801"),
        lambda b: b["metrics"].update(total_co2e_kg="3001"),
        lambda b: b.update(extra=1),
        lambda b: b.update(request_id="33333333-3333-4333-8333-333333333333"),
        lambda b: b.update(termination_reason="TIME_LIMIT"),
    ],
)
def test_check_response_rejects_any_inconsistency(
    mutate: Callable[[dict[str, Any]], Any],
) -> None:
    env, inp, body = valid_parts()
    mutate(body)
    with pytest.raises(AdapterError) as exc:
        adapter.verify_response(env, inp, body)
    assert exc.value.status == 500 and exc.value.code == "SOLVER_INTERNAL_ERROR"


def test_check_response_rejects_capacity_and_cap_violations() -> None:
    env, inp, body = valid_parts()
    inp_small = F5Input.model_validate(
        {
            **env["f5_input"],
            "model": {
                **env["f5_input"]["model"],
                "emission_cap_kgco2e": 2000,
            },
        }
    )
    with pytest.raises(AdapterError):
        adapter.verify_response(env, inp_small, body)
