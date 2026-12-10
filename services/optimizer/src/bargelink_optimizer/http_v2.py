"""Internal F5 HTTP v2 (``planning-optimizer-http.v2``): ``POST /internal/v2/f5/solve``.

Implements ``docs/api/f5-v2-canonical-contract.md`` (frozen; this module does not change
it) for the first phase only:

* data       the pinned approved BASE CONTROL input, byte-identical (JCS), nothing else;
* modes      ``cheapest`` / ``balanced`` / ``green`` on the ONE F5 MILP core
             (``multiobjective`` -> ``milp.solve_epsilon`` -> ``milp._solve``);
* risk       ``risk_source = precomputed``. A well-formed ``monte_carlo`` request is
             validated and then refused: the approved time-model registry is empty
             (contract section 10), so it ends in ``422 PROVENANCE_NOT_ALLOWED``;
* CO2e       Mode A (per lot); no Mode B, no Pareto over HTTP.

Nothing here touches the MILP, the validator, the F5 input facade, ``solve_plan`` or the
HTTP v1 handler: v1 keeps its own route, envelope and tests. v2 only shares v1's
admission semaphore, body-size reader, pinned BASE package and resource limits (through
``bargelink_optimizer.app``), so both versions obey the same ``F5_*`` settings.

One budget: ``time_budget_s`` (1..60) starts when the request is received, covers input
checks and every epsilon-constraint stage, and each stage gets only the whole seconds
left (``multiobjective._solve_mode`` with this request's ``started``/``deadline``).

The response is not trusted just because the solver said so: the final plan is
re-checked with the independent validator (R1-R6, the epsilon / cost cap actually
applied, exact totals) on the response's own fields; any violation is a ``500``.

Interpretations where the contract leaves a gap (all fail closed, none loosen it):

* duplicate JSON object keys and ``NaN``/``Infinity`` are ``400 INVALID_ENVELOPE``: the
  hashes are over the parsed value, so a body that parses ambiguously is not accepted;
* UUIDs must be in the canonical 8-4-4-4-12 form;
* when the request body cannot be canonicalised (RFC 8785) the code is
  ``INVALID_F5_INPUT`` if ``f5_input`` is the cause ("JCS error", section 9) and
  ``INVALID_ENVELOPE`` otherwise;
* section 5 step 2 lists provenance *structure/digests* (400) before provenance *values*
  (422); that written order is used.
"""

import functools
import hashlib
import json
import re
from dataclasses import dataclass, field
from fractions import Fraction
from time import monotonic
from typing import Any

import rfc8785
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

from . import multiobjective
from .f5_input import prepare_problem
from .simulation import SEASONS, validate_time_model
from .validator import validate_plan

HTTP_CONTRACT = "planning-optimizer-http.v2"
F5_SCHEMA = "f5-offline.1"
ROUTE = "/internal/v2/f5/solve"
MODES = multiobjective.MODES
# A valid mode can be switched off per environment (-> 422 UNSUPPORTED_OBJECTIVE); in
# the first phase all three are on.
ENABLED_MODES: frozenset[str] = frozenset(MODES)
RISK_SOURCES = ("precomputed", "monte_carlo")
PARAM_KEYS = {
    "cheapest": (),
    "balanced": ("epsilon_kgco2e",),
    "green": ("delta_vnd",),
}
PRE_SAMPLES, POST_SAMPLES = 1000, 10000  # fixed by the contract (section 3)
SAFE_INT_MAX = 2**53 - 1  # RFC 8785 integer domain
# Approved time-model digests (section 10). EMPTY: DATA-19A is PARTIAL, so every
# ``monte_carlo`` request is refused. Opening it is a separate decision.
APPROVED_TIME_MODEL_SHA256: frozenset[str] = frozenset()
SCENARIO = "TV1_BASE_CONTROL_APPROVED_20261124"
DECISION = "USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124"
HASH_EXCLUDED_KEYS = ("request_id", "request_sha256")
ENVELOPE_FIELDS = frozenset(
    {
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
)
PROVENANCE_FIELDS = frozenset(
    {
        "data_status",
        "approval_status",
        "scenario_id",
        "decision_id",
        "input_snapshot_sha256",
        "source_lock_sha256",
        "precheck_evidence_sha256",
    }
)
PROVENANCE_DIGESTS = (
    "input_snapshot_sha256",
    "source_lock_sha256",
    "precheck_evidence_sha256",
)
RISK_FIELDS = frozenset(
    {"time_model", "time_model_sha256", "season", "pre_samples", "post_samples"}
)
SHA256_RE = re.compile(r"^[a-f0-9]{64}$")
UUID_RE = re.compile(r"^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$")
TERMINATION = {
    "OPTIMAL": "OPTIMALITY_PROVEN",
    "INFEASIBLE": "NO_FEASIBLE_SOLUTION",
    "TIMEOUT": "TIME_LIMIT",
}
ECHO_MAX_CHARS = 256

INVALID_ENVELOPE = "INVALID_ENVELOPE"
INVALID_F5_INPUT = "INVALID_F5_INPUT"
INVALID_TIME_MODEL = "INVALID_TIME_MODEL"
PROVENANCE_NOT_ALLOWED = "PROVENANCE_NOT_ALLOWED"
UNSUPPORTED_F5_FEATURE = "UNSUPPORTED_F5_FEATURE"
SOLVER_INTERNAL_ERROR = "SOLVER_INTERNAL_ERROR"

# The one place that runs the objective mode; tests replace it to force a fault.
run_mode = multiobjective._solve_mode


def _service() -> Any:
    """The v1 module (state shared with v2). Imported lazily: it imports this router."""
    from . import app

    return app


class Reject(Exception):
    """An error response of the contract's error envelope (section 9)."""

    def __init__(
        self,
        status: int,
        code: str,
        message: str,
        *,
        retryable: bool = False,
        headers: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.retryable = retryable
        self.headers = headers or {}


@dataclass(frozen=True)
class Reply:
    status: int
    body: dict[str, Any]
    headers: dict[str, str] = field(default_factory=dict)


# ------------------------------------------------------------- hashes (section 3.1)
def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def input_sha256(f5_input: Any) -> str:
    """``H(JCS(f5_input))``."""
    return _sha256(rfc8785.dumps(f5_input))


def request_sha256(body: dict[str, Any]) -> str:
    """``H(JCS(R'))``; ``R'`` is the body with the keys ``request_id`` and
    ``request_sha256`` deleted (not nulled)."""
    kept = {k: v for k, v in body.items() if k not in HASH_EXCLUDED_KEYS}
    return _sha256(rfc8785.dumps(kept))


def effective_input(f5_input: dict[str, Any], risk_source: str) -> dict[str, Any]:
    """``f5_input_eff``: the input the optimizer actually used.

    ``precomputed``: the received ``f5_input`` unchanged, so its digest equals
    ``input_sha256``. The ``monte_carlo`` form (``pairs[].p_bps`` from ``pre_risk``)
    belongs to the phase that opens that source and is not reachable now.
    """
    if risk_source != "precomputed":
        raise NotImplementedError("monte_carlo effective input is not enabled")
    return f5_input


def _is_hex64(value: Any) -> bool:
    return isinstance(value, str) and SHA256_RE.fullmatch(value) is not None


# ------------------------------------------------------------------ step 1: body
def _no_duplicate_keys(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for key, item in pairs:
        if key in out:
            raise ValueError("duplicate object key")
        out[key] = item
    return out


def _reject_constant(name: str) -> Any:
    raise ValueError(f"{name} is not valid JSON")


def parse_body(raw: bytes) -> Any:
    try:
        return json.loads(
            raw, object_pairs_hook=_no_duplicate_keys, parse_constant=_reject_constant
        )
    except (ValueError, RecursionError) as error:  # includes decode errors
        raise Reject(
            400, INVALID_ENVELOPE, "Request body must be valid JSON."
        ) from error


# ------------------------------------------------------------------ step 2: envelope
def _bad(message: str) -> Reject:
    return Reject(400, INVALID_ENVELOPE, message)


def _check_uuid(value: Any, name: str) -> None:
    if not (isinstance(value, str) and UUID_RE.fullmatch(value)):
        raise _bad(f"{name} must be a UUID")


def _check_params(mode: str, params: Any) -> None:
    keys = PARAM_KEYS[mode]
    if not isinstance(params, dict) or set(params) != set(keys):
        raise _bad(f"objective_params for {mode} must be exactly {list(keys)}")
    for key in keys:
        number = params[key]
        if type(number) is not int or not 0 <= number <= SAFE_INT_MAX:
            raise _bad(f"objective_params.{key} must be an integer in 0..2^53-1")


def _check_risk(source: Any, risk: Any) -> None:
    if source not in RISK_SOURCES:
        raise _bad("risk_source must be precomputed or monte_carlo")
    if source == "precomputed":
        if risk is not None:
            raise _bad("risk must be null when risk_source is precomputed")
        return
    if not isinstance(risk, dict) or set(risk) != RISK_FIELDS:
        raise _bad("risk fields do not match planning-optimizer-http.v2")
    if (
        type(risk["pre_samples"]) is not int
        or type(risk["post_samples"]) is not int
        or risk["pre_samples"] != PRE_SAMPLES
        or risk["post_samples"] != POST_SAMPLES
    ):
        raise _bad(f"pre_samples/post_samples must be {PRE_SAMPLES}/{POST_SAMPLES}")


def _check_provenance(provenance: Any) -> None:
    if not isinstance(provenance, dict) or set(provenance) != PROVENANCE_FIELDS:
        raise _bad("provenance fields do not match v2")
    if not all(_is_hex64(provenance[key]) for key in PROVENANCE_DIGESTS):
        raise _bad("provenance digests must be lowercase SHA-256")
    if (
        provenance["data_status"] != "synthetic"
        or provenance["approval_status"] != "APPROVED_RESEARCH_ONLY"
        or provenance["scenario_id"] != SCENARIO
        or provenance["decision_id"] != DECISION
    ):
        raise Reject(
            422,
            PROVENANCE_NOT_ALLOWED,
            "only the approved synthetic BASE CONTROL scenario is enabled",
        )


def validate_envelope(value: Any) -> None:
    """Section 5 step 2. The first failing check decides the code."""
    if not isinstance(value, dict):
        raise _bad("request body must be an object")
    if set(value) != ENVELOPE_FIELDS:
        raise _bad("request fields do not match planning-optimizer-http.v2")
    if value["contract_version"] != HTTP_CONTRACT:
        raise _bad("unsupported HTTP contract version")
    if value["input_schema_version"] != F5_SCHEMA:
        raise Reject(
            400, "UNSUPPORTED_SCHEMA_VERSION", "unsupported F5 input schema version"
        )
    _check_uuid(value["request_id"], "request_id")
    _check_uuid(value["plan_id"], "plan_id")
    key = value["idempotency_key"]
    if not isinstance(key, str) or not key.strip():
        raise _bad("idempotency_key is required")
    mode = value["optimization_mode"]
    if not isinstance(mode, str) or mode not in MODES:
        raise _bad("optimization_mode must be cheapest, balanced or green")
    if mode not in ENABLED_MODES:
        raise Reject(
            422, "UNSUPPORTED_OBJECTIVE", f"optimization_mode {mode} is disabled"
        )
    _check_params(mode, value["objective_params"])
    _check_risk(value["risk_source"], value["risk"])
    budget = value["time_budget_s"]
    if type(budget) is not int or not 1 <= budget <= 60:
        raise _bad("time_budget_s must be an integer in [1, 60]")
    _check_provenance(value["provenance"])
    if not isinstance(value["f5_input"], dict):
        raise _bad("f5_input must be an object")


# ------------------------------------------------------------- step 3: request hash
def check_request_hash(value: dict[str, Any]) -> None:
    try:
        actual = request_sha256(value)
    except (ValueError, TypeError, RecursionError) as error:
        # Nothing to compare with: say which part cannot be canonicalised.
        try:
            rfc8785.dumps(value["f5_input"])
        except (ValueError, TypeError, RecursionError):
            raise Reject(
                400,
                INVALID_F5_INPUT,
                "f5_input cannot be canonicalized as RFC 8785 JSON.",
            ) from error
        raise _bad("request body cannot be canonicalized as RFC 8785 JSON.") from error
    if not _is_hex64(value["request_sha256"]) or value["request_sha256"] != actual:
        raise _bad("request_sha256 does not match the canonical request body.")


# ------------------------------------------------------------------ step 4: size, locks
def check_size_and_locks(f5_input: dict[str, Any]) -> None:
    service = _service()
    model = f5_input.get("model")
    for key, cap in (
        ("shipments", service.MAX_SHIPMENTS),
        ("trips", service.MAX_TRIPS),
    ):
        items = model.get(key) if isinstance(model, dict) else None
        if isinstance(items, list) and len(items) > cap:
            raise Reject(
                422,
                UNSUPPORTED_F5_FEATURE,
                f"f5_input.model.{key} exceeds the supported size ({cap}).",
            )
    locks = model.get("locks") if isinstance(model, dict) else None
    if isinstance(locks, list) and locks:
        raise Reject(
            422,
            UNSUPPORTED_F5_FEATURE,
            "f5_input.model.locks must be empty or absent in v2.",
        )


# ------------------------------------------------------------------ steps 5-8: input
def check_f5_input(value: dict[str, Any]) -> Any:
    """Pinned package, digest, schema/prechecks, BASE identity; returns the problem."""
    service = _service()
    if service.BASE_INPUT is None:
        raise Reject(
            503,
            "OPTIMIZER_UNAVAILABLE",
            "Pinned research input package is unavailable.",
        )
    f5_input = value["f5_input"]
    try:
        canonical = rfc8785.dumps(f5_input)
    except (ValueError, TypeError, RecursionError) as error:
        raise Reject(
            400, INVALID_F5_INPUT, "f5_input cannot be canonicalized as RFC 8785 JSON."
        ) from error
    digest = _sha256(canonical)
    if not _is_hex64(value["input_sha256"]) or digest != value["input_sha256"]:
        raise Reject(
            400, INVALID_F5_INPUT, "input_sha256 does not match canonical f5_input."
        )
    try:
        problem = prepare_problem(
            f5_input,
            external_checks=service.BASE_EXTERNAL,
            icd_loading_checks=service.BASE_LOADING,
            allow_synthetic=True,
        )
    except (ValueError, KeyError, TypeError, AttributeError, IndexError) as error:
        raise Reject(
            400,
            INVALID_F5_INPUT,
            "f5_input or its research prechecks failed validation.",
        ) from error
    if digest != service.BASE_DIGEST or canonical != service.BASE_JCS:
        raise Reject(
            422,
            UNSUPPORTED_F5_FEATURE,
            "This research service is pinned to the approved BASE CONTROL input.",
        )
    return problem


# ------------------------------------------------------------------ step 9: time model
def check_monte_carlo(risk: dict[str, Any]) -> None:
    """Validate a ``monte_carlo`` ``risk`` object, then refuse it (registry empty)."""
    digest, season = risk["time_model_sha256"], risk["season"]
    if not _is_hex64(digest):
        raise Reject(400, INVALID_TIME_MODEL, "time_model_sha256 must be SHA-256 hex.")
    if not isinstance(season, str) or season not in SEASONS:
        raise Reject(400, INVALID_TIME_MODEL, f"season must be one of {list(SEASONS)}.")
    try:
        _, actual = validate_time_model(risk["time_model"], allow_synthetic=True)
    except (ValueError, TypeError, KeyError, AttributeError, RecursionError) as error:
        raise Reject(
            400, INVALID_TIME_MODEL, "time_model failed mc-time-model.v1 validation."
        ) from error
    if actual != digest:
        raise Reject(
            400,
            INVALID_TIME_MODEL,
            "time_model_sha256 does not match canonical time_model.",
        )
    if digest not in APPROVED_TIME_MODEL_SHA256:
        raise Reject(
            422,
            PROVENANCE_NOT_ALLOWED,
            "time_model is not in the approved registry; monte_carlo is disabled.",
        )
    # Reaching here means the registry was opened without the Monte Carlo pipeline.
    raise Reject(
        500, SOLVER_INTERNAL_ERROR, "monte_carlo pipeline is not enabled in this build."
    )


# ------------------------------------------------------------- response (section 4)
@functools.cache
def solver_version() -> str:
    """Same text as ``milp``'s ``solver_version``; needed when no solve produced one."""
    import ortools
    from ortools.linear_solver import pywraplp

    solver = pywraplp.Solver.CreateSolver("SCIP")
    if solver is None:
        raise RuntimeError("SCIP MIP backend unavailable; no fallback or mock solver")
    return f"ortools {ortools.__version__}; {solver.SolverVersion()}"


def _stage_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Contract stage rows. An unproven incumbent (``FEASIBLE``) is a ``TIMEOUT``."""
    out = []
    for row in rows:
        raw = row["solve_status"]
        if raw not in ("OPTIMAL", "INFEASIBLE", "TIMEOUT", "FEASIBLE"):
            raise Reject(500, SOLVER_INTERNAL_ERROR, "Solver stage failed.")
        out.append(
            {
                "stage": row["stage"],
                "role": row["role"],
                "minimize": row["minimize"],
                "emission_cap_kgco2e": row["emission_cap_kgco2e"],
                "cost_cap_vnd": row["cost_cap_vnd"],
                "solve_status": "TIMEOUT" if raw == "FEASIBLE" else raw,
                "solver_invoked": row["solver_invoked"],
                "time_budget_s": row.get("time_budget_s"),
            }
        )
    return out


def _exhausted_at(status: str, stages: list[dict[str, Any]]) -> str | None:
    """Where the budget cut the pipeline short; None when it cut nothing."""
    if status != "TIMEOUT":
        return None
    first = stages[0]
    if first["solve_status"] == "TIMEOUT" and not first["solver_invoked"]:
        return "BEFORE_SOLVE"
    return "DURING_SOLVE"


def _diagnostics(status: str, failed_stage: str | None) -> list[dict[str, str]]:
    if status == "INFEASIBLE":
        return [
            {
                "code": "STAGE_INFEASIBLE",
                "message": (
                    f"stage {failed_stage} has no solution under R1-R6 and the stated "
                    "cap; no constraint was relaxed"
                ),
            }
        ]
    if status == "TIMEOUT":
        return [
            {
                "code": "STAGE_TIME_LIMIT",
                "message": (
                    f"the time budget ran out at stage {failed_stage}; "
                    "no unproven plan is returned"
                ),
            }
        ]
    return []


def _verify_plan(
    problem: Any, body: dict[str, Any], constraints: dict[str, Any]
) -> None:
    """Independent check of the response's own fields: R1-R6, caps applied, totals."""
    cost_cap = constraints["cost_cap_applied_vnd"]
    verdict = validate_plan(
        problem,
        {
            "assignments": body["assignments"],
            "opened_trip_costs": body["opened_trips"],
            "metrics": {
                "total_cost_vnd": body["total_cost_vnd"],
                "total_co2e_kg": body["total_kgco2e"],
            },
        },
        emission_cap_kgco2e=constraints["emission_cap_applied_kgco2e"],
        cost_cap_vnd=None if cost_cap is None else Fraction(cost_cap),
    )
    if verdict["violations"]:
        raise Reject(
            500, SOLVER_INTERNAL_ERROR, "Solver result failed independent validation."
        )


def build_response(
    value: dict[str, Any],
    problem: Any,
    result: dict[str, Any],
    *,
    started: float,
    solving_from: float,
) -> dict[str, Any]:
    """The v2 ``200`` body from a mode result. ``SOLVER_ERROR`` raises (-> ``500``)."""
    status = str(result["status"])
    if status not in TERMINATION:  # SOLVER_ERROR or anything unknown
        raise Reject(500, SOLVER_INTERNAL_ERROR, "Solver execution failed.")
    optimal = status == "OPTIMAL"
    plan, summary = result["plan"], result["summary"]
    if optimal != (plan is not None and summary is not None):
        raise Reject(500, SOLVER_INTERNAL_ERROR, "Solver result is inconsistent.")
    f5_input = value["f5_input"]
    stages = _stage_rows(result["stages"])
    applied = result["constraints"]
    constraints = {
        "payload_emission_cap_kgco2e": applied["payload_emission_cap_kgco2e"],
        "payload_emission_cap_applied": False,
        "emission_cap_applied_kgco2e": applied["emission_cap_applied_kgco2e"],
        "cost_cap_applied_vnd": applied["cost_cap_applied_vnd"],
        "c_min_vnd": result["reference"].get("c_min_vnd"),
    }
    failed = result["failed_stage"]
    emissions = None if not optimal else summary["emissions"]
    audit = result["emission_data"]
    body: dict[str, Any] = {
        "contract_version": HTTP_CONTRACT,
        "input_schema_version": F5_SCHEMA,
        "request_id": value["request_id"],
        "plan_id": value["plan_id"],
        "idempotency_key": value["idempotency_key"],
        "input_sha256": input_sha256(f5_input),
        "request_sha256": request_sha256(value),
        "effective_input_sha256": input_sha256(
            effective_input(f5_input, value["risk_source"])
        ),
        "optimization_mode": value["optimization_mode"],
        "objective_params": value["objective_params"],
        "risk_source": value["risk_source"],
        "solve_status": status,
        "simulation_status": "NOT_APPLICABLE",
        "pipeline_status": "COMPLETE" if optimal else "NO_PLAN",
        "termination_reason": TERMINATION[status],
        "failed_stage": failed,
        "stages": stages,
        "constraints": constraints,
        "total_cost_vnd": plan["metrics"]["total_cost_vnd"] if optimal else None,
        "total_kgco2e": plan["metrics"]["total_co2e_kg"] if optimal else None,
        "assignments": (
            [
                {
                    "shipment_id": row["shipment_id"],
                    "option": row["option"],
                    "trip_id": row["trip_id"],
                    "assignment_cost_vnd": row["assignment_cost_vnd"],
                    "co2e_kg": row["co2e_kg"],
                    "miss_probability": row["miss_probability"],
                }
                for row in plan["assignments"]
            ]
            if optimal
            else []
        ),
        "opened_trips": (
            [
                {"trip_id": row["trip_id"], "cost_vnd": row["cost_vnd"]}
                for row in plan["opened_trip_costs"]
            ]
            if optimal
            else []
        ),
        "risk_summary": {
            "risk_source": value["risk_source"],
            "beta_bps": f5_input["model"]["beta_bps"],
            "max_assigned_p_bps": summary["max_assigned_p_bps"] if optimal else None,
            "expected_penalty_vnd": summary["expected_penalty_vnd"]
            if optimal
            else None,
            "pre_risk": None,
            "post_evaluation": None,
        },
        "emission_summary": (
            None
            if emissions is None
            else {
                "unit": emissions["unit"],
                "scope": emissions["scope"],
                "road_kgco2e": emissions["road_kgco2e"],
                "barge_kgco2e": emissions["barge_kgco2e"],
                "road_teu": emissions["road_teu"],
                "barge_teu": emissions["barge_teu"],
                "road_lots": emissions["road_lots"],
                "barge_lots": emissions["barge_lots"],
                "kgco2e_per_teu": emissions["kgco2e_per_teu"],
                "zero_truck_kgco2e_shipments": audit["zero_truck_kgco2e_shipments"],
                "zero_pair_kgco2e": audit["zero_pair_kgco2e"],
                "provenance": {
                    key: audit["provenance"][key]
                    for key in ("data_status", "model_status", "reason")
                },
                "zero_rule_status": audit["zero_rule_status"],
            }
        ),
        "data_status": result["data_status"],
        "solver_version": plan["solver_version"] if optimal else solver_version(),
        "diagnostics": _diagnostics(status, failed),
    }
    if optimal:
        _verify_plan(problem, body, constraints)
    elapsed = monotonic() - started
    total = value["time_budget_s"]
    body["budget"] = {
        "total_s": total,
        "elapsed_s": elapsed,
        "status": "WITHIN_BUDGET" if elapsed <= total else "EXCEEDED",
        "exhausted_at": _exhausted_at(status, stages),
        "timing_s": {
            "validation": (solving_from - started) + result["budget"]["validation_s"],
            "pre_monte_carlo": 0,
            "solve": result["budget"]["solver_stages_s"],
            "post_monte_carlo": 0,
        },
    }
    return body


def solve(value: dict[str, Any], problem: Any, started: float) -> Reply:
    service = _service()
    budget = value["time_budget_s"]
    params = value["objective_params"]
    solving_from = monotonic()
    try:
        result = run_mode(
            value["f5_input"],
            external_checks=service.BASE_EXTERNAL,
            icd_loading_checks=service.BASE_LOADING,
            mode=value["optimization_mode"],
            allow_synthetic=True,
            delta_vnd=params.get("delta_vnd"),
            epsilon_kgco2e=params.get("epsilon_kgco2e"),
            started=started,
            deadline=started + budget,
        )
    except Exception as error:
        raise Reject(
            500, SOLVER_INTERNAL_ERROR, "Solver execution failed after admission."
        ) from error
    body = build_response(
        value, problem, result, started=started, solving_from=solving_from
    )
    return Reply(200, body)


# ------------------------------------------------------------------ errors and pipeline
def _echo(value: Any) -> str | None:
    """A request field echoed in an error: only a short, encodable string."""
    if not isinstance(value, str) or len(value) > ECHO_MAX_CHARS:
        return None
    try:
        value.encode("utf-8")
    except UnicodeEncodeError:
        return None
    return value


def error_reply(rejected: Reject, request: Any) -> Reply:
    """Error envelope: v1's plus ``request_sha256`` (the received hex64, else null)."""
    body: dict[str, Any] = {
        "contract_version": HTTP_CONTRACT,
        "error": {
            "code": rejected.code,
            "message": rejected.message,
            "retryable": rejected.retryable,
            "details": [],
        },
    }
    if isinstance(request, dict):
        sha = request.get("request_sha256")
        body.update(
            request_id=_echo(request.get("request_id")),
            plan_id=_echo(request.get("plan_id")),
            idempotency_key=_echo(request.get("idempotency_key")),
            input_schema_version=_echo(request.get("input_schema_version")),
            input_sha256=_echo(request.get("input_sha256")),
            request_sha256=sha if _is_hex64(sha) else None,
        )
    return Reply(rejected.status, body, rejected.headers)


def process(raw: bytes, started: float) -> Reply:
    """Run section 5 end to end on a received body; never raises."""
    value: Any = None
    try:
        value = parse_body(raw)  # step 1
        validate_envelope(value)  # step 2
        check_request_hash(value)  # step 3
        check_size_and_locks(value["f5_input"])  # step 4
        problem = check_f5_input(value)  # steps 5-8
        if value["risk_source"] == "monte_carlo":  # step 9
            check_monte_carlo(value["risk"])
        service = _service()
        if not service._admission.acquire(blocking=False):  # step 10
            raise Reject(
                429,
                "OPTIMIZER_BUSY",
                "Optimizer admission capacity is full.",
                retryable=True,
                headers={"Retry-After": "1"},
            )
        try:
            return solve(value, problem, started)  # step 11
        finally:
            service._admission.release()
    except Reject as rejected:
        return error_reply(rejected, value)
    except Exception:  # never leak a stack trace or a non-contract body
        return error_reply(
            Reject(500, SOLVER_INTERNAL_ERROR, "Optimizer failed unexpectedly."), value
        )


router = APIRouter()


@router.post(ROUTE)
async def solve_v2(request: Request) -> JSONResponse:
    """One bounded, synchronous v2 solve for the pinned research scenario."""
    started = monotonic()  # the single time budget starts when the request arrives
    service = _service()
    try:
        raw = await service._read_bounded_body(request, service.MAX_BODY_BYTES)
    except service._BodyTooLarge:
        reply = error_reply(
            Reject(400, INVALID_ENVELOPE, "Request body exceeds the size limit."), None
        )
    else:
        reply = await run_in_threadpool(process, raw, started)
    return JSONResponse(reply.body, status_code=reply.status, headers=reply.headers)
