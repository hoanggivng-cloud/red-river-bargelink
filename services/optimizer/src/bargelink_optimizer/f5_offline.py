"""F5 orchestration over the existing SCIP MILP; no DB, HTTP, MC or CO2 model."""

from fractions import Fraction
from time import perf_counter
from typing import Any

from bargelink_optimizer.f5_models import Assignment, F5Input, OfflinePlan
from bargelink_optimizer.toy_milp import ToyPlan, solve_toy
from bargelink_optimizer.toy_validator import expected_cost
from bargelink_optimizer.validator import validate_plan


def solve_offline(inp: F5Input, *, time_limit_ms: int = 60000) -> dict[str, Any]:
    started = perf_counter()
    result = solve_toy(inp.model, time_limit_ms=time_limit_ms, solver_seed=inp.seed)
    output: dict[str, Any] = {
        "contract_version": inp.contract_version,
        "scenario_id": inp.scenario_id,
        "data_status": "synthetic",
        "seed": inp.seed,
        "solve_status": result.status,
        "plan": None,
        "cost_breakdown": [],
        "solver": {
            "name": "OR-Tools/SCIP",
            "version": result.solver_version,
            "elapsed_s": perf_counter() - started,
            "time_limit_ms": time_limit_ms,
        },
        "validator": {"checked": False, "valid": None, "violations": []},
        "notes": [
            "Offline synthetic exercise; not a released F5 API contract.",
            "ROAD operational feasibility is an input assumption, as in the toy.",
            "R7 uses supplied synthetic coefficients; no emissions model is run.",
        ],
    }
    if result.plan is None:
        return output
    assignments = []
    for i, shipment in enumerate(inp.model.shipments):
        trip = next(
            (
                p.trip
                for p, v in zip(inp.model.pairs, result.plan.barge, strict=True)
                if p.shipment == shipment.id and v
            ),
            None,
        )
        assignments.append(
            Assignment(
                shipment_id=shipment.id,
                option="ROAD" if result.plan.road[i] else "MULTIMODAL",
                trip_id=trip,
            )
        )
    plan = OfflinePlan(
        assignments=tuple(assignments),
        opened_trips=tuple(
            j.id for j, v in zip(inp.model.trips, result.plan.opened, strict=True) if v
        ),
        expected_cost_vnd=str(expected_cost(inp.model, result.plan)),
    )
    validation = validate_plan(inp, plan)
    # Keep exact recomputation authoritative, but also check the solver objective
    # against the selected integer plan (in the original 1/10000 VND scale).
    if (
        result.objective_scaled is None
        or abs(result.objective_scaled - Fraction(plan.expected_cost_vnd) * 10000)
        > result.objective_rounding_bound_scaled
    ):
        output["solve_status"] = "ERROR"
        output["validator"] = {
            **validation,
            "valid": False,
            "violations": [*validation["violations"], "OBJECTIVE"],
        }
        return output
    output["validator"] = validation
    output["solver"]["objective_rounding_bound_scaled"] = (
        result.objective_rounding_bound_scaled
    )
    output["solver"]["best_bound_scaled"] = result.best_bound_scaled
    if not validation["valid"]:
        output["solve_status"] = "ERROR"
        return output
    output["plan"] = plan.model_dump(mode="json")
    output["cost_breakdown"] = validation["cost_breakdown"]
    return output


def vectors(inp: F5Input, plan: OfflinePlan) -> ToyPlan:
    """Presentation adapter; independent validator builds its own vectors."""
    selected = {a.shipment_id: a for a in plan.assignments}
    return ToyPlan(
        road=tuple(int(selected[s.id].option == "ROAD") for s in inp.model.shipments),
        barge=tuple(
            int(selected[p.shipment].trip_id == p.trip) for p in inp.model.pairs
        ),
        opened=tuple(int(j.id in plan.opened_trips) for j in inp.model.trips),
    )
