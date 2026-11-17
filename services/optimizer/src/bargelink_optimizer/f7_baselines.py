"""F7 baselines on the same F5Input, cost accounting and validator as F5.

Offline synthetic only. A baseline is *constructed* by a simple policy, then judged
by the independent ``validate_plan`` (R1-R7 and exact component cost). A baseline
that fails validation has no cost and is never compared.
"""

from dataclasses import dataclass, field
from datetime import timedelta
from fractions import Fraction
from typing import Any

from bargelink_optimizer.f5_models import Assignment, F5Input, OfflinePlan
from bargelink_optimizer.toy_milp import Pair, Shipment, Trip
from bargelink_optimizer.validator import validate_plan

ALL_ROAD = "ALL_ROAD"
ALL_MULTIMODAL = "ALL_MULTIMODAL"
GREEDY = "GREEDY"
BASELINES = (ALL_ROAD, ALL_MULTIMODAL, GREEDY)

INFINITE = float("inf")


def eligible(inp: F5Input, shipment: Shipment, trip: Trip, pair: Pair) -> bool:
    """R3/R4 using the validator's elapsed-time arithmetic; validate_plan judges."""
    return (
        shipment.terminal == trip.terminal
        and (trip.departure_at - shipment.ready_at).total_seconds()
        >= pair.drayage_h * 3600
        and trip.arrival_at
        <= shipment.cutoff_at - timedelta(hours=pair.terminal_buffer_h)
        and pair.p_bps <= inp.model.beta_bps
    )


def road_cost(s: Shipment) -> Fraction:
    return Fraction(s.count * s.truck_vnd_per_container)


def barge_cost(s: Shipment, p: Pair) -> Fraction:
    """Per-lot expected cost of a barge assignment; fixed trip cost excluded."""
    return s.count * (
        Fraction(p.multimodal_vnd_per_container)
        + s.penalty_vnd_per_container * Fraction(p.p_bps, 10000)
    )


@dataclass
class _State:
    load: dict[str, int] = field(default_factory=dict)
    opened: set[str] = field(default_factory=set)
    chartered_open: int = 0
    emissions: int = 0
    choice: dict[str, tuple[str, str | None]] = field(default_factory=dict)

    def take(self, s: Shipment, trip: Trip | None, pair: Pair | None) -> None:
        if trip is None or pair is None:
            self.choice[s.id] = ("ROAD", None)
            self.emissions += s.truck_kgco2e
            return
        if trip.id not in self.opened:
            self.opened.add(trip.id)
            self.chartered_open += int(trip.chartered)
        self.load[trip.id] = self.load.get(trip.id, 0) + s.teu
        self.emissions += pair.kgco2e
        self.choice[s.id] = ("MULTIMODAL", trip.id)


def _order(inp: F5Input, *, constrained_first: bool) -> list[Shipment]:
    """Deterministic, input-order independent.

    GREEDY: earliest cutoff first. ALL_MULTIMODAL (no road fallback): fewest
    eligible trips first, so scarce lots are placed before capacity is consumed.
    """
    trips = {j.id: j for j in inp.model.trips}
    count = {s.id: 0 for s in inp.model.shipments}
    if constrained_first:
        ss = {s.id: s for s in inp.model.shipments}
        for p in inp.model.pairs:
            count[p.shipment] += int(eligible(inp, ss[p.shipment], trips[p.trip], p))
    return sorted(inp.model.shipments, key=lambda s: (count[s.id], s.cutoff_at, s.id))


def _min_emission(inp: F5Input, s: Shipment, allow_road: bool) -> float:
    best = float(s.truck_kgco2e) if allow_road else INFINITE
    trips = {j.id: j for j in inp.model.trips}
    for p in inp.model.pairs:
        if p.shipment == s.id and eligible(inp, s, trips[p.trip], p):
            best = min(best, float(p.kgco2e))
    return best


def _construct(
    inp: F5Input, *, allow_road: bool
) -> tuple[OfflinePlan | None, str | None]:
    """Marginal-cost heuristic honouring R2-R5 and R7 look-ahead; locks first (R6).

    ``allow_road=False`` is ALL_MULTIMODAL, ``True`` is GREEDY. A failure to place a
    lot is a failure of the heuristic, not proof the scenario is infeasible.
    """
    model = inp.model
    state = _State()
    trips = {j.id: j for j in model.trips}
    pairs = {(p.shipment, p.trip): p for p in model.pairs}
    by_shipment: dict[str, list[Pair]] = {}
    for p in model.pairs:
        by_shipment.setdefault(p.shipment, []).append(p)
    order = _order(inp, constrained_first=not allow_road)
    locks: dict[str, str] = {}
    for lock in model.locks:
        locks.setdefault(lock.shipment, lock.option)
    for i, s in enumerate(order):
        remaining = sum(_min_emission(inp, r, allow_road) for r in order[i + 1 :])
        candidates: list[tuple[Fraction, str, str | None]] = []
        if s.id in locks:
            forced = locks[s.id]
            if forced == "ROAD":
                state.take(s, None, None)
            else:
                state.take(s, trips[forced], pairs[s.id, forced])
            continue
        if allow_road:
            candidates.append((road_cost(s), "~", None))
        for p in by_shipment.get(s.id, []):
            j = trips[p.trip]
            if not eligible(inp, s, j, p):
                continue
            if state.load.get(j.id, 0) + s.teu > j.capacity_teu:
                continue
            opens = j.id not in state.opened
            if (
                opens
                and j.chartered
                and state.chartered_open >= model.max_chartered_trips
            ):
                continue
            cost = barge_cost(s, p) + (j.fixed_vnd if opens else 0)
            candidates.append((cost, j.id, j.id))
        feasible: list[tuple[Fraction, str, str | None]] = []
        for cost, key, trip_id in candidates:
            kg = s.truck_kgco2e if trip_id is None else pairs[s.id, trip_id].kgco2e
            if state.emissions + kg + remaining <= model.emission_cap_kgco2e:
                feasible.append((cost, key, trip_id))
        if not feasible:
            return None, f"NO_FEASIBLE_OPTION:{s.id}"
        _, _, trip_id = min(feasible, key=lambda c: (c[0], c[1]))
        if trip_id is None:
            state.take(s, None, None)
        else:
            state.take(s, trips[trip_id], pairs[s.id, trip_id])
    return _plan(inp, state), None


def _plan(inp: F5Input, state: _State) -> OfflinePlan:
    assignments = tuple(
        Assignment(
            shipment_id=s.id,
            option=state.choice[s.id][0],  # type: ignore[arg-type]
            trip_id=state.choice[s.id][1],
        )
        for s in inp.model.shipments
    )
    opened = tuple(j.id for j in inp.model.trips if j.id in state.opened)
    return _with_cost(inp, assignments, opened)


def _with_cost(
    inp: F5Input, assignments: tuple[Assignment, ...], opened: tuple[str, ...]
) -> OfflinePlan:
    """expected_cost_vnd is a claim the validator recomputes; seed it exactly."""
    draft = OfflinePlan(
        assignments=assignments, opened_trips=opened, expected_cost_vnd="0"
    )
    checked = validate_plan(inp, draft)
    cost = checked["expected_cost_vnd"] or "0"
    return OfflinePlan(
        assignments=assignments, opened_trips=opened, expected_cost_vnd=cost
    )


def build_baseline(inp: F5Input, name: str) -> tuple[OfflinePlan | None, str | None]:
    if name == ALL_ROAD:
        assignments = tuple(
            Assignment(shipment_id=s.id, option="ROAD", trip_id=None)
            for s in inp.model.shipments
        )
        return _with_cost(inp, assignments, ()), None
    if name == ALL_MULTIMODAL:
        return _construct(inp, allow_road=False)
    if name == GREEDY:
        return _construct(inp, allow_road=True)
    raise ValueError(f"unknown baseline: {name}")


def plan_metrics(
    inp: F5Input, validation: dict[str, Any], plan: OfflinePlan
) -> dict[str, Any]:
    """Barge usage measured from the validator's trip_loads and the plan itself."""
    ss = {s.id: s for s in inp.model.shipments}
    total_teu = sum(s.teu for s in inp.model.shipments)
    barge = [a for a in plan.assignments if a.option == "MULTIMODAL"]
    barge_teu = sum(ss[a.shipment_id].teu for a in barge)
    opened = [t for t in validation["trip_loads"] if t["opened"]]
    capacity = sum(t["capacity_teu"] for t in opened)
    load = sum(t["load_teu"] for t in opened)
    return {
        "barge_lots": len(barge),
        "barge_teu": barge_teu,
        "total_teu": total_teu,
        "barge_teu_share": barge_teu / total_teu if total_teu else None,
        "opened_trips": len(opened),
        "opened_capacity_teu": capacity,
        "trip_utilization": load / capacity if capacity else None,
    }


def evaluate_baseline(inp: F5Input, name: str) -> dict[str, Any]:
    """Build, then validate. Only a validator-approved plan carries a cost."""
    plan, reason = build_baseline(inp, name)
    row: dict[str, Any] = {
        "method": name,
        "status": "NO_FEASIBLE_PLAN",
        "feasible": False,
        "violations": [],
        "reason": reason,
        "cost": None,
        "plan": None,
        "metrics": None,
    }
    if plan is None:
        return row
    validation = validate_plan(inp, plan)
    row["violations"] = list(validation["violations"])
    if not validation["valid"]:
        row["reason"] = "VALIDATOR_REJECTED"
        return row
    row.update(
        status="FEASIBLE",
        feasible=True,
        cost=Fraction(validation["expected_cost_vnd"]),
        plan=plan,
        metrics=plan_metrics(inp, validation, plan),
    )
    return row


def savings(
    reference: Fraction | None, candidate: Fraction | None
) -> dict[str, Any] | None:
    """Saving of candidate versus reference; None unless both are validated plans."""
    if reference is None or candidate is None or reference <= 0:
        return None
    delta = reference - candidate
    return {"vnd": delta, "pct": float(delta / reference * 100)}
