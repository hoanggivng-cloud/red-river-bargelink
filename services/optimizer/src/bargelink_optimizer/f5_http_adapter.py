"""HTTP adapter: planning-optimizer-http.v1 envelope <-> f5-offline.1 solver.

Pure functions only (no FastAPI route, DB or network). The F5 MILP, validator and
f5-offline.1 models are reused unchanged; this module only validates the envelope,
guards synthetic provenance, maps the solver result to the contract response and
re-derives every number independently before anything is published.

PENDING_DECISION items are marked inline and listed in docs/api (TV1-06B report).
"""

import hashlib
import json
import os
import re
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from fractions import Fraction
from typing import Any

import rfc8785
from pydantic import ValidationError

from bargelink_optimizer import milp
from bargelink_optimizer.f5_cli import reject_constant, unique_object
from bargelink_optimizer.f5_models import F5Input, OfflinePlan
from bargelink_optimizer.validator import validate_plan

HTTP_CONTRACT = "planning-optimizer-http.v1"
F5_SCHEMA = "f5-offline.1"
ENV_ALLOW_SYNTHETIC = "OPTIMIZER_ALLOW_SYNTHETIC"  # same switch as F4
ENVELOPE_KEYS = frozenset(
    {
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
    }
)
PROVENANCE_KEYS = frozenset(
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
DIGEST_FIELDS = (
    "input_snapshot_sha256",
    "source_lock_sha256",
    "precheck_evidence_sha256",
)
RESPONSE_KEYS = (
    "contract_version",
    "input_schema_version",
    "request_id",
    "plan_id",
    "idempotency_key",
    "input_sha256",
    "solver_version",
    "solve_status",
    "termination_reason",
    "assignments",
    "opened_trip_costs",
    "metrics",
    "diagnostics",
)
ASSIGNMENT_KEYS = (
    "shipment_id",
    "option",
    "trip_id",
    "assignment_cost_vnd",
    "co2e_kg",
    "miss_probability",
)
ECHO_KEYS = ("request_id", "plan_id", "idempotency_key", "input_sha256")
TERMINATION = {
    "OPTIMAL": "OPTIMALITY_PROVEN",
    "FEASIBLE": "TIME_LIMIT",
    "INFEASIBLE": "NO_FEASIBLE_SOLUTION",
    "TIMEOUT": "TIME_LIMIT",
}
UUID_RE = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
SHA256_RE = re.compile(r"^[a-f0-9]{64}$")
VND_RE = re.compile(r"^(0|[1-9][0-9]*)(/[1-9][0-9]*)?$")
MAX_DETAILS = 20
D12_MARK = "D12 pending"


@dataclass(frozen=True)
class AdapterLimits:
    """PENDING_DECISION (PD-4): defaults are TV1 proposals, not agreed with TV5."""

    max_shipments: int = 120  # AGENTS.md acceptance size
    max_trips: int = 50


@dataclass(frozen=True)
class AdapterPolicy:
    """Synthetic guard. allow_synthetic=None reads OPTIMIZER_ALLOW_SYNTHETIC."""

    allow_synthetic: bool | None = None
    # PENDING_DECISION (PD-3): approval labels accepted for synthetic research.
    allowed_approval_statuses: frozenset[str] = frozenset({"APPROVED_RESEARCH_ONLY"})
    limits: AdapterLimits = field(default_factory=AdapterLimits)

    def synthetic_enabled(self) -> bool:
        if self.allow_synthetic is not None:
            return self.allow_synthetic
        return os.environ.get(ENV_ALLOW_SYNTHETIC) == "true"


class AdapterError(Exception):
    def __init__(
        self,
        status: int,
        code: str,
        message: str,
        *,
        retryable: bool = False,
        details: list[dict[str, str | None]] | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.retryable = retryable
        self.details = (details or [])[:MAX_DETAILS]


@dataclass(frozen=True)
class AdapterResponse:
    status_code: int
    body: dict[str, Any]


def detail(path: str | None, message: str) -> dict[str, str | None]:
    return {"path": path, "message": message}


def bad_envelope(message: str, path: str | None = None) -> AdapterError:
    return AdapterError(
        400, "INVALID_ENVELOPE", message, details=[detail(path, message)]
    )


# ---------------------------------------------------------------- numbers


def vnd_string(value: Fraction) -> str:
    """Contract grammar: non-negative integer or reduced 'numerator/denominator'."""
    if value < 0:
        raise ValueError("negative VND amount")
    return str(value)  # Fraction.__str__ is exactly 'n' or reduced 'n/d'


def probability_string(p_bps: int) -> str:
    """Exact p_bps/10000 as a decimal string with at most 4 fractional digits."""
    whole, frac = divmod(p_bps, 10000)
    return str(whole) if frac == 0 else f"{whole}.{frac:04d}".rstrip("0")


def parse_vnd(value: object) -> Fraction:
    if not isinstance(value, str) or not VND_RE.fullmatch(value):
        raise ValueError("not a canonical VND string")
    parsed = Fraction(value)
    if str(parsed) != value:
        raise ValueError("VND fraction is not reduced")
    return parsed


# ---------------------------------------------------------------- request


def parse_json_body(raw: bytes) -> Any:
    """Strict JSON: UTF-8, no duplicate keys, no NaN/Infinity."""
    try:
        return json.loads(
            raw.decode("utf-8"),
            object_pairs_hook=unique_object,
            parse_constant=reject_constant,
        )
    except (UnicodeDecodeError, ValueError, RecursionError) as error:
        raise bad_envelope("Request body is not strict UTF-8 JSON.") from error


def jcs_sha256(value: Any) -> str:
    """SHA-256 of RFC 8785 canonical UTF-8 bytes."""
    try:
        return hashlib.sha256(rfc8785.dumps(value)).hexdigest()
    except Exception as error:  # library raises its own CanonicalizationError
        raise AdapterError(
            400,
            "INVALID_F5_INPUT",
            "f5_input cannot be canonicalized (RFC 8785).",
            details=[detail("f5_input", "not canonicalizable JSON")],
        ) from error


def validate_envelope(body: object) -> dict[str, Any]:
    if not isinstance(body, dict):
        raise bad_envelope("Request body must be a JSON object.")
    keys = set(body)
    if keys != ENVELOPE_KEYS:
        problems = [
            detail(k, "missing required field") for k in sorted(ENVELOPE_KEYS - keys)
        ] + [detail(k, "unknown field") for k in sorted(keys - ENVELOPE_KEYS)]
        raise AdapterError(
            400,
            "INVALID_ENVELOPE",
            "Request fields do not match planning-optimizer-http.v1.",
            details=problems,
        )
    for key, expected in (
        ("contract_version", HTTP_CONTRACT),
        ("input_schema_version", F5_SCHEMA),
    ):
        if not isinstance(body[key], str):
            raise bad_envelope(f"{key} must be a string.", key)
        if body[key] != expected:
            raise AdapterError(
                400,
                "UNSUPPORTED_SCHEMA_VERSION",
                f"Unsupported {key}.",
                details=[detail(key, f"only {expected} is supported")],
            )
    for key in ("request_id", "plan_id"):
        if not isinstance(body[key], str) or not UUID_RE.fullmatch(body[key]):
            raise bad_envelope(f"{key} must be a UUID.", key)
    if (
        not isinstance(body["idempotency_key"], str)
        or not body["idempotency_key"].strip()
    ):
        raise bad_envelope("idempotency_key must be a non-blank string.")
    if not isinstance(body["input_sha256"], str) or not SHA256_RE.fullmatch(
        body["input_sha256"]
    ):
        raise bad_envelope("input_sha256 must be lowercase hex SHA-256.")
    budget = body["time_budget_s"]
    if type(budget) is not int or not 1 <= budget <= 60:
        raise bad_envelope("time_budget_s must be an integer in [1, 60].")
    if not isinstance(body["objective_mode"], str):
        raise bad_envelope("objective_mode must be a string.", "objective_mode")
    prov = body["provenance"]
    if not isinstance(prov, dict) or set(prov) != PROVENANCE_KEYS:
        raise bad_envelope("provenance fields do not match v1.", "provenance")
    if not all(isinstance(prov[k], str) and prov[k].strip() for k in prov):
        raise bad_envelope("provenance values must be non-blank strings.")
    if not all(SHA256_RE.fullmatch(prov[k]) for k in DIGEST_FIELDS):
        raise bad_envelope("provenance digests must be lowercase SHA-256.")
    if not isinstance(body["f5_input"], dict):
        raise bad_envelope("f5_input must be an object.", "f5_input")
    return body


def check_objective(mode: str) -> None:
    if mode != "cheapest":
        raise AdapterError(
            422,
            "UNSUPPORTED_OBJECTIVE",
            "Only objective_mode 'cheapest' is implemented in v1.",
            details=[detail("objective_mode", "balanced/green are not implemented")],
        )


def check_provenance(envelope: Mapping[str, Any], policy: AdapterPolicy) -> None:
    """Synthetic guard. Digests are references only, never proof of source."""
    prov = envelope["provenance"]
    f5_input = envelope["f5_input"]
    reasons: list[dict[str, str | None]] = []
    if not policy.synthetic_enabled():
        reasons.append(detail(None, f"{ENV_ALLOW_SYNTHETIC}=true is not set"))
    if prov["data_status"] != "synthetic":
        reasons.append(detail("provenance.data_status", "must be synthetic"))
    if prov["approval_status"] not in policy.allowed_approval_statuses:
        reasons.append(detail("provenance.approval_status", "not an allowed label"))
    if f5_input.get("data_status") != "synthetic":
        reasons.append(detail("f5_input.data_status", "must be synthetic"))
    if prov["scenario_id"] != f5_input.get("scenario_id"):
        reasons.append(
            detail("provenance.scenario_id", "must equal f5_input.scenario_id")
        )
    if reasons:
        raise AdapterError(
            422,
            "PROVENANCE_NOT_ALLOWED",
            "Synthetic provenance is not allowed for this request.",
            details=reasons,
        )


def check_limits(f5_input: Mapping[str, Any], limits: AdapterLimits) -> None:
    model = f5_input.get("model")
    if not isinstance(model, dict):
        return  # schema validation reports the shape problem
    for key, cap in (("shipments", limits.max_shipments), ("trips", limits.max_trips)):
        items = model.get(key)
        if isinstance(items, list) and len(items) > cap:
            raise AdapterError(
                422,
                "UNSUPPORTED_F5_FEATURE",
                "f5_input exceeds the supported size.",
                details=[detail(f"f5_input.model.{key}", f"at most {cap} supported")],
            )


def build_f5_input(raw: dict[str, Any], limits: AdapterLimits) -> F5Input:
    check_limits(raw, limits)
    try:
        inp = F5Input.model_validate(raw)
    except ValidationError as error:
        errors = error.errors()
        details = [
            detail(
                "f5_input." + ".".join(str(part) for part in e["loc"]) or None,
                str(e["msg"]),
            )
            for e in errors
        ]
        if errors and all(D12_MARK in str(e["msg"]) for e in errors):
            # PENDING_DECISION D12: odd capacity is outside the current solver
            # sandbox; JSON Schema f5-offline.1 does not forbid it.
            raise AdapterError(
                422,
                "UNSUPPORTED_F5_FEATURE",
                "Odd capacity_teu is not supported until D12 is decided.",
                details=details,
            ) from error
        if any(
            e["loc"] == ("contract_version",) and e["type"] == "literal_error"
            for e in errors
        ):
            raise AdapterError(
                400,
                "UNSUPPORTED_SCHEMA_VERSION",
                "Unsupported f5_input.contract_version.",
                details=details,
            ) from error
        raise AdapterError(
            400,
            "INVALID_F5_INPUT",
            "f5_input failed f5-offline.1 validation.",
            details=details,
        ) from error
    except (ValueError, OverflowError, RecursionError) as error:
        raise AdapterError(
            400, "INVALID_F5_INPUT", "f5_input failed f5-offline.1 validation."
        ) from error
    if inp.model.locks:
        # Mirrors Backend adapter: lock semantics are not confirmed for HTTP v1.
        raise AdapterError(
            422,
            "UNSUPPORTED_F5_FEATURE",
            "Non-empty model.locks are not supported by HTTP v1.",
            details=[detail("f5_input.model.locks", "not supported")],
        )
    return inp


# --------------------------------------------------------------- response


def internal(message: str, *details: dict[str, str | None]) -> AdapterError:
    return AdapterError(
        500,
        "SOLVER_INTERNAL_ERROR",
        message,
        retryable=False,
        details=list(details),
    )


def base_response(
    envelope: Mapping[str, Any], solver_version: str, status: str
) -> dict[str, Any]:
    return {
        "contract_version": HTTP_CONTRACT,
        "input_schema_version": F5_SCHEMA,
        "request_id": envelope["request_id"],
        "plan_id": envelope["plan_id"],
        "idempotency_key": envelope["idempotency_key"],
        "input_sha256": envelope["input_sha256"],
        "solver_version": solver_version,
        "solve_status": status,
        "termination_reason": TERMINATION[status],
        "assignments": [],
        "opened_trip_costs": [],
        "metrics": None,
        "diagnostics": [],
    }


def trip_fixed_cost(inp: F5Input, trip_id: str) -> Fraction:
    record = next(r for r in inp.trip_costs if r.trip == trip_id)
    return Fraction(sum(c.amount_vnd for c in record.components))


def map_solution(
    envelope: Mapping[str, Any], inp: F5Input, result: Mapping[str, Any]
) -> dict[str, Any]:
    """Solver output -> contract response. Never edits assignments or objective."""
    status = result.get("solve_status")
    solver = result.get("solver")
    version = solver.get("version") if isinstance(solver, dict) else None
    if not isinstance(version, str) or not version.strip():
        raise internal("Solver did not report its version.")
    solver_version = f"OR-Tools/{version}"
    if status in ("INFEASIBLE", "TIMEOUT"):
        if result.get("plan") is not None:
            raise internal("Terminal status without a plan carried a plan.")
        return base_response(envelope, solver_version, status)
    if status not in ("OPTIMAL", "FEASIBLE"):
        raise internal("Solver finished with an internal error status.")
    validation = result.get("validator")
    if (
        not isinstance(validation, dict)
        or validation.get("valid") is not True
        or validation.get("violations")
        or result.get("plan") is None
    ):
        raise internal("Solver plan failed independent validation.")
    plan = OfflinePlan.model_validate(result["plan"])
    shipments = {s.id: s for s in inp.model.shipments}
    pairs = {(p.shipment, p.trip): p for p in inp.model.pairs}
    response = base_response(envelope, solver_version, str(status))
    total = Fraction(0)
    co2_total = 0
    used: set[str] = set()
    for a in plan.assignments:
        s = shipments[a.shipment_id]
        if a.option == "ROAD":
            cost = Fraction(s.count * s.truck_vnd_per_container)
            co2, miss = s.truck_kgco2e, None
        else:
            assert a.trip_id is not None
            p = pairs[a.shipment_id, a.trip_id]
            cost = s.count * (
                p.multimodal_vnd_per_container
                + s.penalty_vnd_per_container * Fraction(p.p_bps, 10000)
            )
            co2, miss = p.kgco2e, probability_string(p.p_bps)
            used.add(a.trip_id)
        total += cost
        co2_total += co2
        response["assignments"].append(
            {
                "shipment_id": a.shipment_id,
                "option": a.option,
                "trip_id": a.trip_id,
                "assignment_cost_vnd": vnd_string(cost),
                "co2e_kg": str(co2),
                "miss_probability": miss,
            }
        )
    for trip in inp.model.trips:  # deterministic input order
        if trip.id in used:
            fixed = trip_fixed_cost(inp, trip.id)
            total += fixed
            response["opened_trip_costs"].append(
                {"trip_id": trip.id, "cost_vnd": vnd_string(fixed)}
            )
    # PD-5: the MILP may open a trip that carries nothing. The Backend defines
    # "selected trip" as a trip with a MULTIMODAL assignment, so such a trip is
    # omitted. That is lossless only if its fixed cost is 0; otherwise the
    # response total would differ from the solver objective, so fail closed.
    unused = [t for t in plan.opened_trips if t not in used]
    unused_fixed = sum((trip_fixed_cost(inp, t) for t in unused), Fraction(0))
    if unused_fixed != 0:
        raise internal(
            "Solver opened a trip without shipments and with non-zero fixed cost.",
            detail("plan.opened_trips", "response would not preserve the objective"),
        )
    if total != Fraction(plan.expected_cost_vnd):
        raise internal("Response total does not equal the solver objective.")
    for trip_id in unused:
        response["diagnostics"].append(
            {
                "code": "UNUSED_OPENED_TRIP_ZERO_FIXED_COST",
                "message": f"Trip {trip_id} was opened without shipments; "
                "its fixed cost is 0 and it is omitted from opened_trip_costs.",
            }
        )
    response["metrics"] = {
        "total_cost_vnd": vnd_string(total),
        "total_co2e_kg": str(co2_total),
    }
    return response


def verify_response(
    envelope: Mapping[str, Any], inp: F5Input, response: Mapping[str, Any]
) -> None:
    """Re-derive every published number from input + response only; raise on any
    mismatch so a failed independent check can never become a 200."""
    try:
        check_response(envelope, inp, response)
    except AdapterError:
        raise
    except Exception as error:  # parse/KeyError/TypeError => malformed response
        raise internal("Response failed independent consistency check.") from error


def check_response(
    envelope: Mapping[str, Any], inp: F5Input, response: Mapping[str, Any]
) -> None:
    def require(condition: bool, message: str) -> None:
        if not condition:
            raise internal(f"Response consistency check failed: {message}")

    require(tuple(response) == RESPONSE_KEYS, "exactly the 13 contract keys")
    require(response["contract_version"] == HTTP_CONTRACT, "contract_version")
    require(response["input_schema_version"] == F5_SCHEMA, "input_schema_version")
    for key in ECHO_KEYS:
        require(response[key] == envelope[key], f"{key} echo")
    status = response["solve_status"]
    require(TERMINATION.get(status) == response["termination_reason"], "termination")
    require(isinstance(response["diagnostics"], list), "diagnostics array")
    if status in ("INFEASIBLE", "TIMEOUT"):
        require(
            response["assignments"] == []
            and response["opened_trip_costs"] == []
            and response["metrics"] is None,
            "terminal status carries no plan or metrics",
        )
        return
    shipments = {s.id: s for s in inp.model.shipments}
    trips = {t.id: t for t in inp.model.trips}
    pairs = {(p.shipment, p.trip): p for p in inp.model.pairs}
    rows = response["assignments"]
    require(
        [r["shipment_id"] for r in rows] == [s.id for s in inp.model.shipments],
        "coverage",
    )
    total = Fraction(0)
    co2_total = 0
    load: dict[str, int] = {}
    for row in rows:
        require(tuple(row) == ASSIGNMENT_KEYS, "assignment keys")
        s = shipments[row["shipment_id"]]
        if row["option"] == "ROAD":
            require(row["trip_id"] is None and row["miss_probability"] is None, "ROAD")
            want, co2 = Fraction(s.count * s.truck_vnd_per_container), s.truck_kgco2e
        else:
            require(row["option"] == "MULTIMODAL" and row["trip_id"] in trips, "mode")
            p = pairs[s.id, row["trip_id"]]
            want = Fraction(s.count * p.multimodal_vnd_per_container) + Fraction(
                s.count * s.penalty_vnd_per_container * p.p_bps, 10000
            )
            co2 = p.kgco2e
            require(
                Fraction(row["miss_probability"]) == Fraction(p.p_bps, 10000),
                "miss_probability",
            )
            load[row["trip_id"]] = load.get(row["trip_id"], 0) + s.teu
        require(parse_vnd(row["assignment_cost_vnd"]) == want, "assignment cost")
        require(row["co2e_kg"] == str(co2), "co2e_kg")
        total += want
        co2_total += co2
    opened = response["opened_trip_costs"]
    require([o["trip_id"] for o in opened] == [t for t in trips if t in load], "opened")
    for o in opened:
        require(tuple(o) == ("trip_id", "cost_vnd"), "opened keys")
        fixed = trip_fixed_cost(inp, o["trip_id"])
        require(parse_vnd(o["cost_vnd"]) == fixed, "opened trip cost")
        total += fixed
    for trip_id, teu in load.items():
        require(teu <= trips[trip_id].capacity_teu, "trip capacity")
    require(
        sum(1 for t in load if trips[t].chartered) <= inp.model.max_chartered_trips,
        "max_chartered_trips",
    )
    require(co2_total <= inp.model.emission_cap_kgco2e, "emission cap")
    metrics = response["metrics"]
    require(
        isinstance(metrics, dict)
        and tuple(metrics) == ("total_cost_vnd", "total_co2e_kg"),
        "metrics",
    )
    require(parse_vnd(metrics["total_cost_vnd"]) == total, "total_cost_vnd")
    require(metrics["total_co2e_kg"] == str(co2_total), "total_co2e_kg")
    # Independent R1-R7 + cost accounting (validator never calls a solver).
    derived = OfflinePlan.model_validate(
        {
            "assignments": [
                {
                    "shipment_id": r["shipment_id"],
                    "option": r["option"],
                    "trip_id": r["trip_id"],
                }
                for r in rows
            ],
            "opened_trips": [o["trip_id"] for o in opened],
            "expected_cost_vnd": metrics["total_cost_vnd"],
        }
    )
    verdict = validate_plan(inp, derived)
    require(verdict["valid"] is True and not verdict["violations"], "validator")
    require(Fraction(verdict["expected_cost_vnd"]) == total, "validator cost")


# ---------------------------------------------------------------- errors


def error_response(error: AdapterError, body: object | None = None) -> AdapterResponse:
    """Backend error envelope: 7 keys, correlation echoed as received."""
    source = body if isinstance(body, dict) else {}

    def echo(key: str) -> str | None:
        value = source.get(key)
        return value if isinstance(value, str) else None

    return AdapterResponse(
        error.status,
        {
            "contract_version": HTTP_CONTRACT,
            "request_id": echo("request_id"),
            "plan_id": echo("plan_id"),
            "idempotency_key": echo("idempotency_key"),
            "input_schema_version": echo("input_schema_version"),
            "input_sha256": echo("input_sha256"),
            "error": {
                "code": error.code,
                "message": error.message,
                "retryable": error.retryable,
                "details": error.details,
            },
        },
    )


# ------------------------------------------------------------------ main


def handle_solve(
    body: object,
    *,
    policy: AdapterPolicy | None = None,
    solver: Callable[..., dict[str, Any]] | None = None,
) -> AdapterResponse:
    """Validate -> guard -> map -> solve -> map -> self-verify. Never raises."""
    policy = policy or AdapterPolicy()
    try:
        envelope = validate_envelope(body)
        check_objective(envelope["objective_mode"])
        check_provenance(envelope, policy)
        check_limits(envelope["f5_input"], policy.limits)
        if jcs_sha256(envelope["f5_input"]) != envelope["input_sha256"]:
            raise bad_envelope(
                "input_sha256 does not match RFC 8785 SHA-256 of f5_input.",
                "input_sha256",
            )
        inp = build_f5_input(envelope["f5_input"], policy.limits)
        solve = solver or milp.solve_plan
        try:
            result = solve(inp, time_limit_ms=envelope["time_budget_s"] * 1000)
        except Exception as error:
            raise internal("Solver raised an exception.") from error
        response = map_solution(envelope, inp, result)
        verify_response(envelope, inp, response)
        return AdapterResponse(200, response)
    except AdapterError as error:
        return error_response(error, body)
    except Exception:  # last resort: sanitized, never a stack trace
        return error_response(internal("Unexpected adapter failure."), body)
