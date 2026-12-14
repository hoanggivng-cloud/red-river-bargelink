"""Explicitly gated research planning; immutable Hybrid registry, selected lots.

Does not extend the frozen BASE v1/v2 adapters or admit arbitrary client inputs.
"""

import hashlib
import json
import os
from copy import deepcopy
from pathlib import Path
from typing import Literal

import rfc8785
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from . import hybrid_research, multiobjective, research_cost_alignment
from .f5_input import prepare_problem
from .gross_admission import PROPOSED, effective_policy, gross_report, research_policy
from .validator import validate_plan

router = APIRouter()
CONTRACT = "research-planning.v1"


class SolveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    scenario_id: str
    shipment_ids: list[str] = Field(min_length=1, max_length=120)
    mode: Literal["cheapest", "balanced", "green"]
    epsilon_kgco2e: int | None = Field(default=None, ge=0)
    delta_vnd: int | None = Field(default=None, ge=0)
    beta_bps: int = Field(ge=0, le=10000)
    input_sha256: str = Field(pattern=r"^[a-f0-9]{64}$")
    cost_model_id: Literal["tlc-alignment-experimental-v1-2026-12-14"] | None = None
    cost_variant: (
        Literal[
            "BASE",
            "BUNDLED_LIFTS",
            "ROAD_TERMINAL_BUNDLED",
            "STORAGE_DOUBLE",
            "TOLLS_SEPARATE",
            "FX_LOW",
            "FX_HIGH",
            "CHARTER_LOW",
            "CHARTER_HIGH",
        ]
        | None
    ) = None


def prepare_selection(root: Path, request: SolveRequest):
    files = hybrid_research.load_scenario(root, request.scenario_id)
    # Reject the whole source scenario if its producer evidence is inadmissible;
    # a subset must not be used to bypass missing/invalid source prechecks.
    original = files["f5_input.json"]
    checks = files["tv1_prechecks.json"]
    prepare_problem(
        original,
        checks["external_checks"],
        checks["icd_loading_checks"],
        allow_synthetic=True,
    )
    selected = set(request.shipment_ids)
    if len(selected) != len(request.shipment_ids) or not selected <= {
        row["id"] for row in original["model"]["shipments"]
    }:
        raise ValueError("Unknown, duplicate or foreign scenario shipment")
    if (request.mode == "balanced") != (request.epsilon_kgco2e is not None):
        raise ValueError("Only balanced requires epsilon_kgco2e")
    if (request.mode == "green") != (request.delta_vnd is not None):
        raise ValueError("Only green requires delta_vnd")
    if request.cost_variant is not None and request.cost_model_id is None:
        raise ValueError("Cost variant requires experimental model")
    payload = (
        research_cost_alignment.overlay(root, original, request.cost_variant or "BASE")
        if request.cost_model_id
        else deepcopy(original)
    )
    model = payload["model"]
    model["beta_bps"] = request.beta_bps
    model["shipments"] = [s for s in model["shipments"] if s["id"] in selected]
    model["pairs"] = [p for p in model["pairs"] if p["shipment"] in selected]
    model["locks"] = [p for p in model["locks"] if p["shipment"] in selected]
    for key in ("road_costs", "multimodal_costs"):
        payload[key] = [r for r in payload[key] if r["shipment"] in selected]
    external = deepcopy(checks["external_checks"])
    for key in ("road_times", "shipment_gross"):
        external[key] = {sid: r for sid, r in external[key].items() if sid in selected}
    loading = [r for r in checks["icd_loading_checks"] if r["shipment"] in selected]
    digest = hashlib.sha256(rfc8785.dumps(payload)).hexdigest()
    if digest != request.input_sha256:
        raise ValueError("Selected input digest differs from Backend snapshot")
    problem = prepare_problem(payload, external, loading, allow_synthetic=True)
    return payload, external, loading, problem


@research_policy
def solve_selected(root: Path, request: SolveRequest):
    registry_sha = research_cost_alignment.GROSS_REGISTRY_SHA
    payload, external, loading, problem = prepare_selection(root, request)
    options = {}
    if request.mode == "balanced":
        options["epsilon_kgco2e"] = request.epsilon_kgco2e
    if request.mode == "green":
        options["delta_vnd"] = request.delta_vnd
    result = multiobjective.solve_mode(
        payload,
        external_checks=external,
        icd_loading_checks=loading,
        mode=request.mode,
        allow_synthetic=True,
        time_budget_s=45,
        **options,
    )
    if result["status"] == "SOLVER_ERROR":
        raise RuntimeError("Research solver failed validation")
    if result["plan"] is not None:
        verification = validate_plan(
            problem,
            result["plan"],
            emission_cap_kgco2e=request.epsilon_kgco2e,
            cost_cap_vnd=result["reference"].get("cost_cap_vnd"),
        )
        if verification["violations"]:
            raise RuntimeError("Research result violates independent validation")
    return json.loads(
        json.dumps(
            {
                "contract_version": CONTRACT,
                "scenario_id": request.scenario_id,
                "input_sha256": request.input_sha256,
                "data_status": "synthetic",
                "logistics_ready": False,
                "result": result,
                **(
                    {
                        "admission": {
                            **gross_report(problem),
                            "input_sha256": request.input_sha256,
                            "registry_sha256": registry_sha,
                        }
                    }
                    if effective_policy() == PROPOSED
                    else {}
                ),
                **(
                    {
                        "cost_comparison": research_cost_alignment.comparison(
                            payload, problem, result, request.epsilon_kgco2e
                        )
                    }
                    if request.cost_model_id
                    else {}
                ),
            },
            default=str,
        )
    )


@router.post("/internal/v1/research-planning/solve")
async def solve(request: SolveRequest):
    if os.environ.get("RESEARCH_PLANNING_ENABLED") != "true":
        raise HTTPException(403, "Research planning is disabled")
    from . import app as service

    if not service._admission.acquire(blocking=False):
        raise HTTPException(429, "Optimizer busy")
    try:
        root = Path(os.environ.get("F5_RESEARCH_ROOT", service.RESEARCH_ROOT))
        return await run_in_threadpool(solve_selected, root, request)
    except (ValueError, FileNotFoundError) as error:
        raise HTTPException(422, str(error)) from error
    finally:
        service._admission.release()
