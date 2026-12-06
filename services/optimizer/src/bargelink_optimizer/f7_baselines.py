"""F7 baselines on main's F5 core: same prepared problem, same validator.

Offline synthetic only. A baseline is *constructed* by a simple policy and then judged
by ``validate_plan`` (R1-R7 and exact component cost) -- the same validator that
checks the F5 MILP incumbent. A baseline that fails validation has no cost and is
never compared. There is no second MILP and no second F5 input model here: every
function takes the ``F5Problem`` produced by ``f5_input.prepare_problem``.
"""

from fractions import Fraction
from typing import Any

from .f5_input import F5Problem, assignment_values
from .validator import validate_plan

ALL_ROAD = "ALL_ROAD"
ALL_MULTIMODAL = "ALL_MULTIMODAL"
GREEDY = "GREEDY"
BASELINES = (ALL_ROAD, ALL_MULTIMODAL, GREEDY)

INFINITE = float("inf")

Row = dict[str, Any]
Choice = dict[str, tuple[str, str | None]]


def teu(shipment: Row) -> int:
    return int(shipment["n20"]) + 2 * int(shipment["n40"])


def eligibility(problem: F5Problem) -> dict[tuple[str, str], bool]:
    """R3/R4 for every pair, from the core's own ``F5Problem.eligible``."""
    m = problem.model
    trips = {t["id"]: t for t in m["trips"]}
    pairs = {(p["shipment"], p["trip"]): p for p in m["pairs"]}
    return {
        (s["id"], tid): problem.eligible(s, trips[tid], pairs[s["id"], tid])
        for s in m["shipments"]
        for tid in trips
    }


class _State:
    def __init__(self) -> None:
        self.load: dict[str, int] = {}
        self.gross: dict[str, int] = {}
        self.opened: set[str] = set()
        self.chartered_open = 0
        self.emissions = 0
        self.choice: Choice = {}

    def take(
        self,
        problem: F5Problem,
        shipment: Row,
        trip: Row | None,
        pair: Row | None,
    ) -> None:
        sid = shipment["id"]
        if trip is None or pair is None:
            self.choice[sid] = ("ROAD", None)
            self.emissions += shipment["truck_kgco2e"]
            return
        if trip["id"] not in self.opened:
            self.opened.add(trip["id"])
            self.chartered_open += int(bool(trip["chartered"]))
        tid = trip["id"]
        self.load[tid] = self.load.get(tid, 0) + teu(shipment)
        self.gross[tid] = (
            self.gross.get(tid, 0)
            + problem.external["shipment_gross"][sid]["kg_per_lot"]
        )
        self.emissions += pair["kgco2e"]
        self.choice[sid] = ("MULTIMODAL", tid)


def _order(
    problem: F5Problem, elig: dict[tuple[str, str], bool], *, constrained_first: bool
) -> list[Row]:
    """Deterministic, input-order independent.

    GREEDY: earliest cutoff first. ALL_MULTIMODAL (no road fallback): fewest
    eligible trips first, so scarce lots are placed before capacity is consumed.
    """
    m = problem.model
    count = {s["id"]: 0 for s in m["shipments"]}
    if constrained_first:
        for (sid, _tid), ok in elig.items():
            count[sid] += int(ok)
    return sorted(
        m["shipments"], key=lambda s: (count[s["id"]], s["cutoff_at"], s["id"])
    )


def _min_emission(
    problem: F5Problem,
    elig: dict[tuple[str, str], bool],
    shipment: Row,
    allow_road: bool,
) -> float:
    best = float(shipment["truck_kgco2e"]) if allow_road else INFINITE
    for p in problem.model["pairs"]:
        if p["shipment"] == shipment["id"] and elig[shipment["id"], p["trip"]]:
            best = min(best, float(p["kgco2e"]))
    return best


def _construct(
    problem: F5Problem, *, allow_road: bool
) -> tuple[Row | None, str | None]:
    """Marginal-cost heuristic honouring R2-R5 and R7 look-ahead; locks first (R6).

    ``allow_road=False`` is ALL_MULTIMODAL, ``True`` is GREEDY. A failure to place a
    lot is a failure of the heuristic, not proof the scenario is infeasible.
    """
    m = problem.model
    state = _State()
    elig = eligibility(problem)
    trips = {t["id"]: t for t in m["trips"]}
    pairs = {(p["shipment"], p["trip"]): p for p in m["pairs"]}
    by_shipment: dict[str, list[Row]] = {}
    for p in m["pairs"]:
        by_shipment.setdefault(p["shipment"], []).append(p)
    order = _order(problem, elig, constrained_first=not allow_road)
    locks: dict[str, str] = {}
    for lock in m.get("locks", []):
        locks.setdefault(lock["shipment"], lock["option"])
    budgets = problem.external["trip_weight_budgets"]
    gross = problem.external["shipment_gross"]
    for i, s in enumerate(order):
        sid = s["id"]
        remaining = sum(
            _min_emission(problem, elig, r, allow_road) for r in order[i + 1 :]
        )
        if sid in locks:
            forced = locks[sid]
            if forced == "ROAD":
                state.take(problem, s, None, None)
            else:
                state.take(problem, s, trips[forced], pairs[sid, forced])
            continue
        candidates: list[tuple[Fraction, str, str | None]] = []
        if allow_road:
            amount, _ = assignment_values(s)
            candidates.append((amount, "~", None))
        for p in by_shipment.get(sid, []):
            j = trips[p["trip"]]
            if not elig[sid, j["id"]]:
                continue
            if state.load.get(j["id"], 0) + teu(s) > j["capacity_teu"]:
                continue
            if (
                state.gross.get(j["id"], 0) + gross[sid]["kg_per_lot"]
                > budgets[j["id"]]["available_container_gross_kg"]
            ):
                continue
            opens = j["id"] not in state.opened
            if (
                opens
                and j["chartered"]
                and state.chartered_open >= m["max_chartered_trips"]
            ):
                continue
            amount, _ = assignment_values(s, p)
            candidates.append(
                (amount + (j["fixed_vnd"] if opens else 0), j["id"], j["id"])
            )
        feasible: list[tuple[Fraction, str, str | None]] = []
        for cost, key, trip_id in candidates:
            kg = s["truck_kgco2e"] if trip_id is None else pairs[sid, trip_id]["kgco2e"]
            if state.emissions + kg + remaining <= m["emission_cap_kgco2e"]:
                feasible.append((cost, key, trip_id))
        if not feasible:
            return None, f"NO_FEASIBLE_OPTION:{sid}"
        _, _, trip_id = min(feasible, key=lambda c: (c[0], c[1]))
        if trip_id is None:
            state.take(problem, s, None, None)
        else:
            state.take(problem, s, trips[trip_id], pairs[sid, trip_id])
    return plan_from_choices(problem, state.choice), None


def plan_from_choices(problem: F5Problem, choice: Choice) -> Row:
    """Result-shaped plan (the structure ``validate_plan`` consumes) from choices.

    The claimed per-lot values use the core's ``assignment_values``; the validator
    recomputes them independently and flags any mismatch.
    """
    m = problem.model
    pairs = {(p["shipment"], p["trip"]): p for p in m["pairs"]}
    trips = {t["id"]: t for t in m["trips"]}
    assignments: list[Row] = []
    total, co2_total = Fraction(0), 0
    used: set[str] = set()
    for s in m["shipments"]:
        option, tid = choice[s["id"]]
        pair = pairs[s["id"], tid] if tid is not None else None
        amount, co2 = assignment_values(s, pair)
        probability = None
        if pair is not None:
            bps = pair["p_bps"]
            probability = f"{bps // 10000}.{bps % 10000:04d}"
            used.add(tid or "")
        assignments.append(
            {
                "shipment_id": s["id"],
                "option": option,
                "trip_id": tid,
                "assignment_cost_vnd": str(amount),
                "co2e_kg": str(co2),
                "miss_probability": probability,
            }
        )
        total += amount
        co2_total += co2
    opened = []
    for t in m["trips"]:
        if t["id"] in used:
            opened.append(
                {"trip_id": t["id"], "cost_vnd": str(trips[t["id"]]["fixed_vnd"])}
            )
            total += t["fixed_vnd"]
    return {
        "assignments": assignments,
        "opened_trip_costs": opened,
        "metrics": {"total_cost_vnd": str(total), "total_co2e_kg": str(co2_total)},
    }


def build_baseline(problem: F5Problem, name: str) -> tuple[Row | None, str | None]:
    if name == ALL_ROAD:
        choice: Choice = {s["id"]: ("ROAD", None) for s in problem.model["shipments"]}
        return plan_from_choices(problem, choice), None
    if name == ALL_MULTIMODAL:
        return _construct(problem, allow_road=False)
    if name == GREEDY:
        return _construct(problem, allow_road=True)
    raise ValueError(f"unknown baseline: {name}")


def plan_metrics(problem: F5Problem, plan: Row) -> Row:
    """Barge usage measured from the plan itself and the problem's trips."""
    m = problem.model
    ships = {s["id"]: s for s in m["shipments"]}
    trips = {t["id"]: t for t in m["trips"]}
    total_teu = sum(teu(s) for s in ships.values())
    barge = [a for a in plan["assignments"] if a["option"] == "MULTIMODAL"]
    barge_teu = sum(teu(ships[a["shipment_id"]]) for a in barge)
    opened = [r["trip_id"] for r in plan["opened_trip_costs"]]
    capacity = sum(trips[t]["capacity_teu"] for t in opened)
    load = sum(
        teu(ships[a["shipment_id"]]) for a in barge if a["trip_id"] in set(opened)
    )
    return {
        "barge_lots": len(barge),
        "barge_teu": barge_teu,
        "total_teu": total_teu,
        "barge_teu_share": barge_teu / total_teu if total_teu else None,
        "opened_trips": len(opened),
        "opened_capacity_teu": capacity,
        "trip_utilization": load / capacity if capacity else None,
    }


def evaluate_baseline(problem: F5Problem, name: str) -> Row:
    """Build, then validate. Only a validator-approved plan carries a cost."""
    plan, reason = build_baseline(problem, name)
    row: Row = {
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
    validation = validate_plan(problem, plan)
    row["violations"] = list(validation["violations"])
    if validation["violations"]:
        row["reason"] = "VALIDATOR_REJECTED"
        return row
    row.update(
        status="FEASIBLE",
        feasible=True,
        cost=Fraction(validation["total_cost_vnd"]),
        plan=plan,
        metrics=plan_metrics(problem, plan),
    )
    return row


def savings(reference: Fraction | None, candidate: Fraction | None) -> Row | None:
    """Saving of candidate versus reference; None unless both are validated plans."""
    if reference is None or candidate is None or reference <= 0:
        return None
    delta = reference - candidate
    return {"vnd": delta, "pct": float(delta / reference * 100)}
