"""Independent F5 plan/accounting validation. Never calls or imports a solver."""

from fractions import Fraction
from typing import Any

from bargelink_optimizer.f5_models import F5Input, OfflinePlan
from bargelink_optimizer.toy_milp import ToyPlan
from bargelink_optimizer.toy_validator import expected_cost, validate_toy


def validate_plan(inp: F5Input, plan: OfflinePlan) -> dict[str, Any]:
    """R1–R7 reuse independent toy arithmetic; accounting uses component records."""
    model = inp.model
    ids = [a.shipment_id for a in plan.assignments]
    shipment_ids = {s.id for s in model.shipments}
    trip_ids = {j.id for j in model.trips}
    structure = (
        len(ids) != len(set(ids))
        or set(ids) != shipment_ids
        or len(set(plan.opened_trips)) != len(plan.opened_trips)
        or not set(plan.opened_trips) <= trip_ids
        or any(
            a.trip_id not in trip_ids
            for a in plan.assignments
            if a.option == "MULTIMODAL"
        )
        or any(
            a.option not in ("ROAD", "MULTIMODAL")
            or (a.option == "ROAD") != (a.trip_id is None)
            for a in plan.assignments
        )
    )
    if structure:
        return {
            "checked": True,
            "valid": False,
            "violations": ["STRUCTURE", "R1"]
            if len(ids) != len(set(ids)) or set(ids) != shipment_ids
            else ["STRUCTURE"],
            "cost_breakdown": [],
            "expected_cost_vnd": None,
        }
    choices = {a.shipment_id: a for a in plan.assignments}
    v = ToyPlan(
        road=tuple(int(choices[s.id].option == "ROAD") for s in model.shipments),
        barge=tuple(
            int(
                choices[p.shipment].option == "MULTIMODAL"
                and choices[p.shipment].trip_id == p.trip
            )
            for p in model.pairs
        ),
        opened=tuple(int(j.id in plan.opened_trips) for j in model.trips),
    )
    errors = list(validate_toy(model, v))
    ss = {s.id: s for s in model.shipments}
    pairs = {(p.shipment, p.trip): p for p in model.pairs}
    road = {r.shipment: r for r in inp.road_costs}
    multimodal = {(r.shipment, r.trip): r for r in inp.multimodal_costs}
    trips = {r.trip: r for r in inp.trip_costs}
    breakdown: list[dict[str, Any]] = []
    total = Fraction(0)
    for shipment in model.shipments:
        a = choices[shipment.id]
        if a.option == "ROAD":
            record = road[a.shipment_id]
        else:
            assert a.trip_id is not None
            record = multimodal[a.shipment_id, a.trip_id]
        for component in record.components:
            amount = component.amount_vnd * shipment.count
            total += amount
            breakdown.append(
                {
                    "shipment_id": shipment.id,
                    "trip_id": a.trip_id,
                    "option": a.option,
                    "component": component.code,
                    "quantity": shipment.count,
                    "basis": record.basis,
                    "unit_amount_vnd": component.amount_vnd,
                    "total_vnd": str(amount),
                }
            )
        if a.option == "MULTIMODAL":
            assert a.trip_id is not None
            pair = pairs[shipment.id, a.trip_id]
            penalty = Fraction(
                shipment.count * shipment.penalty_vnd_per_container * pair.p_bps, 10000
            )
            total += penalty
            breakdown.append(
                {
                    "shipment_id": shipment.id,
                    "trip_id": a.trip_id,
                    "option": a.option,
                    "component": "EXPECTED_RISK_PENALTY",
                    "quantity": shipment.count,
                    "basis": "VND/container",
                    "probability_bps": pair.p_bps,
                    "total_vnd": str(penalty),
                }
            )
    for trip_id in plan.opened_trips:
        for component in trips[trip_id].components:
            total += component.amount_vnd
            breakdown.append(
                {
                    "shipment_id": None,
                    "trip_id": trip_id,
                    "option": "MULTIMODAL",
                    "component": component.code,
                    "quantity": 1,
                    "basis": "VND/trip",
                    "unit_amount_vnd": component.amount_vnd,
                    "total_vnd": str(component.amount_vnd),
                }
            )
    if total != expected_cost(model, v):
        errors.append("COST_COMPONENTS")
    try:
        if Fraction(plan.expected_cost_vnd) != total:
            errors.append("COST_TOTAL")
    except (ValueError, ZeroDivisionError):
        errors.append("COST_TOTAL")
    return {
        "checked": True,
        "valid": not errors,
        "violations": sorted(set(errors)),
        "expected_cost_vnd": str(total),
        "cost_breakdown": breakdown,
        "trip_loads": [
            {
                "trip_id": j.id,
                "load_teu": sum(
                    ss[p.shipment].teu
                    for p, chosen in zip(model.pairs, v.barge, strict=True)
                    if chosen and p.trip == j.id
                ),
                "capacity_teu": j.capacity_teu,
                "opened": j.id in plan.opened_trips,
            }
            for j in model.trips
        ],
    }
