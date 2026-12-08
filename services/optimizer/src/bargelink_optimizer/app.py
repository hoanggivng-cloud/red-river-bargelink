"""Internal F5 HTTP adapter. This service is research-only until gated by ops."""

import hashlib
import json
import os
import re
import threading
from pathlib import Path
from uuid import UUID

import rfc8785
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from .breakeven_api import router as breakeven_router
from .f5_input import prepare_problem
from .http_v2 import router as v2_router
from .milp import solve_plan
from .research_base import load_base

app = FastAPI(title="BargeLink optimizer (internal)")
app.include_router(breakeven_router)
app.include_router(v2_router)

HTTP_CONTRACT = "planning-optimizer-http.v1"
F5_SCHEMA = "f5-offline.1"
SCENARIO = "TV1_BASE_CONTROL_APPROVED_20261124"
DECISION = "USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124"
SHA256_RE = re.compile(r"^[a-f0-9]{64}$")
RESEARCH_ROOT = Path(
    os.environ.get("F5_RESEARCH_ROOT", Path(__file__).resolve().parents[4])
).resolve()
try:
    BASE_INPUT, BASE_EXTERNAL, BASE_LOADING, _ = load_base(RESEARCH_ROOT)
    BASE_JCS = rfc8785.dumps(BASE_INPUT)
    BASE_DIGEST = hashlib.sha256(BASE_JCS).hexdigest()
except Exception:
    # The service can start without research artifacts, but must reject solve.
    BASE_INPUT = BASE_EXTERNAL = BASE_LOADING = BASE_JCS = BASE_DIGEST = None


def _positive_env(name, default):
    raw = os.environ.get(name)
    if raw is None:
        return default
    if not raw.isdigit() or int(raw) < 1:
        raise RuntimeError(f"{name} must be a positive integer")
    return int(raw)


MAX_CONCURRENT_SOLVES = _positive_env("F5_MAX_CONCURRENT_SOLVES", 1)
# PROPOSED resource limits (TV1-06H). Values come from the feature-branch proposal
# and are NOT yet confirmed by TV5; the HTTP mapping is body -> 400 INVALID_ENVELOPE,
# size -> 422 UNSUPPORTED_F5_FEATURE (no HTTP 413 outside the contract).
MAX_BODY_BYTES = _positive_env("F5_MAX_BODY_BYTES", 4 * 1024 * 1024)
MAX_SHIPMENTS = _positive_env("F5_MAX_SHIPMENTS", 120)
MAX_TRIPS = _positive_env("F5_MAX_TRIPS", 50)
_admission = threading.BoundedSemaphore(MAX_CONCURRENT_SOLVES)


class _BodyTooLarge(Exception):
    pass


async def _read_bounded_body(request: Request, limit: int) -> bytes:
    """Read the body but stop as soon as it exceeds ``limit`` bytes."""
    declared = request.headers.get("content-length")
    if declared is not None and declared.isdigit() and int(declared) > limit:
        raise _BodyTooLarge
    chunks, total = [], 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > limit:
            raise _BodyTooLarge
        chunks.append(chunk)
    return b"".join(chunks)


def _error(status, code, message, *, retryable=False, request=None):
    body = {
        "contract_version": HTTP_CONTRACT,
        "error": {
            "code": code,
            "message": message,
            "retryable": retryable,
            "details": [],
        },
    }
    if isinstance(request, dict):
        body.update(
            request_id=request.get("request_id"),
            plan_id=request.get("plan_id"),
            idempotency_key=request.get("idempotency_key"),
            input_schema_version=request.get("input_schema_version"),
            input_sha256=request.get("input_sha256"),
        )
    return JSONResponse(body, status_code=status)


def _validate_envelope(value):
    if not isinstance(value, dict):
        raise ValueError("request body must be an object")
    required = {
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
    if set(value) != required:
        raise ValueError("request fields do not match planning-optimizer-http.v1")
    if value["contract_version"] != HTTP_CONTRACT:
        raise LookupError("unsupported HTTP contract version")
    if value["input_schema_version"] != F5_SCHEMA:
        raise LookupError("unsupported F5 input schema version")
    try:
        UUID(value["request_id"])
        UUID(value["plan_id"])
    except (ValueError, TypeError, AttributeError) as error:
        raise ValueError("request_id and plan_id must be UUIDs") from error
    if (
        not isinstance(value["idempotency_key"], str)
        or not value["idempotency_key"].strip()
    ):
        raise ValueError("idempotency_key is required")
    if value["objective_mode"] != "cheapest":
        raise NotImplementedError("only cheapest objective is supported")
    budget = value["time_budget_s"]
    if type(budget) is not int or not 1 <= budget <= 60:
        raise ValueError("time_budget_s must be an integer in [1, 60]")
    provenance = value["provenance"]
    provenance_fields = {
        "data_status",
        "approval_status",
        "scenario_id",
        "decision_id",
        "input_snapshot_sha256",
        "source_lock_sha256",
        "precheck_evidence_sha256",
    }
    if not isinstance(provenance, dict) or set(provenance) != provenance_fields:
        raise ValueError("provenance fields do not match v1")
    if (
        provenance["data_status"] != "synthetic"
        or provenance["approval_status"] != "APPROVED_RESEARCH_ONLY"
        or provenance["scenario_id"] != SCENARIO
        or provenance["decision_id"] != DECISION
    ):
        raise PermissionError(
            "only the approved synthetic BASE CONTROL scenario is enabled"
        )
    if not all(
        isinstance(provenance[k], str) and SHA256_RE.fullmatch(provenance[k])
        for k in (
            "input_snapshot_sha256",
            "source_lock_sha256",
            "precheck_evidence_sha256",
        )
    ):
        raise ValueError("provenance digests must be lowercase SHA-256")
    if not isinstance(value["f5_input"], dict):
        raise ValueError("f5_input must be an object")
    return value


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/internal/v1/f5/solve")
async def solve(request: Request):
    """Run one bounded, synchronous solve for the pinned research scenario."""
    try:
        raw = await _read_bounded_body(request, MAX_BODY_BYTES)
        value = json.loads(raw)
    except _BodyTooLarge:
        return _error(400, "INVALID_ENVELOPE", "Request body exceeds the size limit.")
    except (json.JSONDecodeError, UnicodeDecodeError):
        return _error(400, "INVALID_ENVELOPE", "Request body must be valid JSON.")
    try:
        value = _validate_envelope(value)
    except LookupError as error:
        code = (
            "UNSUPPORTED_SCHEMA_VERSION"
            if "schema" in str(error)
            else "INVALID_ENVELOPE"
        )
        return _error(
            400,
            code,
            str(error),
            request=value if isinstance(value, dict) else None,
        )
    except NotImplementedError as error:
        return _error(422, "UNSUPPORTED_OBJECTIVE", str(error), request=value)
    except PermissionError as error:
        return _error(422, "PROVENANCE_NOT_ALLOWED", str(error), request=value)
    except ValueError as error:
        return _error(
            400,
            "INVALID_ENVELOPE",
            str(error),
            request=value if isinstance(value, dict) else None,
        )

    model = value["f5_input"].get("model")
    for key, cap in (("shipments", MAX_SHIPMENTS), ("trips", MAX_TRIPS)):
        items = model.get(key) if isinstance(model, dict) else None
        if isinstance(items, list) and len(items) > cap:
            return _error(
                422,
                "UNSUPPORTED_F5_FEATURE",
                f"f5_input.model.{key} exceeds the supported size ({cap}).",
                request=value,
            )

    if BASE_INPUT is None:
        return _error(
            503,
            "OPTIMIZER_UNAVAILABLE",
            "Pinned research input package is unavailable.",
            request=value,
        )
    try:
        canonical = rfc8785.dumps(value["f5_input"])
    except (rfc8785.CanonicalizationError, TypeError, ValueError):
        return _error(
            400,
            "INVALID_F5_INPUT",
            "f5_input cannot be canonicalized as RFC 8785 JSON.",
            request=value,
        )
    digest = hashlib.sha256(canonical).hexdigest()
    if (
        not SHA256_RE.fullmatch(str(value["input_sha256"]))
        or digest != value["input_sha256"]
    ):
        return _error(
            400,
            "INVALID_F5_INPUT",
            "input_sha256 does not match canonical f5_input.",
            request=value,
        )
    try:
        prepare_problem(
            value["f5_input"],
            external_checks=BASE_EXTERNAL,
            icd_loading_checks=BASE_LOADING,
            allow_synthetic=True,
        )
    except (ValueError, KeyError, TypeError):
        return _error(
            400,
            "INVALID_F5_INPUT",
            "f5_input or its research prechecks failed validation.",
            request=value,
        )
    if digest != BASE_DIGEST or canonical != BASE_JCS:
        return _error(
            422,
            "UNSUPPORTED_F5_FEATURE",
            "This research service is pinned to the approved BASE CONTROL input.",
            request=value,
        )
    if not _admission.acquire(blocking=False):
        # Admission has not started; this is the only retry-safe server response.
        response = _error(
            503,
            "OPTIMIZER_UNAVAILABLE",
            "Optimizer admission capacity is full.",
            retryable=True,
            request=value,
        )
        response.headers["Retry-After"] = "1"
        return response
    try:
        try:
            from starlette.concurrency import run_in_threadpool

            result = await run_in_threadpool(
                solve_plan,
                value["f5_input"],
                external_checks=BASE_EXTERNAL,
                icd_loading_checks=BASE_LOADING,
                allow_synthetic=True,
                objective_mode=value["objective_mode"],
                time_budget_s=value["time_budget_s"],
            )
        except Exception:
            return _error(
                500,
                "SOLVER_INTERNAL_ERROR",
                "Solver execution failed after admission.",
                request=value,
            )
        if result["solve_status"] == "TIMEOUT":
            assignments, opened, metrics = [], [], None
            termination = "TIME_LIMIT"
        elif result["solve_status"] == "INFEASIBLE":
            assignments, opened, metrics = [], [], None
            termination = "NO_FEASIBLE_SOLUTION"
        elif result["solve_status"] in ("OPTIMAL", "FEASIBLE"):
            assignments = result["assignments"]
            opened = result["opened_trip_costs"]
            metrics = result["metrics"]
            termination = (
                "OPTIMALITY_PROVEN"
                if result["solve_status"] == "OPTIMAL"
                else "TIME_LIMIT"
            )
        else:
            return _error(
                500,
                "SOLVER_INTERNAL_ERROR",
                "Solver returned an unsupported status.",
                request=value,
            )
        body = {
            "contract_version": HTTP_CONTRACT,
            "input_schema_version": F5_SCHEMA,
            "request_id": value["request_id"],
            "plan_id": value["plan_id"],
            "idempotency_key": value["idempotency_key"],
            "input_sha256": digest,
            "solver_version": result["solver_version"],
            "solve_status": result["solve_status"],
            "termination_reason": termination,
            "assignments": assignments,
            "opened_trip_costs": opened,
            "metrics": metrics,
            "diagnostics": result.get("diagnostics", []),
        }
        return JSONResponse(body, status_code=200)
    finally:
        _admission.release()
