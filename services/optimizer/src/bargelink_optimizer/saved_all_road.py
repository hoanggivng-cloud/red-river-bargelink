"""Read-only evaluation of ALL_ROAD against a saved F5 snapshot; never solve MILP."""

import hashlib
import os
from pathlib import Path
from typing import Literal

import rfc8785
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from .f5_input import prepare_problem
from .gross_admission import CONSERVATIVE, PROPOSED, policy_context
from .research_cost_alignment import MODEL_ID, comparison
from .validator import validate_plan

router = APIRouter()
VERSION = "saved-all-road.v1"
MODULES = (
    "saved_all_road.py",
    "research_cost_alignment.py",
    "f5_input.py",
    "validator.py",
    "gross_admission.py",
)


def implementation_sha256():
    return hashlib.sha256(
        rfc8785.dumps(
            {
                name: hashlib.sha256(
                    Path(__file__).with_name(name).read_bytes()
                ).hexdigest()
                for name in MODULES
            }
        )
    ).hexdigest()


class SavedAllRoadRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    plan_id: str
    snapshot_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    context_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    calculator_version: Literal["saved-all-road.v1"]
    evidence: dict


def evaluate_saved(request: SavedAllRoadRequest):
    evidence = request.evidence
    if hashlib.sha256(rfc8785.dumps(evidence)).hexdigest() != request.context_sha256:
        raise ValueError("Saved comparison context hash mismatch")
    payload = evidence["f5_input"]
    if hashlib.sha256(rfc8785.dumps(payload)).hexdigest() != evidence["input_sha256"]:
        raise ValueError("Saved F5 input hash mismatch")
    if evidence["cost_model_id"] not in ("LEGACY", MODEL_ID):
        raise ValueError("Unsupported saved cost model; prices are not inferred")
    policy = evidence["admission_policy"]
    if policy not in (CONSERVATIVE, PROPOSED) or (
        policy == PROPOSED and evidence["cost_model_id"] != MODEL_ID
    ):
        raise ValueError("Unsupported saved admission policy")
    result = evidence["milp_result"]
    epsilon = result["parameters"]["epsilon_kgco2e"]
    cap = result["reference"].get("cost_cap_vnd")
    with policy_context(policy):
        problem = prepare_problem(
            payload,
            evidence["external_checks"],
            evidence["icd_loading_checks"],
            allow_synthetic=True,
        )
        if result["plan"] is not None:
            verified = validate_plan(
                problem, result["plan"], emission_cap_kgco2e=epsilon, cost_cap_vnd=cap
            )
            if verified["violations"]:
                raise ValueError(
                    "Stored MILP no longer matches saved input: "
                    + "; ".join(verified["violations"])
                )
        # Reuse exactly the existing ALL_ROAD cost calculation and R1-R7 validator.
        reference = comparison(payload, problem, result, epsilon)
    reference["cost_model_id"] = evidence["cost_model_id"]
    reference["status"] = "SAVED_PLAN_REFERENCE"
    return {
        "plan_id": request.plan_id,
        "snapshot_sha256": request.snapshot_sha256,
        "context_sha256": request.context_sha256,
        "input_sha256": evidence["input_sha256"],
        "calculator_version": VERSION,
        "implementation_sha256": implementation_sha256(),
        "comparison": reference,
    }


@router.post("/internal/v1/research-planning/all-road")
async def saved_all_road(request: SavedAllRoadRequest):
    if os.environ.get("RESEARCH_PLANNING_ENABLED") != "true":
        raise HTTPException(403, "Research planning is disabled")
    from . import app as service

    if not service._admission.acquire(blocking=False):
        raise HTTPException(429, "Optimizer busy")
    try:
        return await run_in_threadpool(evaluate_saved, request)
    except (ValueError, KeyError, TypeError) as error:
        raise HTTPException(422, str(error)) from error
    finally:
        service._admission.release()
