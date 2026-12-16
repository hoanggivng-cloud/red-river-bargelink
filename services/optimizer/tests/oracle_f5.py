"""Independent exhaustive oracle for the f5-offline.1 model (test code only).

It reads a payload and its external prechecks as plain dicts and enumerates every
allocation with its own rules for eligibility (R3, R4), capacity (R2), aggregate gross
weight, the charter limit (R5), locks (R6) and exact ``Fraction`` costs. It imports
nothing from ``bargelink_optimizer``: not the MILP, not the validator and not
``F5Problem.eligible``. Agreement with the solver therefore says something about both.

Each rule has a switch so that a test can show that the rule *binds* (the optimum gets
cheaper when it is switched off) instead of merely being present.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
from fractions import Fraction
from typing import Any


def utc(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


@dataclass(frozen=True)
class Plan:
    cost: Fraction
    co2: int
    allocation: tuple[tuple[str, str | None], ...]  # (shipment, trip or None = ROAD)

    def as_dict(self) -> dict[str, str | None]:
        return dict(self.allocation)

    def trips(self) -> set[str]:
        return {trip for _, trip in self.allocation if trip is not None}


@dataclass(frozen=True)
class Outcome:
    """Lexicographic optimum value pair and every allocation that attains it."""

    cost: Fraction
    co2: int
    allocations: list[dict[str, str | None]]


@dataclass(frozen=True)
class _Option:
    trip: str | None
    cost: Fraction
    co2: int
    teu: int
    kg: int


def eligible(
    model: dict[str, Any],
    shipment: dict[str, Any],
    trip: dict[str, Any],
    pair: dict[str, Any],
    *,
    risk: bool = True,
) -> bool:
    return (
        shipment["terminal"] == trip["terminal"]
        and trip["icd"] == model["icd"]
        and utc(shipment["ready_at"]) + timedelta(hours=pair["drayage_h"])
        <= utc(trip["departure_at"])
        and utc(trip["arrival_at"]) + timedelta(hours=pair["terminal_buffer_h"])
        <= utc(shipment["cutoff_at"])
        and (not risk or pair["p_bps"] <= model["beta_bps"])
    )


def _options(
    payload: dict[str, Any],
    external: dict[str, Any],
    *,
    risk: bool,
    locks: bool,
) -> list[tuple[str, list[_Option]]]:
    model = payload["model"]
    trips = {t["id"]: t for t in model["trips"]}
    pairs = {(p["shipment"], p["trip"]): p for p in model["pairs"]}
    wanted: dict[str, set[str]] = {}
    for lock in model.get("locks", []) if locks else []:
        wanted.setdefault(lock["shipment"], set()).add(lock["option"])
    rows = []
    for s in model["shipments"]:
        containers = s["n20"] + s["n40"]
        teu = s["n20"] + 2 * s["n40"]
        gross = external["shipment_gross"][s["id"]]["kg_per_lot"]
        options = [
            _Option(
                None,
                Fraction(containers * s["truck_vnd_per_container"]),
                s["truck_kgco2e"],
                0,
                0,
            )
        ]
        for tid, trip in trips.items():
            pair = pairs[s["id"], tid]
            if not eligible(model, s, trip, pair, risk=risk):
                continue
            penalty = Fraction(s["penalty_vnd_per_container"] * pair["p_bps"], 10000)
            cost = containers * (
                Fraction(pair["multimodal_vnd_per_container"]) + penalty
            )
            options.append(_Option(tid, cost, pair["kgco2e"], teu, gross))
        if s["id"] in wanted:
            # every lock must hold at once: two different options leave nothing
            options = [
                o
                for o in options
                if wanted[s["id"]] == {"ROAD" if o.trip is None else o.trip}
            ]
        rows.append((s["id"], options))
    return rows


def enumerate_plans(
    payload: dict[str, Any],
    external: dict[str, Any],
    *,
    capacity: bool = True,
    weights: bool = True,
    charter_limit: bool = True,
    risk: bool = True,
    locks: bool = True,
) -> list[Plan]:
    """Every allocation that meets the enabled rules (depth-first, pruned early)."""
    model = payload["model"]
    trips = {t["id"]: t for t in model["trips"]}
    budgets = {
        tid: external["trip_weight_budgets"][tid]["available_container_gross_kg"]
        for tid in trips
    }
    rows = _options(payload, external, risk=risk, locks=locks)
    plans: list[Plan] = []
    teu = dict.fromkeys(trips, 0)
    kg = dict.fromkeys(trips, 0)
    count = dict.fromkeys(trips, 0)
    chosen: list[_Option] = []

    def chartered_open() -> int:
        return sum(1 for tid, n in count.items() if n and trips[tid]["chartered"])

    def walk(depth: int) -> None:
        if depth == len(rows):
            used = {o.trip for o in chosen if o.trip is not None}
            cost = sum((o.cost for o in chosen), Fraction(0)) + sum(
                trips[t]["fixed_vnd"] for t in used
            )
            plans.append(
                Plan(
                    cost,
                    sum(o.co2 for o in chosen),
                    tuple(
                        (sid, o.trip) for (sid, _), o in zip(rows, chosen, strict=True)
                    ),
                )
            )
            return
        for option in rows[depth][1]:
            tid = option.trip
            if tid is not None:
                teu[tid] += option.teu
                kg[tid] += option.kg
                count[tid] += 1
                broken = (
                    (capacity and teu[tid] > trips[tid]["capacity_teu"])
                    or (weights and kg[tid] > budgets[tid])
                    or (
                        charter_limit
                        and chartered_open() > model["max_chartered_trips"]
                    )
                )
            else:
                broken = False
            if not broken:
                chosen.append(option)
                walk(depth + 1)
                chosen.pop()
            if tid is not None:
                teu[tid] -= option.teu
                kg[tid] -= option.kg
                count[tid] -= 1

    walk(0)
    return plans


def weight_admission_ok(payload: dict[str, Any], external: dict[str, Any]) -> bool:
    """The producer's conservative rule: gross of ALL eligible lots fits every trip."""
    model = payload["model"]
    pairs = {(p["shipment"], p["trip"]): p for p in model["pairs"]}
    for trip in model["trips"]:
        gross = sum(
            external["shipment_gross"][s["id"]]["kg_per_lot"]
            for s in model["shipments"]
            if eligible(model, s, trip, pairs[s["id"], trip["id"]])
        )
        budget = external["trip_weight_budgets"][trip["id"]][
            "available_container_gross_kg"
        ]
        if gross > budget:
            return False
    return True


def eligible_gross(payload: dict[str, Any], external: dict[str, Any]) -> dict[str, int]:
    model = payload["model"]
    pairs = {(p["shipment"], p["trip"]): p for p in model["pairs"]}
    return {
        trip["id"]: sum(
            external["shipment_gross"][s["id"]]["kg_per_lot"]
            for s in model["shipments"]
            if eligible(model, s, trip, pairs[s["id"], trip["id"]])
        )
        for trip in model["trips"]
    }


def lexi(plans: list[Plan], first: Any, second: Any) -> Outcome | None:
    """Minimise ``first`` then ``second``; None when no plan exists."""
    if not plans:
        return None
    best_first = min(first(p) for p in plans)
    tied = [p for p in plans if first(p) == best_first]
    best_second = min(second(p) for p in tied)
    winners = [p for p in tied if second(p) == best_second]
    return Outcome(winners[0].cost, winners[0].co2, [w.as_dict() for w in winners])


def cost_of(p: Plan) -> Fraction:
    return p.cost


def co2_of(p: Plan) -> int:
    return p.co2


def cheapest(plans: list[Plan]) -> Outcome | None:
    return lexi(plans, cost_of, co2_of)


def balanced(plans: list[Plan], epsilon: int) -> Outcome | None:
    return lexi([p for p in plans if p.co2 <= epsilon], cost_of, co2_of)


def green(plans: list[Plan], delta: Fraction | int) -> Outcome | None:
    if not plans:
        return None
    cap = min(p.cost for p in plans) + delta
    return lexi([p for p in plans if p.cost <= cap], co2_of, cost_of)


def min_cost_under_cap(plans: list[Plan], cap: int) -> Outcome | None:
    """``solve_plan`` semantics: min cost s.t. E <= cap; ties are not broken."""
    feasible = [p for p in plans if p.co2 <= cap]
    if not feasible:
        return None
    best = min(p.cost for p in feasible)
    winners = [p for p in feasible if p.cost == best]
    return Outcome(best, winners[0].co2, [w.as_dict() for w in winners])


def front(plans: list[Plan]) -> list[tuple[Fraction, int]]:
    """Non-dominated (cost, co2) pairs, cheapest first."""
    points: list[tuple[Fraction, int]] = []
    for cost, co2 in sorted({(p.cost, p.co2) for p in plans}):
        if not points or co2 < points[-1][1]:
            points.append((cost, co2))
    return points
