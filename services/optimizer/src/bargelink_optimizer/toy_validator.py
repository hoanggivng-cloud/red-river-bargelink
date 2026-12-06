"""Independent arithmetic validator: no solver objects or eligibility helpers."""

from datetime import timedelta
from fractions import Fraction

from bargelink_optimizer.toy_milp import ToyInput, ToyPlan


def validate_toy(inp: ToyInput, plan: ToyPlan) -> tuple[str, ...]:
    """Return violated rule IDs; reject malformed vectors before evaluating rules."""
    if (
        len(plan.road) != len(inp.shipments)
        or len(plan.barge) != len(inp.pairs)
        or len(plan.opened) != len(inp.trips)
        or any(
            type(v) is not int or v not in (0, 1)
            for v in (*plan.road, *plan.barge, *plan.opened)
        )
    ):
        return ("STRUCTURE",)
    errors: set[str] = set()
    ss = {s.id: s for s in inp.shipments}
    js = {j.id: j for j in inp.trips}
    for i, s in enumerate(inp.shipments):
        if (
            plan.road[i]
            + sum(
                v
                for p, v in zip(inp.pairs, plan.barge, strict=True)
                if p.shipment == s.id
            )
            != 1
        ):
            errors.add("R1")
    for j, opened in zip(inp.trips, plan.opened, strict=True):
        loads = [
            ss[p.shipment].teu
            for p, v in zip(inp.pairs, plan.barge, strict=True)
            if v and p.trip == j.id
        ]
        if sum(loads) > j.capacity_teu * opened or (loads and not opened):
            errors.add("R2")
    for p, selected in zip(inp.pairs, plan.barge, strict=True):
        if not selected:
            continue
        s, j = ss[p.shipment], js[p.trip]
        # Compare elapsed time directly, independently of solver's predicates.
        if (
            s.terminal != j.terminal
            or (j.departure_at - s.ready_at).total_seconds() < p.drayage_h * 3600
            or j.arrival_at > s.cutoff_at - timedelta(hours=p.terminal_buffer_h)
        ):
            errors.add("R3")
        if Fraction(p.p_bps, 10000) > Fraction(inp.beta_bps, 10000):
            errors.add("R4")
    if (
        sum(v for j, v in zip(inp.trips, plan.opened, strict=True) if j.chartered)
        > inp.max_chartered_trips
    ):
        errors.add("R5")
    choices = {(s.id, "ROAD"): plan.road[i] for i, s in enumerate(inp.shipments)}
    choices.update(
        {(p.shipment, p.trip): v for p, v in zip(inp.pairs, plan.barge, strict=True)}
    )
    if any(choices[(lock.shipment, lock.option)] != 1 for lock in inp.locks):
        errors.add("R6")
    if emissions(inp, plan) > inp.emission_cap_kgco2e:
        errors.add("R7")
    return tuple(sorted(errors))


def emissions(inp: ToyInput, plan: ToyPlan) -> int:
    return sum(
        s.truck_kgco2e * v for s, v in zip(inp.shipments, plan.road, strict=True)
    ) + sum(p.kgco2e * v for p, v in zip(inp.pairs, plan.barge, strict=True))


def expected_cost(inp: ToyInput, plan: ToyPlan) -> Fraction:
    """Recompute expected VND exactly, independently of solver objective."""
    ss = {s.id: s for s in inp.shipments}
    road = sum(
        s.count * s.truck_vnd_per_container * v
        for s, v in zip(inp.shipments, plan.road, strict=True)
    )
    fixed = sum(j.fixed_vnd * v for j, v in zip(inp.trips, plan.opened, strict=True))
    variable = sum(
        (
            ss[p.shipment].count
            * v
            * (
                p.multimodal_vnd_per_container
                + ss[p.shipment].penalty_vnd_per_container * Fraction(p.p_bps, 10000)
            )
            for p, v in zip(inp.pairs, plan.barge, strict=True)
        ),
        Fraction(0),
    )
    return road + fixed + variable
