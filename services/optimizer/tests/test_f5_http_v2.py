"""HTTP v2 (planning-optimizer-http.v2), first phase: BASE, three modes, precomputed.

Real SCIP runs for every success and for the INFEASIBLE epsilon; the solver is replaced
only to force a fault (fake clock, unproven incumbent, internal error), never for a
success.
Every 200 is checked by ``v2_support`` against the contract with its own arithmetic and
against the exhaustive oracle ``oracle_f5`` (no solver, no validator, no service code).
"""

import json
import threading
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from fractions import Fraction
from pathlib import Path

import oracle_f5 as oracle
import pytest
import v2_support as sup
from fastapi.testclient import TestClient
from mc_support import uniform_time_model_for

from bargelink_optimizer import app as service
from bargelink_optimizer import http_v2, milp
from bargelink_optimizer import multiobjective as mo
from bargelink_optimizer.research_base import load_base

BASE, EXTERNAL, LOADING, _ = load_base(service.RESEARCH_ROOT)
CLIENT = TestClient(service.app)
V1_EVIDENCE = Path(__file__).resolve().parents[1] / "evidence/base-control-http-v1.json"


def post(body):
    return CLIENT.post(sup.ROUTE, json=body)


def solve_ok(mode="cheapest", params=None, **kwargs):
    request = sup.build(BASE, mode, params, **kwargs)
    response = post(request)
    assert response.status_code == 200, response.text
    return request, response.json()


@pytest.fixture(scope="module")
def plans():
    return oracle.enumerate_plans(BASE, EXTERNAL)


@pytest.fixture
def solver_calls(monkeypatch):
    """Count (and forbid) calls of the mode runner; for requests that must not solve."""
    calls = []

    def forbidden(*args, **kwargs):
        calls.append(kwargs)
        raise AssertionError("the solver must not start for this request")

    monkeypatch.setattr(http_v2, "run_mode", forbidden)
    return calls


def allocation(body):
    return {r["shipment_id"]: r["trip_id"] for r in body["assignments"]}


# ======================================================== modes vs contract+oracle
def test_three_modes_on_base_match_contract_table_and_oracle(plans):
    cases = [
        ("cheapest", None, oracle.cheapest(plans), sup.CHEAPEST),
        (
            "balanced",
            {"epsilon_kgco2e": 3024},
            oracle.balanced(plans, 3024),
            sup.BALANCED_3024,
        ),
        (
            "green",
            {"delta_vnd": 500000},
            oracle.green(plans, 500000),
            sup.GREEN_500000,
        ),
    ]
    for mode, params, outcome, table in cases:
        request, body = solve_ok(mode, params)
        plan = sup.assert_optimal_response(body, request, BASE)
        assert (int(plan["cost"]), int(plan["co2"])) == table, mode
        assert (plan["cost"], plan["co2"]) == (outcome.cost, outcome.co2), mode
        assert allocation(body) in outcome.allocations, mode
        assert len(body["assignments"]) == 16


@pytest.mark.parametrize(
    "epsilon", [10**9, 3360, 3270, 3180, 3090, 3024, 3000, 2910, 2820, 2730]
)
def test_balanced_is_the_oracle_optimum_for_every_epsilon(plans, epsilon):
    request, body = solve_ok("balanced", {"epsilon_kgco2e": epsilon})
    plan = sup.assert_optimal_response(body, request, BASE)
    outcome = oracle.balanced(plans, epsilon)
    assert (plan["cost"], plan["co2"]) == (outcome.cost, outcome.co2)
    assert allocation(body) in outcome.allocations


@pytest.mark.parametrize("delta", [0, 1, 70399, 250000, 500000, 10**7])
def test_green_is_the_oracle_optimum_for_every_delta(plans, delta):
    request, body = solve_ok("green", {"delta_vnd": delta})
    plan = sup.assert_optimal_response(body, request, BASE)
    outcome = oracle.green(plans, delta)
    assert (plan["cost"], plan["co2"]) == (outcome.cost, outcome.co2)
    assert allocation(body) in outcome.allocations


@pytest.mark.parametrize("epsilon", [2729, 1000, 0])
def test_epsilon_below_the_minimum_is_infeasible_not_an_error(plans, epsilon):
    assert oracle.balanced(plans, epsilon) is None  # the oracle agrees: no plan
    request = sup.build(BASE, "balanced", {"epsilon_kgco2e": epsilon})
    response = post(request)
    assert response.status_code == 200
    body = response.json()
    sup.assert_no_plan(body, request, "INFEASIBLE")
    assert body["failed_stage"] == "min_cost"
    assert [(s["stage"], s["solve_status"]) for s in body["stages"]] == [
        ("min_cost", "INFEASIBLE")
    ]
    assert body["stages"][0]["solver_invoked"] is True
    assert body["constraints"]["emission_cap_applied_kgco2e"] == epsilon
    assert body["budget"]["exhausted_at"] is None
    assert [d["code"] for d in body["diagnostics"]] == ["STAGE_INFEASIBLE"]


def test_payload_emission_cap_is_reported_but_never_applied():
    """BASE has emission_cap_kgco2e = 3024; v2 modes ignore it (contract 2.1/2.2)."""
    assert BASE["model"]["emission_cap_kgco2e"] == 3024
    request, cheapest = solve_ok("cheapest")
    assert int(cheapest["total_kgco2e"]) == 3360 > 3024  # R7 of the payload not imposed
    request, balanced = solve_ok("balanced", {"epsilon_kgco2e": 3270})
    assert int(balanced["total_kgco2e"]) == 3270  # epsilon, not the payload cap, binds
    for body in (cheapest, balanced):
        assert body["constraints"]["payload_emission_cap_kgco2e"] == 3024
        assert body["constraints"]["payload_emission_cap_applied"] is False


def test_v2_uses_the_single_milp_core_and_never_solve_plan(monkeypatch):
    def v1_core(*args, **kwargs):
        raise AssertionError("v2 must not use solve_plan (v1 semantics, R7 applied)")

    monkeypatch.setattr(milp, "solve_plan", v1_core)
    seen = []
    real = milp._solve

    def spy(problem, **kwargs):
        seen.append((kwargs["minimize"], kwargs["emission_cap"], kwargs["cost_cap"]))
        return real(problem, **kwargs)

    monkeypatch.setattr(milp, "_solve", spy)
    for mode, params, objectives in [
        ("cheapest", None, ["cost", "emissions"]),
        ("balanced", {"epsilon_kgco2e": 3024}, ["cost", "emissions"]),
        ("green", {"delta_vnd": 500000}, ["cost", "emissions", "cost"]),
    ]:
        seen.clear()
        solve_ok(mode, params)
        assert [minimize for minimize, _, _ in seen] == objectives, (mode, seen)


def test_repeated_request_is_stateless_and_deterministic():
    request = sup.build(BASE, "green", {"delta_vnd": 500000})
    first, second = post(request).json(), post(request).json()
    for body in (first, second):
        body.pop("budget")  # wall-clock only
    assert first == second


# ================================================================ hashes (contract 3.1)
def test_input_digest_is_the_pinned_base_digest():
    request = sup.build(BASE)
    assert request["input_sha256"] == sup.BASE_INPUT_SHA256
    _, body = solve_ok()
    assert body["input_sha256"] == sup.BASE_INPUT_SHA256


def test_known_answer_vector_for_request_sha256():
    request = sup.fixed_request(BASE)
    assert request["request_sha256"] == sup.KNOWN_REQUEST_SHA256
    response = post(request)
    assert response.status_code == 200
    body = response.json()
    assert body["request_sha256"] == sup.KNOWN_REQUEST_SHA256
    assert body["input_sha256"] == body["effective_input_sha256"]
    assert body["input_sha256"] == sup.BASE_INPUT_SHA256


def test_retry_changes_only_request_id_so_request_sha256_is_unchanged():
    first = sup.build(BASE, "balanced", {"epsilon_kgco2e": 3024})
    retry = deepcopy(first)
    retry["request_id"] = "33333333-3333-4333-8333-333333333333"
    assert sup.request_hash(retry) == first["request_sha256"]
    one, two = post(first), post(retry)
    assert one.status_code == two.status_code == 200
    assert one.json()["request_sha256"] == two.json()["request_sha256"]
    assert one.json()["request_id"] != two.json()["request_id"]
    assert two.json()["request_id"] == retry["request_id"]


@pytest.mark.parametrize(
    "change",
    [
        lambda b: b.update(time_budget_s=44),
        lambda b: b.update(idempotency_key="other"),
        lambda b: b.update(plan_id="44444444-4444-4444-8444-444444444444"),
        lambda b: b.update(optimization_mode="balanced"),
        lambda b: b["provenance"].update(source_lock_sha256="d" * 64),
        lambda b: b["f5_input"].update(seed=1),
    ],
)
def test_any_other_field_is_part_of_request_sha256(change):
    request = sup.build(BASE)
    changed = deepcopy(request)
    change(changed)
    assert sup.request_hash(changed) != request["request_sha256"]
    assert post(changed).status_code == 400  # stale hash is rejected


def test_request_sha256_deletes_the_two_keys_it_does_not_null_them():
    request = sup.build(BASE)
    nulled = {
        k: (None if k in ("request_id", "request_sha256") else v)
        for k, v in request.items()
    }
    assert sup.jcs_sha256(nulled) != request["request_sha256"]
    request["request_sha256"] = sup.jcs_sha256(nulled)
    response = post(request)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_ENVELOPE"


def test_key_order_does_not_change_any_hash():
    request = sup.build(BASE)
    reordered = dict(reversed(list(request.items())))
    reordered["f5_input"] = dict(reversed(list(request["f5_input"].items())))
    response = post(reordered)
    assert response.status_code == 200
    body = response.json()
    assert body["input_sha256"] == request["input_sha256"]
    assert body["request_sha256"] == request["request_sha256"]


# ======================================================= validation / error mapping
def sealed(mutate, *, reseal=True):
    request = sup.build(BASE)
    mutate(request)
    return sup.seal(request) if reseal else request


def resign(request):
    """Fix request_sha256 only, keeping a deliberately wrong input_sha256."""
    request["request_sha256"] = sup.request_hash(request)
    return request


def set_(key, value):
    return lambda body: body.update({key: value})


def drop(key):
    return lambda body: body.pop(key)


def prov(key, value):
    return lambda body: body["provenance"].update({key: value})


def with_mode(mode, params):
    return lambda body: body.update(optimization_mode=mode, objective_params=params)


def with_f5(path, value):
    def apply(body):
        node = body["f5_input"]
        for step in path[:-1]:
            node = node[step]
        node[path[-1]] = value

    return apply


INVALID_ENVELOPE = (400, "INVALID_ENVELOPE")
ENVELOPE_CASES = [
    ("missing-field", drop("risk")),
    ("missing-request-sha", drop("request_sha256"), False),
    ("v1-style-field", set_("objective_mode", "cheapest")),
    ("extra-field", set_("extra", 1)),
    ("contract-v1", set_("contract_version", "planning-optimizer-http.v1")),
    ("contract-unknown", set_("contract_version", "future.v9")),
    ("request-id-not-uuid", set_("request_id", "not-a-uuid")),
    (
        "request-id-braces",
        set_("request_id", "{" + "1" * 8 + "-1111-4111-8111-" + "1" * 12 + "}"),
    ),
    ("plan-id-int", set_("plan_id", 123)),
    ("idempotency-empty", set_("idempotency_key", "")),
    ("idempotency-blank", set_("idempotency_key", "   ")),
    ("idempotency-int", set_("idempotency_key", 5)),
    ("mode-unknown", with_mode("fastest", {})),
    ("mode-int", with_mode(5, {})),
    ("cheapest-with-params", with_mode("cheapest", {"epsilon_kgco2e": 1})),
    ("balanced-empty", with_mode("balanced", {})),
    ("balanced-wrong-key", with_mode("balanced", {"delta_vnd": 1})),
    (
        "balanced-extra-key",
        with_mode("balanced", {"epsilon_kgco2e": 1, "delta_vnd": 1}),
    ),
    ("balanced-float", with_mode("balanced", {"epsilon_kgco2e": 3024.0})),
    ("balanced-bool", with_mode("balanced", {"epsilon_kgco2e": True})),
    ("balanced-string", with_mode("balanced", {"epsilon_kgco2e": "3024"})),
    ("balanced-negative", with_mode("balanced", {"epsilon_kgco2e": -1})),
    ("green-empty", with_mode("green", {})),
    ("green-float", with_mode("green", {"delta_vnd": 1.5})),
    ("green-wrong-key", with_mode("green", {"epsilon_kgco2e": 1})),
    ("params-null", set_("objective_params", None)),
    ("params-list", set_("objective_params", [])),
    ("risk-source-unknown", set_("risk_source", "random")),
    ("precomputed-with-risk", set_("risk", {})),
    ("monte-carlo-without-risk", set_("risk_source", "monte_carlo")),
    ("budget-zero", set_("time_budget_s", 0)),
    ("budget-61", set_("time_budget_s", 61)),
    ("budget-string", set_("time_budget_s", "45")),
    ("budget-float", set_("time_budget_s", 45.0)),
    ("budget-bool", set_("time_budget_s", True)),
    ("budget-null", set_("time_budget_s", None)),
    ("provenance-missing-field", lambda b: b["provenance"].pop("scenario_id")),
    ("provenance-extra-field", prov("note", "x")),
    ("provenance-digest-uppercase", prov("source_lock_sha256", "A" * 64)),
    ("provenance-digest-short", prov("input_snapshot_sha256", "a" * 63)),
    ("provenance-not-object", set_("provenance", "x")),
    ("f5-input-list", set_("f5_input", [])),
    ("f5-input-null", set_("f5_input", None)),
]


def _case(entry):
    name, mutate, *rest = entry
    return pytest.param(mutate, rest[0] if rest else True, id=name)


@pytest.mark.parametrize(("mutate", "reseal"), [_case(e) for e in ENVELOPE_CASES])
def test_envelope_errors_are_400_invalid_envelope_and_never_solve(
    mutate, reseal, solver_calls
):
    response = post(sealed(mutate, reseal=reseal))
    assert (response.status_code, response.json()["error"]["code"]) == INVALID_ENVELOPE
    assert solver_calls == []


@pytest.mark.parametrize(
    ("mutate", "status", "code"),
    [
        (
            set_("input_schema_version", "f5-offline.2"),
            400,
            "UNSUPPORTED_SCHEMA_VERSION",
        ),
        (set_("input_schema_version", None), 400, "UNSUPPORTED_SCHEMA_VERSION"),
        (
            prov("scenario_id", "TV1_BASE_REVIEW_20261124"),
            422,
            "PROVENANCE_NOT_ALLOWED",
        ),
        (prov("data_status", "estimated"), 422, "PROVENANCE_NOT_ALLOWED"),
        (prov("approval_status", "PENDING"), 422, "PROVENANCE_NOT_ALLOWED"),
        (prov("decision_id", "SOMEONE_ELSE"), 422, "PROVENANCE_NOT_ALLOWED"),
        (
            lambda b: b["f5_input"]["model"].update(
                locks=[{"shipment": "x", "option": "ROAD"}]
            ),
            422,
            "UNSUPPORTED_F5_FEATURE",
        ),
        (
            lambda b: b["f5_input"]["model"].update(shipments=[{}] * 121),
            422,
            "UNSUPPORTED_F5_FEATURE",
        ),
        (
            lambda b: b["f5_input"]["model"].update(trips=[{}] * 51),
            422,
            "UNSUPPORTED_F5_FEATURE",
        ),
        (with_f5(["seed"], 1), 422, "UNSUPPORTED_F5_FEATURE"),  # valid, but not BASE
        (
            with_f5(["model", "emission_cap_kgco2e"], 0),
            422,
            "UNSUPPORTED_F5_FEATURE",
        ),
        (with_f5(["model", "beta_bps"], 1000.5), 400, "INVALID_F5_INPUT"),
        (with_f5(["unexpected"], True), 400, "INVALID_F5_INPUT"),
        (lambda b: b["f5_input"].pop("model"), 400, "INVALID_F5_INPUT"),
        (with_f5(["model", "shipments", 0, "n20"], -1), 400, "INVALID_F5_INPUT"),
    ],
)
def test_domain_errors_map_to_the_contract_codes(mutate, status, code, solver_calls):
    response = post(sealed(mutate))
    assert (response.status_code, response.json()["error"]["code"]) == (status, code)
    assert response.json()["error"]["retryable"] is False
    assert solver_calls == []


@pytest.mark.parametrize("bad", ["0" * 64, "A" * 64, "z" * 64, "a" * 63, None, 5, ""])
def test_request_sha256_mismatch_is_400_invalid_envelope(bad, solver_calls):
    request = sup.build(BASE)
    request["request_sha256"] = bad
    response = post(request)
    assert (response.status_code, response.json()["error"]["code"]) == INVALID_ENVELOPE
    assert solver_calls == []


@pytest.mark.parametrize("bad", ["0" * 64, "A" * 64, None, 5, ""])
def test_input_sha256_mismatch_is_400_invalid_f5_input(bad, solver_calls):
    request = sup.build(BASE)
    request["input_sha256"] = bad
    response = post(resign(request))  # request hash is right; the input hash is not
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_F5_INPUT"
    assert solver_calls == []


def test_f5_input_that_cannot_be_canonicalized_is_invalid_f5_input(solver_calls):
    request = sup.build(BASE)
    request["f5_input"]["seed"] = 2**53  # outside the RFC 8785 integer domain
    response = post(request)  # no hash can be computed; the cause is f5_input
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_F5_INPUT"
    assert solver_calls == []


def test_unhashable_envelope_part_is_invalid_envelope_not_f5_input(solver_calls):
    request = sup.build(BASE)
    request["input_sha256"] = 2**60  # not canonicalizable, but f5_input is fine
    response = post(request)
    assert (response.status_code, response.json()["error"]["code"]) == INVALID_ENVELOPE
    assert solver_calls == []


def test_params_outside_the_safe_integer_domain_are_invalid_envelope(solver_calls):
    request = sup.build(BASE, "balanced", {"epsilon_kgco2e": 3024})
    request["objective_params"]["epsilon_kgco2e"] = 2**53
    response = post(request)
    assert (response.status_code, response.json()["error"]["code"]) == INVALID_ENVELOPE
    assert solver_calls == []


@pytest.mark.parametrize(
    ("make", "expected"),
    [
        (  # envelope (2) before request hash (3)
            lambda: {**sup.build(BASE), "time_budget_s": 0},
            (400, "INVALID_ENVELOPE"),
        ),
        (  # schema version (2) before UUID (2)
            lambda: sealed(lambda b: b.update(input_schema_version="x", plan_id="no")),
            (400, "UNSUPPORTED_SCHEMA_VERSION"),
        ),
        (  # provenance value 422 (2) before request hash 400 (3)
            lambda: {
                **sup.build(BASE),
                "provenance": {**sup.provenance(), "scenario_id": "X"},
            },
            (422, "PROVENANCE_NOT_ALLOWED"),
        ),
        (  # request hash (3) before input hash (6)
            lambda: {**sup.build(BASE), "input_sha256": "0" * 64},
            (400, "INVALID_ENVELOPE"),
        ),
        (  # locks (4) before input hash (6)
            lambda: resign(
                {
                    **sup.build(
                        BASE,
                        f5_input={
                            **BASE,
                            "model": {**BASE["model"], "locks": [{"a": 1}]},
                        },
                    ),
                    "input_sha256": "0" * 64,
                }
            ),
            (422, "UNSUPPORTED_F5_FEATURE"),
        ),
        (  # input hash (6) before schema/prechecks (7)
            lambda: resign({**sup.build(BASE), "input_sha256": "0" * 64}),
            (400, "INVALID_F5_INPUT"),
        ),
        (  # schema (7) before BASE identity (8)
            lambda: sealed(with_f5(["unexpected"], 1)),
            (400, "INVALID_F5_INPUT"),
        ),
    ],
)
def test_first_failing_check_decides_the_code(make, expected, solver_calls):
    response = post(make())
    assert (response.status_code, response.json()["error"]["code"]) == expected


@pytest.mark.parametrize(
    "raw",
    [
        b"",
        b"{",
        b"[]",
        b"null",
        b"42",
        b'"text"',
        b'{"a":1,"a":2}',  # duplicate keys: the hashes would be ambiguous
        b'{"time_budget_s": NaN}',
        b'{"time_budget_s": Infinity}',
        b"\xff\xfe\x00bad",
        b"[" * 200000,  # RecursionError in the parser must not escape
    ],
    # Pytest puts the node ID in PYTEST_CURRENT_TEST; raw payload IDs exceed
    # Windows' environment-variable limit before the parser test can run.
    ids=[
        "empty",
        "open-object",
        "array",
        "null",
        "number",
        "string",
        "duplicate-keys",
        "nan",
        "infinity",
        "invalid-utf8",
        "deep-nesting",
    ],
)
def test_malformed_json_is_400_invalid_envelope(raw, solver_calls):
    response = CLIENT.post(sup.ROUTE, content=raw)
    assert response.status_code == 400
    body = response.json()
    assert body["error"]["code"] == "INVALID_ENVELOPE"
    assert body["contract_version"] == sup.CONTRACT


def test_duplicate_keys_in_a_sealed_request_are_rejected(solver_calls):
    request = sup.build(BASE)
    text = json.dumps(request)
    doubled = text[:-1] + ', "time_budget_s": 45}'
    response = CLIENT.post(sup.ROUTE, content=doubled.encode())
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_ENVELOPE"


def test_body_over_the_limit_is_400_and_the_stream_is_cut(monkeypatch, solver_calls):
    monkeypatch.setattr(service, "MAX_BODY_BYTES", 1000)
    oversized = CLIENT.post(sup.ROUTE, content=json.dumps(sup.build(BASE)).encode())
    assert oversized.status_code == 400
    assert oversized.json()["error"]["code"] == "INVALID_ENVELOPE"
    assert oversized.json()["contract_version"] == sup.CONTRACT

    def chunks():  # no Content-Length: the reader must still stop
        for _ in range(100):
            yield b"x" * 100

    streamed = CLIENT.post(sup.ROUTE, content=chunks())
    assert streamed.status_code == 400
    assert streamed.json()["error"]["code"] == "INVALID_ENVELOPE"


def test_body_exactly_at_the_limit_passes_the_size_guard(monkeypatch):
    raw = json.dumps(sup.build(BASE)).encode()
    monkeypatch.setattr(service, "MAX_BODY_BYTES", len(raw))
    assert CLIENT.post(sup.ROUTE, content=raw).status_code == 200
    monkeypatch.setattr(service, "MAX_BODY_BYTES", len(raw) - 1)
    assert CLIENT.post(sup.ROUTE, content=raw).status_code == 400


def test_error_envelope_echoes_identifiers_and_the_received_request_hash():
    request = sup.build(BASE)
    request["time_budget_s"] = 0
    body = post(request).json()
    assert body["contract_version"] == sup.CONTRACT
    assert body["error"] == {
        "code": "INVALID_ENVELOPE",
        "message": body["error"]["message"],
        "retryable": False,
        "details": [],
    }
    for key in ("request_id", "plan_id", "idempotency_key", "input_sha256"):
        assert body[key] == request[key]
    assert body["input_schema_version"] == "f5-offline.1"
    assert body["request_sha256"] == request["request_sha256"]  # hex64 is echoed
    junk = sup.build(BASE)
    junk.update(request_sha256="NOT-HEX", request_id=7, plan_id="x" * 1000)
    echoed = post(junk).json()
    assert echoed["request_sha256"] is None  # not hex64
    assert echoed["request_id"] is None and echoed["plan_id"] is None
    assert "traceback" not in json.dumps(echoed).lower()


def test_base_package_unavailable_is_503_and_not_retryable(monkeypatch, solver_calls):
    monkeypatch.setattr(service, "BASE_INPUT", None)
    response = post(sup.build(BASE))
    assert response.status_code == 503
    error = response.json()["error"]
    assert (error["code"], error["retryable"]) == ("OPTIMIZER_UNAVAILABLE", False)
    assert solver_calls == []


def test_a_valid_mode_can_be_disabled_per_environment(monkeypatch):
    monkeypatch.setattr(http_v2, "ENABLED_MODES", frozenset({"cheapest"}))
    disabled = post(sup.build(BASE, "green", {"delta_vnd": 1}))
    assert disabled.status_code == 422
    assert disabled.json()["error"]["code"] == "UNSUPPORTED_OBJECTIVE"
    assert post(sup.build(BASE)).status_code == 200


def test_rejected_requests_leave_the_admission_slot_free(solver_calls):
    for mutate in (set_("time_budget_s", 0), prov("scenario_id", "X"), drop("risk")):
        assert post(sealed(mutate)).status_code in (400, 422)
    assert service._admission.acquire(blocking=False)  # nothing leaked
    service._admission.release()


# ======================================================= phase 1: Monte Carlo closed
def mc_request(mode="cheapest", params=None, **risk_overrides):
    model = uniform_time_model_for(BASE)
    risk = {
        "time_model": model,
        "time_model_sha256": sup.jcs_sha256(model),
        "season": "dry",
        "pre_samples": 1000,
        "post_samples": 10000,
    } | risk_overrides
    return sup.build(BASE, mode, params, risk_source="monte_carlo", risk=risk)


@pytest.mark.parametrize(
    ("mode", "params"),
    [
        ("cheapest", None),
        ("balanced", {"epsilon_kgco2e": 3024}),
        ("green", {"delta_vnd": 1}),
    ],
)
def test_well_formed_monte_carlo_is_refused_while_the_registry_is_empty(
    mode, params, solver_calls
):
    assert http_v2.APPROVED_TIME_MODEL_SHA256 == frozenset()
    response = post(mc_request(mode, params))
    assert response.status_code == 422
    error = response.json()["error"]
    assert (error["code"], error["retryable"]) == ("PROVENANCE_NOT_ALLOWED", False)
    assert solver_calls == []


@pytest.mark.parametrize(
    "override",
    [
        {"time_model_sha256": "0" * 64},  # not the digest of time_model
        {"time_model_sha256": "NOT-HEX"},
        {"time_model_sha256": 5},
        {"season": "monsoon"},
        {"season": "Dry"},  # no aliases
        {"season": None},
        {"time_model": "not an object"},
        {"time_model": {"schema": "mc-time-model.v0"}},
        {"time_model": {}},
    ],
)
def test_malformed_time_model_is_400_invalid_time_model(override, solver_calls):
    request = mc_request()
    request["risk"].update(override)
    if "time_model" in override:  # keep the digest consistent with the new value
        request["risk"]["time_model_sha256"] = sup.jcs_sha256(override["time_model"])
    response = post(sup.seal(request))
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_TIME_MODEL"
    assert solver_calls == []


@pytest.mark.parametrize(
    "override",
    [{"pre_samples": 999}, {"post_samples": 5000}, {"pre_samples": True}, {"extra": 1}],
)
def test_monte_carlo_envelope_rules_are_invalid_envelope(override, solver_calls):
    request = mc_request()
    request["risk"].update(override)
    response = post(sup.seal(request))
    assert (response.status_code, response.json()["error"]["code"]) == INVALID_ENVELOPE


def test_monte_carlo_with_a_non_base_input_stops_at_the_base_check(solver_calls):
    request = mc_request()
    request["f5_input"]["seed"] += 1
    response = post(sup.seal(request))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "UNSUPPORTED_F5_FEATURE"


def test_opening_the_registry_without_a_pipeline_fails_closed(
    monkeypatch, solver_calls
):
    request = mc_request()
    digest = request["risk"]["time_model_sha256"]
    monkeypatch.setattr(http_v2, "APPROVED_TIME_MODEL_SHA256", frozenset({digest}))
    response = post(request)
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "SOLVER_INTERNAL_ERROR"
    assert solver_calls == []


def test_insufficient_data_is_a_distinct_error_from_invalid_time_model():
    """No HTTP path reaches it yet; the exception class order is what must hold."""
    from bargelink_optimizer.simulation import InsufficientDataError

    error = InsufficientDataError(["season dry: barge_transit_h/J1"])
    assert isinstance(error, ValueError)  # a plain ``except ValueError`` would eat it
    assert "INSUFFICIENT_DATA" in str(error)


# ================================================================ admission (429)
def test_admission_full_is_429_busy_with_retry_after_and_no_solve(monkeypatch):
    entered, release, calls = threading.Event(), threading.Event(), []
    real = http_v2.run_mode

    def blocked(*args, **kwargs):
        calls.append(1)
        entered.set()
        release.wait(timeout=10)
        return real(*args, **kwargs)

    monkeypatch.setattr(http_v2, "run_mode", blocked)
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(post, sup.build(BASE))
        assert entered.wait(timeout=10)
        rejected = post(sup.build(BASE, "green", {"delta_vnd": 1}))
        release.set()
        assert pending.result(timeout=30).status_code == 200
    assert rejected.status_code == 429
    assert rejected.headers["retry-after"] == "1"
    body = rejected.json()
    assert body["error"]["code"] == "OPTIMIZER_BUSY"
    assert body["error"]["retryable"] is True
    assert body["contract_version"] == sup.CONTRACT
    assert calls == [1]  # only the admitted request reached the solver
    assert post(sup.build(BASE)).status_code == 200  # the slot is free again


def test_v1_and_v2_share_one_admission_slot(monkeypatch):
    entered, release = threading.Event(), threading.Event()
    real_v1 = service.solve_plan

    def blocked_v1(*args, **kwargs):
        entered.set()
        release.wait(timeout=10)
        return real_v1(*args, **kwargs)

    monkeypatch.setattr(service, "solve_plan", blocked_v1)
    v1 = {
        "contract_version": "planning-optimizer-http.v1",
        "input_schema_version": "f5-offline.1",
        "request_id": "11111111-1111-4111-8111-111111111111",
        "plan_id": "22222222-2222-4222-8222-222222222222",
        "idempotency_key": "shared-slot",
        "input_sha256": sup.BASE_INPUT_SHA256,
        "objective_mode": "cheapest",
        "time_budget_s": 45,
        "provenance": sup.provenance(),
        "f5_input": deepcopy(BASE),
    }
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(CLIENT.post, "/internal/v1/f5/solve", json=v1)
        assert entered.wait(timeout=10)
        busy = post(sup.build(BASE))
        release.set()
        assert pending.result(timeout=30).status_code == 200
    assert busy.status_code == 429  # v2 behind a v1 solve
    assert busy.json()["error"]["code"] == "OPTIMIZER_BUSY"


def test_v1_busy_behaviour_is_unchanged_while_v2_solves(monkeypatch):
    entered, release = threading.Event(), threading.Event()
    real = http_v2.run_mode

    def blocked(*args, **kwargs):
        entered.set()
        release.wait(timeout=10)
        return real(*args, **kwargs)

    monkeypatch.setattr(http_v2, "run_mode", blocked)
    v1 = {
        "contract_version": "planning-optimizer-http.v1",
        "input_schema_version": "f5-offline.1",
        "request_id": "11111111-1111-4111-8111-111111111111",
        "plan_id": "22222222-2222-4222-8222-222222222222",
        "idempotency_key": "v1-busy",
        "input_sha256": sup.BASE_INPUT_SHA256,
        "objective_mode": "cheapest",
        "time_budget_s": 45,
        "provenance": sup.provenance(),
        "f5_input": deepcopy(BASE),
    }
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(post, sup.build(BASE))
        assert entered.wait(timeout=10)
        busy = CLIENT.post("/internal/v1/f5/solve", json=v1)
        release.set()
        assert pending.result(timeout=30).status_code == 200
    assert busy.status_code == 503  # v1 keeps its own code for a full slot
    assert busy.json()["error"]["code"] == "OPTIMIZER_UNAVAILABLE"
    assert busy.json()["error"]["retryable"] is True


# ======================================================= time budget (fake clock)
class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def evidence(status):
    return milp.optimality_evidence(
        claimed=status,
        objective=100,
        solver_objective=100.0,
        best_bound=100.0 if status == "OPTIMAL" else 60.0,
        unit=Fraction(1),
    )


def scripted(monkeypatch, steps, *, proven=True, values=None):
    """solve_epsilon replaced. Call k advances the shared fake clock by steps[k][1]
    seconds and returns steps[k][0]: OPTIMAL, FEASIBLE, INFEASIBLE, TIMEOUT or RAISE."""
    clock, calls = Clock(), []

    def solve(**kwargs):
        status, seconds = steps[len(calls)]
        calls.append(kwargs)
        clock.now += seconds
        if status == "RAISE":
            raise RuntimeError("MIP backend failed")
        metrics, execution = None, {"solver_invoked": True, "elapsed_s": seconds}
        if status in ("OPTIMAL", "FEASIBLE"):
            cost, co2 = values[len(calls) - 1] if values else ("100", "10")
            metrics = {"total_cost_vnd": cost, "total_co2e_kg": co2}
            if proven:
                execution["optimality"] = evidence(status)
        return {"solve_status": status, "metrics": metrics, "execution": execution}

    monkeypatch.setattr(mo, "monotonic", clock)
    monkeypatch.setattr(http_v2, "monotonic", clock)
    monkeypatch.setattr(mo, "solve_epsilon", solve)
    return clock, calls


def stage_budgets(calls):
    return [c["time_budget_s"] for c in calls]


def test_the_budget_starts_at_receipt_so_input_checks_count(monkeypatch):
    clock, calls = scripted(monkeypatch, [("OPTIMAL", 1)])
    real = http_v2.prepare_problem

    def slow_checks(*args, **kwargs):
        clock.now += 44.5  # HTTP-level validation burns 44.5 of the 45 s
        return real(*args, **kwargs)

    monkeypatch.setattr(http_v2, "prepare_problem", slow_checks)
    request = sup.build(BASE, budget=45)
    response = post(request)
    assert response.status_code == 200
    body = response.json()
    sup.assert_no_plan(body, request, "TIMEOUT")
    assert calls == []  # not even the first stage started: < 1 s left
    assert body["failed_stage"] == "min_cost"
    assert body["stages"] == [
        {
            "stage": "min_cost",
            "role": "primary",
            "minimize": "cost",
            "emission_cap_kgco2e": None,
            "cost_cap_vnd": None,
            "solve_status": "TIMEOUT",
            "solver_invoked": False,
            "time_budget_s": None,
        }
    ]
    assert body["budget"]["exhausted_at"] == "BEFORE_SOLVE"
    assert body["budget"]["timing_s"]["validation"] >= 44.5
    assert body["budget"]["timing_s"]["solve"] == 0
    assert body["budget"]["status"] == "WITHIN_BUDGET"
    assert [d["code"] for d in body["diagnostics"]] == ["STAGE_TIME_LIMIT"]


def test_no_stage_starts_with_less_than_one_second_left(monkeypatch):
    _, calls = scripted(monkeypatch, [("OPTIMAL", 44.5)])
    request = sup.build(BASE, budget=45)
    body = post(request).json()
    sup.assert_no_plan(body, request, "TIMEOUT")
    assert len(calls) == 1 and stage_budgets(calls) == [45]
    assert body["failed_stage"] == "tie_break_min_co2e"
    assert [
        (s["stage"], s["solve_status"], s["solver_invoked"]) for s in body["stages"]
    ] == [
        ("min_cost", "OPTIMAL", True),
        ("tie_break_min_co2e", "TIMEOUT", False),
    ]
    assert body["stages"][1]["time_budget_s"] is None
    assert body["budget"]["exhausted_at"] == "DURING_SOLVE"
    assert body["budget"]["timing_s"]["solve"] == 44.5


def test_each_stage_gets_only_the_whole_seconds_left_and_at_most_60(monkeypatch):
    _, calls = scripted(
        monkeypatch, [("OPTIMAL", 10.2), ("OPTIMAL", 44.9), ("FEASIBLE", 1)]
    )
    request = sup.build(BASE, "green", {"delta_vnd": 0}, budget=60)
    body = post(request).json()
    assert stage_budgets(calls) == [60, 49, 4]
    sup.assert_no_plan(body, request, "TIMEOUT")
    assert body["failed_stage"] == "tie_break_min_cost"


def test_an_unproven_incumbent_is_a_timeout_never_optimal_nor_feasible(monkeypatch):
    _, calls = scripted(monkeypatch, [("OPTIMAL", 1), ("FEASIBLE", 43)])
    request = sup.build(BASE, budget=45)
    body = post(request).json()
    sup.assert_no_plan(body, request, "TIMEOUT")
    assert body["failed_stage"] == "tie_break_min_co2e"
    assert [s["solve_status"] for s in body["stages"]] == ["OPTIMAL", "TIMEOUT"]
    assert body["stages"][1]["solver_invoked"] is True
    assert "FEASIBLE" not in json.dumps(body)  # not at any level of the response
    assert body["budget"]["exhausted_at"] == "DURING_SOLVE"
    # the first stage proved a plan, but a partial lexicographic plan is not returned
    assert body["assignments"] == [] and body["total_cost_vnd"] is None


def test_solver_timeout_without_incumbent_in_the_first_stage(monkeypatch):
    scripted(monkeypatch, [("TIMEOUT", 45)])
    request = sup.build(BASE, budget=45)
    body = post(request).json()
    sup.assert_no_plan(body, request, "TIMEOUT")
    assert body["failed_stage"] == "min_cost"
    assert body["stages"][0]["solver_invoked"] is True
    assert body["budget"]["exhausted_at"] == "DURING_SOLVE"


def test_budget_exceeded_is_reported_and_does_not_hide_the_solve_status(monkeypatch):
    scripted(monkeypatch, [("OPTIMAL", 46)])  # one stage overran the 45 s budget
    request = sup.build(BASE, budget=45)
    body = post(request).json()
    sup.assert_no_plan(body, request, "TIMEOUT")
    assert body["budget"]["status"] == "EXCEEDED"
    assert body["budget"]["elapsed_s"] == 46
    assert body["budget"]["total_s"] == 45


@pytest.mark.parametrize("budget", [5, 60])
def test_real_solve_within_the_budget_and_never_above_60_per_stage(budget):
    request, body = solve_ok("cheapest", budget=budget)
    sup.assert_optimal_response(body, request, BASE)
    assert max(s["time_budget_s"] for s in body["stages"]) <= budget
    assert body["budget"]["status"] == "WITHIN_BUDGET"


def test_one_second_budget_cannot_start_a_stage_once_any_time_has_passed(monkeypatch):
    """time_budget_s = 1 is valid, but a stage needs a whole second left (section 8)."""
    clock, calls = scripted(monkeypatch, [("FEASIBLE", 0)])
    real = http_v2.prepare_problem

    def a_little_time(*args, **kwargs):
        clock.now += 0.01
        return real(*args, **kwargs)

    monkeypatch.setattr(http_v2, "prepare_problem", a_little_time)
    request = sup.build(BASE, budget=1)
    body = post(request).json()
    sup.assert_no_plan(body, request, "TIMEOUT")
    assert calls == [] and body["budget"]["exhausted_at"] == "BEFORE_SOLVE"
    monkeypatch.setattr(http_v2, "prepare_problem", real)  # no time passes: it starts
    calls.clear()
    started = post(sup.build(BASE, budget=1)).json()
    assert stage_budgets(calls) == [1]  # no time passed: the first stage gets 1 s
    assert started["stages"][0]["solver_invoked"] is True


def test_budget_block_of_a_real_solve_is_consistent():
    request, body = solve_ok("green", {"delta_vnd": 500000})
    budget = body["budget"]
    assert budget["exhausted_at"] is None
    timing = budget["timing_s"]
    assert 0 <= timing["solve"] <= budget["elapsed_s"] <= budget["total_s"]
    assert timing["validation"] + timing["solve"] <= budget["elapsed_s"] + 0.05
    assert body["simulation_status"] == "NOT_APPLICABLE"


# ======================================================= internal failures -> 500
def assert_internal_error(response):
    assert response.status_code == 500
    body = response.json()
    assert body["contract_version"] == sup.CONTRACT
    assert body["error"]["code"] == "SOLVER_INTERNAL_ERROR"
    assert body["error"]["retryable"] is False
    assert "Traceback" not in response.text and 'File "' not in response.text
    assert "solve_status" not in body  # no 200-style result next to an internal error


@pytest.mark.parametrize(
    "steps",
    [
        [("RAISE", 1)],  # MIP backend failure in the first stage
        [("OPTIMAL", 1), ("RAISE", 1)],  # ... in the tie-break
        [("OPTIMAL", 1), ("INFEASIBLE", 1)],  # later stage infeasible: impossible
    ],
)
def test_solver_failures_after_admission_are_500_not_a_solve_status(monkeypatch, steps):
    scripted(monkeypatch, steps)
    assert_internal_error(post(sup.build(BASE, "balanced", {"epsilon_kgco2e": 3000})))


def test_optimal_without_optimality_evidence_is_500_never_optimal(monkeypatch):
    scripted(monkeypatch, [("OPTIMAL", 1)], proven=False)
    assert_internal_error(post(sup.build(BASE)))


def test_lexicographic_invariant_violation_is_500(monkeypatch):
    # the tie-break moved the primary value 100 -> 101: the proof is inconsistent
    scripted(
        monkeypatch,
        [("OPTIMAL", 1), ("OPTIMAL", 1)],
        values=[("100", "10"), ("101", "9")],
    )
    assert_internal_error(post(sup.build(BASE)))


def test_an_exception_in_the_runner_is_500_without_a_stack_trace(monkeypatch):
    def broken(*args, **kwargs):
        raise MemoryError("secret path C:/x")

    monkeypatch.setattr(http_v2, "run_mode", broken)
    response = post(sup.build(BASE))
    assert_internal_error(response)
    assert "secret" not in response.text and "C:/x" not in response.text


def test_the_slot_is_released_after_internal_errors(monkeypatch):
    monkeypatch.setattr(
        http_v2, "run_mode", lambda *a, **k: (_ for _ in ()).throw(RuntimeError())
    )
    assert_internal_error(post(sup.build(BASE)))
    monkeypatch.undo()
    assert post(sup.build(BASE)).status_code == 200


@pytest.mark.parametrize(
    "corrupt",
    [
        lambda plan: plan["assignments"][0].update(assignment_cost_vnd="1"),
        lambda plan: plan["assignments"][0].update(co2e_kg="1"),
        lambda plan: plan["assignments"][0].update(miss_probability="0.0001"),
        lambda plan: plan["assignments"].pop(),  # a lot is not assigned
        lambda plan: plan["assignments"].append(deepcopy(plan["assignments"][0])),
        lambda plan: plan["opened_trip_costs"].clear(),
        lambda plan: plan["opened_trip_costs"][0].update(cost_vnd="1"),
        lambda plan: plan["metrics"].update(total_co2e_kg="1"),
        lambda plan: plan["metrics"].update(total_cost_vnd="1"),
    ],
)
def test_the_response_is_validated_independently_of_the_solver(monkeypatch, corrupt):
    """A plan whose own fields do not add up never leaves the service as a 200."""
    real = http_v2.run_mode

    def corrupted(*args, **kwargs):
        result = real(*args, **kwargs)
        corrupt(result["plan"])
        return result

    monkeypatch.setattr(http_v2, "run_mode", corrupted)
    assert_internal_error(post(sup.build(BASE, "balanced", {"epsilon_kgco2e": 3024})))


def test_the_independent_check_enforces_the_applied_caps(monkeypatch):
    """A plan above the epsilon / cost cap of the request is rejected, whatever the
    solver claimed: tighten the cap the response echoes and the check must fail."""
    real = http_v2.run_mode

    def too_tight(*args, **kwargs):
        result = real(*args, **kwargs)
        result["constraints"]["emission_cap_applied_kgco2e"] = 1
        return result

    monkeypatch.setattr(http_v2, "run_mode", too_tight)
    assert_internal_error(post(sup.build(BASE, "balanced", {"epsilon_kgco2e": 3024})))


# ================================================================ HTTP v1 is unchanged
def v1_request():
    return {
        "contract_version": "planning-optimizer-http.v1",
        "input_schema_version": "f5-offline.1",
        "request_id": "11111111-1111-4111-8111-111111111111",
        "plan_id": "22222222-2222-4222-8222-222222222222",
        "idempotency_key": "v1-regression",
        "input_sha256": sup.BASE_INPUT_SHA256,
        "objective_mode": "cheapest",
        "time_budget_s": 45,
        "provenance": sup.provenance(),
        "f5_input": deepcopy(BASE),
    }


def test_v1_response_still_equals_the_recorded_v1_evidence():
    recorded = json.loads(V1_EVIDENCE.read_text("utf-8"))["response"]
    response = CLIENT.post("/internal/v1/f5/solve", json=v1_request())
    assert response.status_code == 200
    body = response.json()
    assert list(body) == list(recorded)  # same fields, same order: no v2 name leaks in
    for key in set(recorded) - {"request_id", "plan_id", "idempotency_key"}:
        assert body[key] == recorded[key], key
    assert body["metrics"] == {"total_cost_vnd": "152556800", "total_co2e_kg": "3000"}


def test_v1_and_v2_give_the_documented_different_answers_for_cheapest():
    v1 = CLIENT.post("/internal/v1/f5/solve", json=v1_request()).json()
    _, v2 = solve_ok("cheapest")
    assert (v1["metrics"]["total_cost_vnd"], v1["metrics"]["total_co2e_kg"]) == (
        "152556800",
        "3000",
    )  # v1 imposes R7 = 3024
    assert (v2["total_cost_vnd"], v2["total_kgco2e"]) == ("151915200", "3360")


def test_the_two_endpoints_reject_each_others_envelopes():
    v1_on_v2 = post(v1_request())
    assert v1_on_v2.status_code == 400
    assert v1_on_v2.json()["contract_version"] == sup.CONTRACT
    v2_on_v1 = CLIENT.post("/internal/v1/f5/solve", json=sup.build(BASE))
    assert v2_on_v1.status_code == 400
    assert v2_on_v1.json()["contract_version"] == "planning-optimizer-http.v1"
    assert v2_on_v1.json()["error"]["code"] == "INVALID_ENVELOPE"


def test_v1_still_accepts_only_cheapest():
    body = v1_request()
    body["objective_mode"] = "green"
    response = CLIENT.post("/internal/v1/f5/solve", json=body)
    assert (response.status_code, response.json()["error"]["code"]) == (
        422,
        "UNSUPPORTED_OBJECTIVE",
    )


def test_both_routes_and_health_are_served():
    paths = CLIENT.get("/openapi.json").json()["paths"]
    assert {"/internal/v1/f5/solve", sup.ROUTE, "/health"} <= set(paths)
    assert set(paths[sup.ROUTE]) == {"post"}
    assert CLIENT.get("/health").json() == {"status": "ok"}
    assert CLIENT.get(sup.ROUTE).status_code == 405  # POST only
