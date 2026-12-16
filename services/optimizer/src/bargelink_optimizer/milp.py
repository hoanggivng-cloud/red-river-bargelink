"""Research-only f5-offline.1 binary MILP using OR-Tools' bundled SCIP.

One model, two entry points:

* ``solve_plan`` -- the f5-offline.1 cheapest solve (HTTP v1, BASE CONTROL). Behaviour
  unchanged: min expected cost subject to R1-R6 and R7 with the payload's
  ``emission_cap_kgco2e``.
* ``solve_epsilon`` -- the same model with the objective and the epsilon-constraints
  supplied explicitly (min cost or min CO2e; optional emission cap; optional cost cap).
  Used only by the offline ``multiobjective`` module; not reachable over HTTP.

OPTIMAL is never taken on the solver's word alone. Every objective here is an integer
at any integral point (scaled VND or whole kgCO2e), so after the solve the exact
objective is rebuilt from the incumbent and compared with the solver's best bound
(``optimality_evidence``): the status stays OPTIMAL only if no integer below the
incumbent can lie under the bound. Otherwise the call raises instead of returning an
unproven OPTIMAL; a solver ``FEASIBLE`` is returned as ``FEASIBLE`` and is never
upgraded. The evidence is in ``execution["optimality"]``.
"""

import math
from fractions import Fraction
from functools import reduce
from math import gcd
from time import monotonic
from typing import Any

import ortools
from ortools.linear_solver import pywraplp

from .f5_input import assignment_values, prepare_problem, require
from .validator import validate_plan

# SCIP precision parameters that make the solve exact enough to prove optimality: a
# zero relative and absolute gap limit and a tight feasibility tolerance.
SOLVER_TOLERANCES = {
    "limits/gap": "0",
    "limits/absgap": "0",
    "numerics/feastol": "1e-9",
}
OBJECTIVE_TOLERANCE_FLOOR = 1e-5


def objective_tolerance(value: float) -> float:
    """Absolute slack when comparing a double objective with an exact integer.

    The floor covers solver round-off on small objectives; ``8 ulp`` keeps the slack
    above the spacing of doubles when the scaled objective is large (up to 2**40).
    """
    return max(OBJECTIVE_TOLERANCE_FLOOR, 8 * math.ulp(abs(value)))


def optimality_evidence(
    *,
    claimed: str,
    objective: int,
    solver_objective: float,
    best_bound: float,
    unit: Fraction,
) -> dict[str, Any]:
    """Optimality proof of one finished minimisation, from numbers only.

    ``objective`` is the exact integer objective rebuilt from the incumbent (never the
    solver's double). ``best_bound`` is the solver's lower bound in the same scaled
    units; ``unit`` converts scaled units to the natural unit (VND or kgCO2e).

    The proof rule needs an integer-valued objective: every value strictly better than
    the incumbent is at most ``objective - 1``, so the incumbent is optimal when
    ``ceil(best_bound - tol) >= objective`` (and the bound is finite and not above the
    incumbent by more than ``tol``). ``proven_optimal`` additionally requires the solver
    to have claimed OPTIMAL: a FEASIBLE solve is never upgraded.
    """
    tol = objective_tolerance(max(abs(float(objective)), abs(solver_objective)))
    finite = math.isfinite(best_bound) and math.isfinite(solver_objective)
    consistent = finite and best_bound <= objective + tol
    closes = consistent and math.ceil(best_bound - tol) >= objective
    gap = (objective - best_bound) if finite else None
    return {
        "claimed_by_solver": claimed,
        "proven_optimal": claimed == "OPTIMAL" and closes,
        "bound_closes_gap": closes,
        "bound_consistent": consistent,
        "proof_rule": (
            "integer-valued objective: ceil(best_bound - tolerance) >= exact objective"
        ),
        "objective": str(Fraction(objective) * unit),
        "best_bound": float(best_bound * float(unit)) if finite else None,
        "absolute_gap": float(gap * float(unit)) if gap is not None else None,
        "objective_scaled": str(objective),
        "best_bound_scaled": best_bound if finite else None,
        "absolute_gap_scaled": gap,
        "tolerance_scaled": tol,
        "solver_parameters": dict(SOLVER_TOLERANCES),
    }


def scaled_cost(amount: Fraction) -> int:
    scaled = amount * 10000
    require(scaled.denominator == 1, "cost cannot be scaled exactly")
    return scaled.numerator


def _check_budget(time_budget_s):
    require(
        type(time_budget_s) is int and 1 <= time_budget_s <= 60,
        "budget must be 1..60 seconds",
    )


def solve_plan(
    payload,
    *,
    external_checks,
    icd_loading_checks,
    allow_synthetic=False,
    objective_mode="cheapest",
    time_budget_s=45,
    solver_log=False,
):
    """Solve explicit research inputs, without HTTP, DB, or generated coefficients."""
    started = monotonic()
    require(objective_mode == "cheapest", "only cheapest objective is supported")
    _check_budget(time_budget_s)
    problem = prepare_problem(
        payload, external_checks, icd_loading_checks, allow_synthetic=allow_synthetic
    )
    return _solve(
        problem,
        minimize="cost",
        emission_cap=problem.model["emission_cap_kgco2e"],
        cost_cap=None,
        time_budget_s=time_budget_s,
        solver_log=solver_log,
        started=started,
        record_phases=False,  # solve_plan's result shape and determinism are unchanged
    )


def solve_epsilon(
    payload,
    *,
    external_checks,
    icd_loading_checks,
    allow_synthetic=False,
    minimize,
    emission_cap_kgco2e,
    cost_cap_vnd,
    time_budget_s=45,
    solver_log=False,
):
    """Same F5 model with an explicit objective and explicit epsilon-constraints.

    ``minimize``: ``"cost"`` (expected cost, the F5 objective) or ``"emissions"``
    (total kgCO2e, the same E as R7). ``emission_cap_kgco2e``: int, or None for no
    emission constraint -- the payload's ``emission_cap_kgco2e`` is NOT applied here;
    the caller states the cap. ``cost_cap_vnd``: exact int/Fraction, or None.
    R1-R6 (incl. R4 risk) are always enforced. No cap is relaxed to find a solution.
    """
    started = monotonic()
    require(minimize in ("cost", "emissions"), "minimize must be cost or emissions")
    require(
        emission_cap_kgco2e is None
        or (type(emission_cap_kgco2e) is int and 0 <= emission_cap_kgco2e <= 2**53 - 1),
        "emission_cap_kgco2e must be None or a nonnegative int",
    )
    require(
        cost_cap_vnd is None
        or (
            type(cost_cap_vnd) in (int, Fraction)
            and not isinstance(cost_cap_vnd, bool)
            and cost_cap_vnd >= 0
        ),
        "cost_cap_vnd must be None or a nonnegative exact int/Fraction",
    )
    _check_budget(time_budget_s)
    problem = prepare_problem(
        payload, external_checks, icd_loading_checks, allow_synthetic=allow_synthetic
    )
    result = _solve(
        problem,
        minimize=minimize,
        emission_cap=emission_cap_kgco2e,
        cost_cap=None if cost_cap_vnd is None else Fraction(cost_cap_vnd),
        time_budget_s=time_budget_s,
        solver_log=solver_log,
        started=started,
        record_phases=True,
    )
    result["objective"] = {
        "minimize": minimize,
        "emission_cap_kgco2e": emission_cap_kgco2e,
        "cost_cap_vnd": None if cost_cap_vnd is None else str(Fraction(cost_cap_vnd)),
        "payload_emission_cap_applied": False,
    }
    return result


class _Phases:
    """Wall-clock split of one solve; calls ``monotonic`` only when ``enabled``.

    ``solve_plan`` leaves it disabled so its clock use, result shape and determinism
    stay exactly as before; the offline epsilon path turns it on.
    """

    def __init__(self, enabled, started):
        self.enabled, self.started, self.last = enabled, started, started
        self.seconds = {}

    def mark(self, name):
        if self.enabled:
            now = monotonic()
            self.seconds[name] = now - self.last
            self.last = now

    def finish(self, execution):
        """Close the last phase; ``elapsed_s`` then equals the sum of the phases."""
        if self.enabled:
            self.mark("post_checks")
            execution["phase_s"] = dict(self.seconds)
            execution["elapsed_s"] = self.last - self.started


def _solve(
    problem,
    *,
    minimize,
    emission_cap,
    cost_cap,
    time_budget_s,
    solver_log,
    started,
    record_phases,
):
    phases = _Phases(record_phases, started)
    phases.mark("prepare")  # prepare_problem ran before _solve was entered
    payload = problem.payload
    m = problem.model
    shipments, trips = m["shipments"], m["trips"]
    pairs = {(p["shipment"], p["trip"]): p for p in m["pairs"]}
    solver = pywraplp.Solver.CreateSolver("SCIP")
    if solver is None:
        raise RuntimeError("SCIP MIP backend unavailable; no fallback or mock solver")
    solver.SetNumThreads(1)
    parameters = "\n".join(
        [f"{key} = {value}" for key, value in SOLVER_TOLERANCES.items()]
        + [f"randomization/randomseedshift = {payload['seed']}"]
    )
    if not solver.SetSolverSpecificParametersAsString(parameters):
        raise RuntimeError("SCIP rejected required precision/seed parameters")
    if solver_log:
        solver.EnableOutput()
    y = {s["id"]: solver.BoolVar(f"y_{i}") for i, s in enumerate(shipments)}
    z = {t["id"]: solver.BoolVar(f"z_{j}") for j, t in enumerate(trips)}
    x = {
        (s["id"], t["id"]): solver.BoolVar(f"x_{i}_{j}")
        for i, s in enumerate(shipments)
        for j, t in enumerate(trips)
    }
    costs, emissions = [], []
    for s in shipments:
        sid = s["id"]
        solver.Add(y[sid] + solver.Sum(x[sid, t["id"]] for t in trips) == 1)
        amount, co2 = assignment_values(s)
        costs.append((y[sid], scaled_cost(amount)))
        emissions.append(co2 * y[sid])
        for t in trips:
            tid = t["id"]
            p, variable = pairs[sid, tid], x[sid, tid]
            if not problem.eligible(s, t, p):
                solver.Add(variable == 0)
            solver.Add(variable <= z[tid])
            amount, co2 = assignment_values(s, p)
            costs.append((variable, scaled_cost(amount)))
            emissions.append(co2 * variable)
    for t in trips:
        tid = t["id"]
        solver.Add(
            solver.Sum((s["n20"] + 2 * s["n40"]) * x[s["id"], tid] for s in shipments)
            <= t["capacity_teu"] * z[tid]
        )
        solver.Add(z[tid] <= solver.Sum(x[s["id"], tid] for s in shipments))
        # Redundant after conservative admission; never relax the producer's guard.
        solver.Add(
            solver.Sum(
                problem.external["shipment_gross"][s["id"]]["kg_per_lot"]
                * x[s["id"], tid]
                for s in shipments
            )
            <= problem.external["trip_weight_budgets"][tid][
                "available_container_gross_kg"
            ]
            * z[tid]
        )
        costs.append((z[tid], t["fixed_vnd"] * 10000))
    solver.Add(
        solver.Sum(z[t["id"]] for t in trips if t["chartered"])
        <= m["max_chartered_trips"]
    )
    if emission_cap is not None:
        solver.Add(solver.Sum(emissions) <= emission_cap)
    for lock in m.get("locks", []):
        variable = (
            y[lock["shipment"]]
            if lock["option"] == "ROAD"
            else x[lock["shipment"], lock["option"]]
        )
        solver.Add(variable == 1)
    divisor = reduce(gcd, (c for _, c in costs), 0) or 1
    # Integral scaling removes rational penalties; bound the double-backed MIP range.
    require(
        sum(c // divisor for _, c in costs) <= 2**40,
        "objective exceeds supported exact-scaled solver range",
    )
    require(
        sum(s["n20"] + 2 * s["n40"] + s["truck_kgco2e"] for s in shipments)
        + sum(p["kgco2e"] for p in pairs.values())
        <= 2**40,
        "constraint sum exceeds solver range",
    )
    require(
        sum(row["kg_per_lot"] for row in problem.external["shipment_gross"].values())
        <= 2**40,
        "gross sum exceeds solver range",
    )
    scaled_costs = solver.Sum((c // divisor) * variable for variable, c in costs)
    if cost_cap is not None:
        # LHS is an integer at any integral point, so flooring the exact cap is exact;
        # clamping at the all-in sum keeps the row inside the guarded range.
        cap_scaled = (cost_cap * 10000 / divisor).__floor__()
        solver.Add(scaled_costs <= min(cap_scaled, sum(c // divisor for _, c in costs)))
    if minimize == "cost":
        solver.Minimize(scaled_costs)
    else:
        solver.Minimize(solver.Sum(emissions))
    remaining_ms = int((time_budget_s - (monotonic() - started)) * 1000)
    phases.mark("model")
    status = pywraplp.Solver.NOT_SOLVED
    if remaining_ms > 0:
        solver.SetTimeLimit(remaining_ms)
        status = solver.Solve()
    phases.mark("solve")
    statuses = {
        pywraplp.Solver.OPTIMAL: "OPTIMAL",
        pywraplp.Solver.FEASIBLE: "FEASIBLE",
        pywraplp.Solver.INFEASIBLE: "INFEASIBLE",
        pywraplp.Solver.NOT_SOLVED: "TIMEOUT",
    }
    if status not in statuses:
        raise RuntimeError(f"MIP backend failed with status {status}; not infeasible")
    result = {
        "contract_version": "f5-offline.1",
        "scenario_id": payload["scenario_id"],
        "data_status": "synthetic",
        "solver_version": f"ortools {ortools.__version__}; {solver.SolverVersion()}",
        "solve_status": statuses[status],
        "assignments": [],
        "opened_trip_costs": [],
        "metrics": None,
        "diagnostics": [],
        "execution": {
            "elapsed_s": monotonic() - started,
            "seed": payload["seed"],
            "time_budget_s": time_budget_s,
            "objective_scale": (
                f"10000/{divisor}" if minimize == "cost" else "1 (kgCO2e)"
            ),
            "solver_status_code": status,
            "solver_invoked": remaining_ms > 0,
        },
    }
    if status not in (pywraplp.Solver.OPTIMAL, pywraplp.Solver.FEASIBLE):
        # No incumbent, so nothing is proven optimal; INFEASIBLE is the solver's claim.
        result["execution"]["optimality"] = {
            "claimed_by_solver": result["solve_status"],
            "proven_optimal": False,
            "reason": "no incumbent",
        }
        phases.finish(result["execution"])
        return result
    if not solver.VerifySolution(1e-7, False):
        raise RuntimeError("MIP incumbent failed solver verification")
    values = [v.solution_value() for v in [*y.values(), *x.values(), *z.values()]]
    if any(min(abs(v), abs(v - 1)) > 1e-7 for v in values):
        raise RuntimeError("non-integral incumbent")
    total, co2_total = Fraction(0), 0
    for s in shipments:
        selected = [t for t in trips if x[s["id"], t["id"]].solution_value() > 0.5]
        road = y[s["id"]].solution_value() > 0.5
        if int(road) + len(selected) != 1:
            raise RuntimeError("incumbent violates whole-shipment coverage")
        trip = selected[0]["id"] if selected else None
        pair = pairs[s["id"], trip] if trip else None
        amount, co2 = assignment_values(s, pair)
        probability = None
        if pair is not None:
            bps = pair["p_bps"]
            probability = f"{bps // 10000}.{bps % 10000:04d}"
        result["assignments"].append(
            {
                "shipment_id": s["id"],
                "option": "ROAD" if road else "MULTIMODAL",
                "trip_id": trip,
                "assignment_cost_vnd": str(amount),
                "co2e_kg": str(co2),
                "miss_probability": probability,
            }
        )
        total += amount
        co2_total += co2
    for t in trips:
        if z[t["id"]].solution_value() > 0.5:
            result["opened_trip_costs"].append(
                {"trip_id": t["id"], "cost_vnd": str(t["fixed_vnd"])}
            )
            total += t["fixed_vnd"]
    result["metrics"] = {"total_cost_vnd": str(total), "total_co2e_kg": str(co2_total)}
    result["verification"] = validate_plan(
        problem, result, emission_cap_kgco2e=emission_cap, cost_cap_vnd=cost_cap
    )
    if result["verification"]["violations"]:
        raise RuntimeError(
            f"invalid MIP incumbent: {result['verification']['violations']}"
        )
    expected = total * 10000 / divisor if minimize == "cost" else Fraction(co2_total)
    solver_objective = solver.Objective().Value()
    if expected.denominator != 1 or abs(
        solver_objective - expected.numerator
    ) > objective_tolerance(max(abs(float(expected)), abs(solver_objective))):
        raise RuntimeError("solver objective failed exact reconstruction")
    best_bound = solver.Objective().BestBound()
    evidence = optimality_evidence(
        claimed=result["solve_status"],
        objective=expected.numerator,
        solver_objective=solver_objective,
        best_bound=best_bound,
        unit=Fraction(divisor, 10000) if minimize == "cost" else Fraction(1),
    )
    if result["solve_status"] == "OPTIMAL" and not evidence["proven_optimal"]:
        raise RuntimeError(
            "solver reported OPTIMAL but the best bound does not prove it "
            f"(objective {expected.numerator}, best bound {best_bound})"
        )
    result["execution"].update(
        elapsed_s=monotonic() - started,
        objective_scaled=str(expected.numerator),
        solver_best_bound_scaled=best_bound,
        branch_and_bound_nodes=solver.nodes(),
        optimality=evidence,
    )
    phases.finish(result["execution"])
    return result
