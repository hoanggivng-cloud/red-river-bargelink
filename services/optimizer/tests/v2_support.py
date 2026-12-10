"""Test support for HTTP v2: a request builder and a response checker.

Both are written from ``docs/api/f5-v2-canonical-contract.md`` and share no code with
``bargelink_optimizer.http_v2``: the hashes are computed here with ``rfc8785`` and
``hashlib`` directly, the provenance constants are repeated literally and the response
is recomputed from the BASE payload (own cost, CO2e, risk and total arithmetic with
exact Fractions). A bug in the service therefore cannot be mirrored by the check.
"""

import hashlib
import re
from copy import deepcopy
from fractions import Fraction
from typing import Any
from uuid import uuid4

import rfc8785

ROUTE = "/internal/v2/f5/solve"
CONTRACT = "planning-optimizer-http.v2"
BASE_INPUT_SHA256 = "090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036"
# request_sha256 of fixed_request(BASE): a known answer for any other language to check
KNOWN_REQUEST_SHA256 = (
    "fb539f26a8e58f5f7579969fc34d6693772678eec7312889760e828d933008c0"
)
SCENARIO = "TV1_BASE_CONTROL_APPROVED_20261124"
DECISION = "USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124"
# Contract section 11: BASE under the three v2 modes (exhaustive-oracle values).
CHEAPEST = (151915200, 3360)
BALANCED_3024 = (152556800, 3000)
GREEN_500000 = (152236000, 3180)

REQUEST_FIELDS = {
    "contract_version",
    "input_schema_version",
    "request_id",
    "plan_id",
    "idempotency_key",
    "input_sha256",
    "request_sha256",
    "optimization_mode",
    "objective_params",
    "risk_source",
    "risk",
    "time_budget_s",
    "provenance",
    "f5_input",
}
RESPONSE_FIELDS = {
    "contract_version",
    "input_schema_version",
    "request_id",
    "plan_id",
    "idempotency_key",
    "input_sha256",
    "request_sha256",
    "effective_input_sha256",
    "optimization_mode",
    "objective_params",
    "risk_source",
    "solve_status",
    "simulation_status",
    "pipeline_status",
    "termination_reason",
    "failed_stage",
    "stages",
    "constraints",
    "total_cost_vnd",
    "total_kgco2e",
    "assignments",
    "opened_trips",
    "risk_summary",
    "emission_summary",
    "budget",
    "data_status",
    "solver_version",
    "diagnostics",
}
STAGE_FIELDS = {
    "stage",
    "role",
    "minimize",
    "emission_cap_kgco2e",
    "cost_cap_vnd",
    "solve_status",
    "solver_invoked",
    "time_budget_s",
}
CONSTRAINT_FIELDS = {
    "payload_emission_cap_kgco2e",
    "payload_emission_cap_applied",
    "emission_cap_applied_kgco2e",
    "cost_cap_applied_vnd",
    "c_min_vnd",
}
ASSIGNMENT_FIELDS = {
    "shipment_id",
    "option",
    "trip_id",
    "assignment_cost_vnd",
    "co2e_kg",
    "miss_probability",
}
EMISSION_FIELDS = {
    "unit",
    "scope",
    "road_kgco2e",
    "barge_kgco2e",
    "road_teu",
    "barge_teu",
    "road_lots",
    "barge_lots",
    "kgco2e_per_teu",
    "zero_truck_kgco2e_shipments",
    "zero_pair_kgco2e",
    "provenance",
    "zero_rule_status",
}
STAGE_PLAN = {  # (name, role, minimize) per mode, contract section 2
    "cheapest": [
        ("min_cost", "primary", "cost"),
        ("tie_break_min_co2e", "tie_break", "emissions"),
    ],
    "balanced": [
        ("min_cost", "primary", "cost"),
        ("tie_break_min_co2e", "tie_break", "emissions"),
    ],
    "green": [
        ("c_min", "reference", "cost"),
        ("min_co2e", "primary", "emissions"),
        ("tie_break_min_cost", "tie_break", "cost"),
    ],
}
PARAM_KEY = {"cheapest": None, "balanced": "epsilon_kgco2e", "green": "delta_vnd"}


def jcs_sha256(value: Any) -> str:
    return hashlib.sha256(rfc8785.dumps(value)).hexdigest()


def request_hash(body: dict[str, Any]) -> str:
    """``H(JCS(body without the keys request_id and request_sha256))``."""
    kept = {k: v for k, v in body.items() if k not in ("request_id", "request_sha256")}
    return jcs_sha256(kept)


def seal(body: dict[str, Any]) -> dict[str, Any]:
    """Set ``input_sha256`` then ``request_sha256`` (the Backend's order); in place."""
    body["input_sha256"] = jcs_sha256(body["f5_input"])
    body["request_sha256"] = request_hash(body)
    return body


def provenance() -> dict[str, str]:
    return {
        "data_status": "synthetic",
        "approval_status": "APPROVED_RESEARCH_ONLY",
        "scenario_id": SCENARIO,
        "decision_id": DECISION,
        "input_snapshot_sha256": "a" * 64,
        "source_lock_sha256": "b" * 64,
        "precheck_evidence_sha256": "c" * 64,
    }


def build(
    base: dict[str, Any],
    mode: str = "cheapest",
    params: dict[str, int] | None = None,
    *,
    budget: int = 45,
    **overrides: Any,
) -> dict[str, Any]:
    """A sealed, valid v2 request for ``base`` (fresh ids); ``overrides`` replace fields
    BEFORE sealing, so the hashes stay consistent with them."""
    body: dict[str, Any] = {
        "contract_version": CONTRACT,
        "input_schema_version": "f5-offline.1",
        "request_id": str(uuid4()),
        "plan_id": str(uuid4()),
        "idempotency_key": "test-only-" + str(uuid4()),
        "input_sha256": "",
        "request_sha256": "",
        "optimization_mode": mode,
        "objective_params": {} if params is None else params,
        "risk_source": "precomputed",
        "risk": None,
        "time_budget_s": budget,
        "provenance": provenance(),
        "f5_input": deepcopy(base),
    }
    body.update(overrides)
    return seal(body)


def fixed_request(base: dict[str, Any]) -> dict[str, Any]:
    """Deterministic request (fixed ids) for known-answer hash vectors."""
    return build(
        base,
        "green",
        {"delta_vnd": 500000},
        request_id="11111111-1111-4111-8111-111111111111",
        plan_id="22222222-2222-4222-8222-222222222222",
        idempotency_key="plan-22222222-attempt-1",
    )


# ------------------------------------------------------- independent response check
def _frac(text: str) -> Fraction:
    assert isinstance(text, str), text
    return Fraction(text)


def expected_rows(f5: dict[str, Any], rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Recompute every assignment row and the plan totals from the payload alone."""
    model = f5["model"]
    shipments = {s["id"]: s for s in model["shipments"]}
    trips = {t["id"]: t for t in model["trips"]}
    pairs = {(p["shipment"], p["trip"]): p for p in model["pairs"]}
    assert sorted(r["shipment_id"] for r in rows) == sorted(shipments), (
        "one row per lot"
    )
    cost = Fraction(0)
    co2 = penalty = road_kg = barge_kg = road_teu = barge_teu = 0
    road_lots = barge_lots = 0
    used: dict[str, int] = {}
    risks: list[int] = []
    for row in rows:
        s = shipments[row["shipment_id"]]
        n, teu = s["n20"] + s["n40"], s["n20"] + 2 * s["n40"]
        if row["option"] == "ROAD":
            assert row["trip_id"] is None and row["miss_probability"] is None
            want_cost, want_co2 = (
                Fraction(n * s["truck_vnd_per_container"]),
                (s["truck_kgco2e"]),
            )
            road_kg, road_teu, road_lots = (
                road_kg + want_co2,
                road_teu + teu,
                road_lots + 1,
            )
        else:
            assert row["option"] == "MULTIMODAL" and row["trip_id"] in trips
            p = pairs[s["id"], row["trip_id"]]
            assert p["p_bps"] <= model["beta_bps"], "R4"
            share = Fraction(s["penalty_vnd_per_container"] * p["p_bps"], 10000)
            want_cost = n * (p["multimodal_vnd_per_container"] + share)
            want_co2 = p["kgco2e"]
            assert (
                row["miss_probability"]
                == f"{p['p_bps'] // 10000}.{p['p_bps'] % 10000:04d}"
            )
            penalty, used[row["trip_id"]] = (
                penalty + n * share,
                used.get(row["trip_id"], 0) + teu,
            )
            barge_kg, barge_teu, barge_lots = (
                barge_kg + want_co2,
                barge_teu + teu,
                barge_lots + 1,
            )
            risks.append(p["p_bps"])
        assert _frac(row["assignment_cost_vnd"]) == want_cost, row
        assert row["co2e_kg"] == str(want_co2), row
        cost, co2 = cost + want_cost, co2 + want_co2
    for tid, teu in used.items():
        assert teu <= trips[tid]["capacity_teu"], "R2"
    assert sum(trips[t]["chartered"] for t in used) <= model["max_chartered_trips"], (
        "R5"
    )
    fixed = sum(Fraction(trips[t]["fixed_vnd"]) for t in used)
    return {
        "cost": cost + fixed,
        "co2": co2,
        "penalty": penalty,
        "max_p": max(risks) if risks else None,
        "opened": sorted(used),
        "road_kg": road_kg,
        "barge_kg": barge_kg,
        "road_teu": road_teu,
        "barge_teu": barge_teu,
        "road_lots": road_lots,
        "barge_lots": barge_lots,
        "fixed": {t: trips[t]["fixed_vnd"] for t in used},
    }


def assert_optimal_response(
    body: dict[str, Any], request: dict[str, Any], f5: dict[str, Any]
) -> dict[str, Any]:
    """Contract section 4 for an OPTIMAL phase-1 response; returns the plan."""
    assert_envelope(body, request)
    assert body["solve_status"] == "OPTIMAL"
    assert (body["simulation_status"], body["pipeline_status"]) == (
        "NOT_APPLICABLE",
        "COMPLETE",
    )
    assert body["termination_reason"] == "OPTIMALITY_PROVEN"
    assert body["failed_stage"] is None
    plan = expected_rows(f5, body["assignments"])
    assert _frac(body["total_cost_vnd"]) == plan["cost"]
    assert body["total_kgco2e"] == str(plan["co2"])
    assert [r["trip_id"] for r in body["opened_trips"]] == plan["opened"]
    for row in body["opened_trips"]:
        assert set(row) == {"trip_id", "cost_vnd"}
        assert row["cost_vnd"] == str(plan["fixed"][row["trip_id"]])
    assert all(set(r) == ASSIGNMENT_FIELDS for r in body["assignments"])
    model = f5["model"]
    risk = body["risk_summary"]
    assert risk == {
        "risk_source": "precomputed",
        "beta_bps": model["beta_bps"],
        "max_assigned_p_bps": plan["max_p"],
        "expected_penalty_vnd": str(plan["penalty"]),
        "pre_risk": None,
        "post_evaluation": None,
    }
    em = body["emission_summary"]
    assert set(em) == EMISSION_FIELDS
    assert (em["road_kgco2e"], em["barge_kgco2e"]) == (
        plan["road_kg"],
        plan["barge_kg"],
    )
    assert (em["road_teu"], em["barge_teu"]) == (plan["road_teu"], plan["barge_teu"])
    assert (em["road_lots"], em["barge_lots"]) == (
        plan["road_lots"],
        plan["barge_lots"],
    )
    assert em["unit"] == "kgCO2e"
    total_teu = plan["road_teu"] + plan["barge_teu"]
    assert em["kgco2e_per_teu"] == str(Fraction(plan["co2"], total_teu))
    assert set(em["provenance"]) == {"data_status", "model_status", "reason"}
    assert em["zero_truck_kgco2e_shipments"] == [
        s["id"] for s in model["shipments"] if s["truck_kgco2e"] == 0
    ]
    assert em["zero_pair_kgco2e"] == [
        f"{p['shipment']}/{p['trip']}" for p in model["pairs"] if p["kgco2e"] == 0
    ]
    assert_stages(body, request, f5, plan)
    return plan


def assert_stages(
    body: dict[str, Any],
    request: dict[str, Any],
    f5: dict[str, Any],
    plan: dict[str, Any],
) -> None:
    """Stage list and applied constraints of an OPTIMAL plan, per contract section 2."""
    mode, params = request["optimization_mode"], request["objective_params"]
    stages, constraints = body["stages"], body["constraints"]
    assert set(constraints) == CONSTRAINT_FIELDS
    assert (
        constraints["payload_emission_cap_kgco2e"] == f5["model"]["emission_cap_kgco2e"]
    )
    assert constraints["payload_emission_cap_applied"] is False
    assert [(s["stage"], s["role"], s["minimize"]) for s in stages] == STAGE_PLAN[mode]
    for stage in stages:
        assert set(stage) == STAGE_FIELDS
        assert stage["solve_status"] == "OPTIMAL" and stage["solver_invoked"] is True
        assert type(stage["time_budget_s"]) is int and stage["time_budget_s"] >= 1
    cost, co2 = str(plan["cost"]), int(plan["co2"])
    if mode == "cheapest":
        assert constraints["emission_cap_applied_kgco2e"] is None
        assert constraints["cost_cap_applied_vnd"] is None
        assert constraints["c_min_vnd"] is None
        assert [s["emission_cap_kgco2e"] for s in stages] == [None, None]
        assert [s["cost_cap_vnd"] for s in stages] == [None, cost]
    elif mode == "balanced":
        eps = params["epsilon_kgco2e"]
        assert co2 <= eps
        assert constraints["emission_cap_applied_kgco2e"] == eps
        assert constraints["cost_cap_applied_vnd"] is None
        assert constraints["c_min_vnd"] is None
        assert [s["emission_cap_kgco2e"] for s in stages] == [eps, eps]
        assert [s["cost_cap_vnd"] for s in stages] == [None, cost]
    else:
        c_min = _frac(constraints["c_min_vnd"])
        cap = c_min + params["delta_vnd"]
        assert constraints["emission_cap_applied_kgco2e"] is None
        assert _frac(constraints["cost_cap_applied_vnd"]) == cap
        assert plan["cost"] <= cap and c_min <= plan["cost"]
        assert [s["emission_cap_kgco2e"] for s in stages] == [None, None, co2]
        assert [s["cost_cap_vnd"] for s in stages] == [None, str(cap), str(cap)]


def assert_envelope(body: dict[str, Any], request: dict[str, Any]) -> None:
    """Fields every 200 response has: exact key set, echoes, hashes, budget shape."""
    assert set(body) == RESPONSE_FIELDS
    assert body["contract_version"] == CONTRACT
    assert body["input_schema_version"] == "f5-offline.1"
    for key in (
        "request_id",
        "plan_id",
        "idempotency_key",
        "optimization_mode",
        "objective_params",
        "risk_source",
        "request_sha256",
    ):
        assert body[key] == request[key], key
    assert body["input_sha256"] == jcs_sha256(request["f5_input"])
    assert body["request_sha256"] == request_hash(request)
    # precomputed: f5_input_eff is f5_input, so the two digests are equal
    assert body["effective_input_sha256"] == body["input_sha256"]
    assert body["data_status"] == "synthetic"
    assert re.fullmatch(r"ortools \d[\d.]*; SCIP .+", body["solver_version"])
    assert isinstance(body["diagnostics"], list)
    assert all(set(d) == {"code", "message"} for d in body["diagnostics"])
    for stage in body["stages"]:
        assert stage["solve_status"] in (
            "OPTIMAL",
            "INFEASIBLE",
            "TIMEOUT",
        )  # no FEASIBLE
    assert body["solve_status"] in ("OPTIMAL", "INFEASIBLE", "TIMEOUT")
    budget = body["budget"]
    assert set(budget) == {"total_s", "elapsed_s", "status", "exhausted_at", "timing_s"}
    assert budget["total_s"] == request["time_budget_s"]
    assert budget["status"] in ("WITHIN_BUDGET", "EXCEEDED")
    assert budget["exhausted_at"] in (None, "BEFORE_SOLVE", "DURING_SOLVE")
    assert set(budget["timing_s"]) == {
        "validation",
        "pre_monte_carlo",
        "solve",
        "post_monte_carlo",
    }
    assert (
        budget["timing_s"]["pre_monte_carlo"]
        == budget["timing_s"]["post_monte_carlo"]
        == 0
    )
    assert all(v >= 0 for v in budget["timing_s"].values()) and budget["elapsed_s"] >= 0


def assert_no_plan(body: dict[str, Any], request: dict[str, Any], status: str) -> None:
    """INFEASIBLE / TIMEOUT: HTTP 200, no plan fields, never OPTIMAL."""
    assert_envelope(body, request)
    assert body["solve_status"] == status
    assert body["pipeline_status"] == "NO_PLAN"
    assert body["simulation_status"] == "NOT_APPLICABLE"
    assert (
        body["termination_reason"]
        == {
            "INFEASIBLE": "NO_FEASIBLE_SOLUTION",
            "TIMEOUT": "TIME_LIMIT",
        }[status]
    )
    assert body["failed_stage"] in {s["stage"] for s in body["stages"]}
    assert body["total_cost_vnd"] is None and body["total_kgco2e"] is None
    assert body["assignments"] == [] and body["opened_trips"] == []
    assert body["emission_summary"] is None
    assert body["risk_summary"]["max_assigned_p_bps"] is None
    assert body["risk_summary"]["expected_penalty_vnd"] is None
    assert [s["solve_status"] for s in body["stages"]][-1] == status
