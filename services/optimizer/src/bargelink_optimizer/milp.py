"""Research-only f5-offline.1 binary MILP using OR-Tools' bundled SCIP."""

from fractions import Fraction
from functools import reduce
from math import gcd
from time import monotonic

import ortools
from ortools.linear_solver import pywraplp

from .f5_input import assignment_values, prepare_problem, require
from .validator import validate_plan


def scaled_cost(amount: Fraction) -> int:
    scaled = amount * 10000
    require(scaled.denominator == 1, "cost cannot be scaled exactly")
    return scaled.numerator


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
    require(
        type(time_budget_s) is int and 1 <= time_budget_s <= 60,
        "budget must be 1..60 seconds",
    )
    problem = prepare_problem(
        payload, external_checks, icd_loading_checks, allow_synthetic=allow_synthetic
    )
    m = problem.model
    shipments, trips = m["shipments"], m["trips"]
    pairs = {(p["shipment"], p["trip"]): p for p in m["pairs"]}
    solver = pywraplp.Solver.CreateSolver("SCIP")
    if solver is None:
        raise RuntimeError("SCIP MIP backend unavailable; no fallback or mock solver")
    solver.SetNumThreads(1)
    parameters = (
        "limits/gap = 0\nlimits/absgap = 0\nnumerics/feastol = 1e-9\n"
        f"randomization/randomseedshift = {payload['seed']}"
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
    solver.Add(solver.Sum(emissions) <= m["emission_cap_kgco2e"])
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
    solver.Minimize(solver.Sum((c // divisor) * variable for variable, c in costs))
    remaining_ms = int((time_budget_s - (monotonic() - started)) * 1000)
    status = pywraplp.Solver.NOT_SOLVED
    if remaining_ms > 0:
        solver.SetTimeLimit(remaining_ms)
        status = solver.Solve()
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
            "objective_scale": f"10000/{divisor}",
            "solver_status_code": status,
            "solver_invoked": remaining_ms > 0,
        },
    }
    if status not in (pywraplp.Solver.OPTIMAL, pywraplp.Solver.FEASIBLE):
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
    result["verification"] = validate_plan(problem, result)
    if result["verification"]["violations"]:
        raise RuntimeError(
            f"invalid MIP incumbent: {result['verification']['violations']}"
        )
    expected = total * 10000 / divisor
    if (
        expected.denominator != 1
        or abs(solver.Objective().Value() - expected.numerator) > 1e-5
    ):
        raise RuntimeError("solver objective failed exact reconstruction")
    result["execution"].update(
        elapsed_s=monotonic() - started,
        objective_scaled=str(expected.numerator),
        solver_best_bound_scaled=solver.Objective().BestBound(),
        branch_and_bound_nodes=solver.nodes(),
    )
    return result
