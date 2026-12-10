"""Offline cheapest / balanced / green and a cost-CO2e trade-off sweep (epsilon method).

Orchestration only. Every solve is ``milp.solve_epsilon`` -- the single F5 MILP model
(same variables, R1-R6 incl. R4 risk, same cost and CO2e coefficients). There is no
second solver, no weighted sum and no heuristic. Not reachable over HTTP: HTTP v1
accepts ``cheapest`` only and keeps calling ``milp.solve_plan`` unchanged.

C = expected cost of the F5 objective (road + barge + fixed trip + expected penalty).
E = total kgCO2e, the same E as R7 (see ``emissions.py``).

* cheapest : min C                      ; then min E s.t. C <= C*        (tie-break)
* green    : C_min = min C ; min E s.t. C <= C_min + delta ; then min C s.t. E <= E*
* balanced : min C s.t. E <= epsilon    ; then min E s.t. C <= C*, E <= epsilon

The second (and third) stage is the lexicographic step of the epsilon-constraint
method: it only breaks ties and guarantees a non-dominated plan; it never trades one
objective against the other. The payload's ``emission_cap_kgco2e`` is NOT applied in
these modes (cheapest per the proposal has no R7; balanced's epsilon IS the R7 cap;
green bounds cost instead) -- every result states which caps were imposed.

Each stage has a ``role`` and the mode result has an ``objective`` block that keeps the
three apart, so a reader never mistakes the tie-break for the goal of the mode:

* ``primary``    the optimisation objective of the mode (cheapest: min C; balanced:
                 min C s.t. E <= epsilon; green: min E s.t. C <= C_min + delta);
* ``reference``  green only: ``c_min``, which fixes the cost cap C_min + delta;
* ``tie_break``  the lexicographic stage; it must leave the primary value unchanged,
                 which is checked (``lexicographic_checks``) and fails closed.

``delta_vnd`` and ``epsilon_kgco2e`` are explicit caller values. No official value or
balanced policy exists yet: results carry ``policy_status = PROPOSED``.

Fail-closed: a mode returns a plan only when every stage is OPTIMAL *with evidence*
(``milp.optimality_evidence``: exact integer objective against the solver's best bound)
and the lexicographic invariants hold. A stage the solver reports as ``FEASIBLE`` is
never promoted. Mode status:

* ``OPTIMAL``      every stage proved optimal;
* ``INFEASIBLE``   the FIRST stage is infeasible: no plan satisfies R1-R6 and the stated
                   cap (no cap is relaxed). Later stages are feasible by construction,
                   so an INFEASIBLE there is reported as ``SOLVER_ERROR``;
* ``TIMEOUT``      the budget ran out: a stage was not started (< 1 s left) or stopped
                   with an unproven incumbent (stage status ``FEASIBLE``);
* ``SOLVER_ERROR`` the MIP backend or a post-solve check failed (stage ``error`` text),
                   an OPTIMAL stage came without optimality evidence, or a
                   lexicographic invariant did not hold.
Invalid input still raises ``ValueError`` before any solve.

Time: ``time_budget_s`` (1..60) is ONE budget per mode call, started on entry; every
stage gets only the whole seconds left (at most 60) and is not started below 1 s.
Solver post-checks cannot be pre-empted, so ``budget.status`` reports ``EXCEEDED`` when
the measured total ran over -- the solve status itself is not downgraded or hidden.
``budget`` also splits the time: input validation, the solver stages in total and the
tie-break stage alone.
"""

import math
from fractions import Fraction
from time import monotonic
from typing import Any

from .emissions import emission_data_audit, plan_emissions
from .f5_input import validate_payload
from .milp import solve_epsilon

CONTRACT = "f5-multiobjective.offline-0"  # PROPOSED internal shape, not an API
MODES = ("cheapest", "balanced", "green")
POLICY_STATUS = "PROPOSED: explicit offline value, no approved delta/epsilon policy"
MAX_BUDGET_S = 60  # per mode call and per solve stage, as for solve_plan
PARETO_MAX_BUDGET_S = 3600  # PROPOSED offline cap for a whole sweep; not an API limit
PARETO_MIN_POINTS, PARETO_MAX_POINTS = 2, 10
ROLES = ("primary", "reference", "tie_break")
EVIDENCE_KEYS = (
    "claimed_by_solver",
    "proven_optimal",
    "bound_closes_gap",
    "bound_consistent",
    "objective",
    "best_bound",
    "absolute_gap",
    "tolerance_scaled",
)
DEFINITIONS = {
    "cheapest": "min C (no emission cap); tie-break: min E among plans with C = C*",
    "balanced": (
        "min C s.t. E <= epsilon_kgco2e; tie-break: min E among plans with C = C*"
    ),
    "green": (
        "min E s.t. C <= C_min + delta_vnd; tie-break: min C among plans with E = E*"
    ),
}


def _exact_nonnegative(value: Any, name: str) -> Fraction:
    if type(value) not in (int, Fraction) or value < 0:
        raise ValueError(f"{name} must be a nonnegative exact int or Fraction")
    return Fraction(value)


def _check_budget(value: Any, upper: int = MAX_BUDGET_S) -> int:
    if type(value) is not int or not 1 <= value <= upper:
        raise ValueError(f"time_budget_s must be an int in 1..{upper}")
    return int(value)


class _Stages:
    """Runs solve_epsilon stages inside one total wall-clock deadline."""

    def __init__(self, inputs: dict[str, Any], deadline: float) -> None:
        self.inputs = inputs
        self.deadline = deadline
        self.log: list[dict[str, Any]] = []
        self.solved: dict[str, dict[str, Any]] = {}

    def run(
        self,
        name: str,
        role: str,
        minimize: str,
        emission_cap: int | None,
        cost_cap: Fraction | None,
    ) -> dict[str, Any] | None:
        remaining = math.floor(self.deadline - monotonic())
        row: dict[str, Any] = {
            "stage": name,
            "role": role,
            "minimize": minimize,
            "emission_cap_kgco2e": emission_cap,
            "cost_cap_vnd": None if cost_cap is None else str(cost_cap),
        }
        self.log.append(row)
        if remaining < 1:
            row.update(solve_status="TIMEOUT", solver_invoked=False)
            return None
        row["time_budget_s"] = min(remaining, MAX_BUDGET_S)
        try:
            result: dict[str, Any] = solve_epsilon(
                **self.inputs,
                minimize=minimize,
                emission_cap_kgco2e=emission_cap,
                cost_cap_vnd=cost_cap,
                time_budget_s=row["time_budget_s"],
            )
        except RuntimeError as error:  # backend failure or failed post-solve check
            row.update(
                solve_status="SOLVER_ERROR", solver_invoked=True, error=str(error)
            )
            return None
        metrics = result["metrics"] or {}
        execution = result["execution"]
        evidence = execution.get("optimality")
        row.update(
            solve_status=result["solve_status"],
            solver_invoked=execution["solver_invoked"],
            total_cost_vnd=metrics.get("total_cost_vnd"),
            total_co2e_kg=metrics.get("total_co2e_kg"),
            elapsed_s=execution["elapsed_s"],
            optimality=(
                None
                if evidence is None
                else {k: evidence.get(k) for k in EVIDENCE_KEYS}
            ),
        )
        if execution.get("phase_s") is not None:
            row["phase_s"] = execution["phase_s"]
        if result["solve_status"] != "OPTIMAL":
            return None
        if evidence is None or evidence.get("proven_optimal") is not True:
            # Never let an unproven OPTIMAL become a plan, whatever produced it.
            row.update(
                solve_status="SOLVER_ERROR",
                error="stage reported OPTIMAL without optimality evidence",
            )
            return None
        self.solved[name] = result
        return result


def plan_summary(payload: dict[str, Any], result: dict[str, Any]) -> dict[str, Any]:
    """Cost, CO2e, ROAD/barge TEU and risk of one plan (F7/F11 row shape)."""
    m = payload["model"]
    shipments = {s["id"]: s for s in m["shipments"]}
    pairs = {(p["shipment"], p["trip"]): p for p in m["pairs"]}
    co2 = plan_emissions(payload, result)
    if Fraction(result["metrics"]["total_co2e_kg"]) != co2["total_kgco2e"]:
        raise RuntimeError("solver CO2e differs from the independent recomputation")
    penalty = Fraction(0)
    risks = []
    for row in result["assignments"]:
        if row["option"] != "MULTIMODAL":
            continue
        s = shipments[row["shipment_id"]]
        bps = pairs[s["id"], row["trip_id"]]["p_bps"]
        risks.append(bps)
        penalty += Fraction(
            (s["n20"] + s["n40"]) * s["penalty_vnd_per_container"] * bps, 10000
        )
    return {
        "total_cost_vnd": result["metrics"]["total_cost_vnd"],
        "total_co2e_kg": result["metrics"]["total_co2e_kg"],
        "expected_penalty_vnd": str(penalty),
        "max_assigned_p_bps": max(risks) if risks else None,
        "beta_bps": m["beta_bps"],
        "opened_trips": sorted(r["trip_id"] for r in result["opened_trip_costs"]),
        "emissions": co2,
    }


def _mode_status(log: list[dict[str, Any]]) -> tuple[str, dict[str, Any] | None]:
    for index, stage in enumerate(log):
        raw = stage["solve_status"]
        if raw == "OPTIMAL":
            continue
        if raw == "INFEASIBLE":
            return ("INFEASIBLE" if index == 0 else "SOLVER_ERROR"), stage
        if raw in ("TIMEOUT", "FEASIBLE"):
            return "TIMEOUT", stage
        return "SOLVER_ERROR", stage
    return "OPTIMAL", None


def _value(row: dict[str, Any]) -> Fraction:
    key = "total_cost_vnd" if row["minimize"] == "cost" else "total_co2e_kg"
    return Fraction(row[key])


def _stage_objective(row: dict[str, Any] | None) -> dict[str, Any] | None:
    """What one stage optimised, under which caps, and the value it reached."""
    if row is None:
        return None
    solved = row["solve_status"] == "OPTIMAL"
    cost = row["minimize"] == "cost"
    return {
        "stage": row["stage"],
        "minimize": row["minimize"],
        "unit": "VND" if cost else "kgCO2e",
        "emission_cap_kgco2e": row["emission_cap_kgco2e"],
        "cost_cap_vnd": row["cost_cap_vnd"],
        "solve_status": row["solve_status"],
        "value": str(_value(row)) if solved else None,
    }


def objective_block(mode: str, log: list[dict[str, Any]]) -> dict[str, Any]:
    """Primary objective, tie-break and (green) reference of a mode, kept separate.

    ``minimize`` of the plan's last solve is the tie-break for every mode, so it is
    reported here under ``tie_break`` and never as the mode's goal.
    """
    by_role = {row["role"]: row for row in log}
    return {
        "mode": mode,
        "definition": DEFINITIONS[mode],
        "primary": _stage_objective(by_role.get("primary")),
        "reference": _stage_objective(by_role.get("reference")),
        "tie_break": _stage_objective(by_role.get("tie_break")),
        "tie_break_changes_primary": False,
        "payload_emission_cap_applied": False,
    }


def lexicographic_checks(
    mode: str, log: list[dict[str, Any]], solved: dict[str, dict[str, Any]]
) -> list[dict[str, Any]]:
    """Invariants the exact optimum of each stage must satisfy; all must hold.

    Stage ``k+1`` is stage ``k`` plus a constraint that the stage-``k`` plan already
    meets, so the tie-break must keep the primary value exactly and can only improve the
    secondary one. A violation means the proof or the model is inconsistent.
    """
    names = [row["stage"] for row in log]
    rows = {
        name: {
            "cost": Fraction(solved[name]["metrics"]["total_cost_vnd"]),
            "co2e": Fraction(solved[name]["metrics"]["total_co2e_kg"]),
        }
        for name in names
    }
    checks: list[tuple[str, bool]] = []
    if mode == "green":
        reference, primary, tie = (rows[n] for n in names)
        cap = Fraction(log[1]["cost_cap_vnd"])
        checks += [
            (
                "primary_cost_between_c_min_and_cap",
                reference["cost"] <= primary["cost"] <= cap,
            ),
            ("primary_co2e_not_above_c_min_plan", primary["co2e"] <= reference["co2e"]),
            ("tie_break_keeps_primary_co2e", tie["co2e"] == primary["co2e"]),
            (
                "tie_break_cost_between_c_min_and_primary",
                reference["cost"] <= tie["cost"] <= primary["cost"],
            ),
        ]
    else:
        primary, tie = (rows[n] for n in names)
        checks += [
            ("tie_break_keeps_primary_cost", tie["cost"] == primary["cost"]),
            ("tie_break_co2e_not_above_primary", tie["co2e"] <= primary["co2e"]),
        ]
        if mode == "balanced":
            epsilon = log[0]["emission_cap_kgco2e"]
            checks.append(
                (
                    "epsilon_holds_in_both_stages",
                    max(primary["co2e"], tie["co2e"]) <= epsilon,
                )
            )
    return [{"check": name, "holds": holds} for name, holds in checks]


def solve_mode(
    payload: dict[str, Any],
    *,
    external_checks: dict[str, Any],
    icd_loading_checks: list[dict[str, Any]],
    mode: str,
    allow_synthetic: bool = False,
    delta_vnd: int | Fraction | None = None,
    epsilon_kgco2e: int | None = None,
    time_budget_s: int = 45,
) -> dict[str, Any]:
    """Solve one objective mode on the single F5 model; see the module docstring."""
    started = monotonic()
    budget = _check_budget(time_budget_s)
    return _solve_mode(
        payload,
        external_checks=external_checks,
        icd_loading_checks=icd_loading_checks,
        mode=mode,
        allow_synthetic=allow_synthetic,
        delta_vnd=delta_vnd,
        epsilon_kgco2e=epsilon_kgco2e,
        started=started,
        deadline=started + budget,
    )


def _solve_mode(
    payload: dict[str, Any],
    *,
    external_checks: dict[str, Any],
    icd_loading_checks: list[dict[str, Any]],
    mode: str,
    allow_synthetic: bool,
    delta_vnd: int | Fraction | None,
    epsilon_kgco2e: int | None,
    started: float,
    deadline: float,
) -> dict[str, Any]:
    if mode not in MODES:
        raise ValueError(f"mode must be one of {MODES}")
    delta: Fraction | None = None
    epsilon: int | None = None
    if mode == "green":
        delta = _exact_nonnegative(delta_vnd, "delta_vnd")
    elif delta_vnd is not None:
        raise ValueError("delta_vnd applies to green only")
    if mode == "balanced":
        if type(epsilon_kgco2e) is not int or epsilon_kgco2e < 0:
            raise ValueError("epsilon_kgco2e must be a nonnegative int (kgCO2e)")
        epsilon = epsilon_kgco2e
    elif epsilon_kgco2e is not None:
        raise ValueError("epsilon_kgco2e applies to balanced only")
    validation_started = monotonic()
    validated = validate_payload(payload, allow_synthetic=allow_synthetic)
    validation_s = monotonic() - validation_started
    stages = _Stages(
        {
            "payload": payload,
            "external_checks": external_checks,
            "icd_loading_checks": icd_loading_checks,
            "allow_synthetic": allow_synthetic,
        },
        deadline,
    )
    reference: dict[str, Any] = {}
    plan: dict[str, Any] | None = None
    if mode == "cheapest":
        first = stages.run("min_cost", "primary", "cost", None, None)
        if first is not None:
            c_star = Fraction(first["metrics"]["total_cost_vnd"])
            plan = stages.run(
                "tie_break_min_co2e", "tie_break", "emissions", None, c_star
            )
    elif mode == "green":
        assert delta is not None
        first = stages.run("c_min", "reference", "cost", None, None)
        if first is not None:
            c_min = Fraction(first["metrics"]["total_cost_vnd"])
            cap = c_min + delta
            reference.update(c_min_vnd=str(c_min), cost_cap_vnd=str(cap))
            second = stages.run("min_co2e", "primary", "emissions", None, cap)
            if second is not None:
                e_star = int(Fraction(second["metrics"]["total_co2e_kg"]))
                plan = stages.run(
                    "tie_break_min_cost", "tie_break", "cost", e_star, cap
                )
    else:
        assert epsilon is not None
        first = stages.run("min_cost", "primary", "cost", epsilon, None)
        if first is not None:
            c_star = Fraction(first["metrics"]["total_cost_vnd"])
            plan = stages.run(
                "tie_break_min_co2e", "tie_break", "emissions", epsilon, c_star
            )
    status, failed = _mode_status(stages.log)
    checks: list[dict[str, Any]] = []
    summary = None
    if failed is None and plan is not None:
        checks = lexicographic_checks(mode, stages.log, stages.solved)
        broken = [c["check"] for c in checks if not c["holds"]]
        if broken:
            status = "SOLVER_ERROR"
            failed = {
                "stage": "lexicographic_check",
                "error": f"lexicographic invariant violated: {broken}",
            }
    if failed is None and plan is not None:
        try:
            summary = plan_summary(validated, plan)
        except RuntimeError as error:
            status, failed = "SOLVER_ERROR", {"stage": "summary", "error": str(error)}
    objective = objective_block(mode, stages.log)
    if plan is not None and failed is None:
        # The solve of the last stage is the tie-break; its own ``objective`` stays
        # available but the plan states the mode's objective first.
        plan = {**plan, "objective": objective, "final_stage": plan.get("objective")}
    elapsed = monotonic() - started
    return {
        "contract_version": CONTRACT,
        "mode": mode,
        "status": status,
        "failed_stage": None if failed is None else failed["stage"],
        "data_status": validated["data_status"],
        "parameters": {
            "delta_vnd": None if delta is None else str(delta),
            "epsilon_kgco2e": epsilon,
            "policy_status": POLICY_STATUS if mode != "cheapest" else None,
        },
        "constraints": {
            "r1_r6": "enforced (incl. R4 p_bps <= beta_bps)",
            "payload_emission_cap_kgco2e": validated["model"]["emission_cap_kgco2e"],
            "payload_emission_cap_applied": False,
            "emission_cap_applied_kgco2e": epsilon,
            "cost_cap_applied_vnd": reference.get("cost_cap_vnd"),
        },
        "objective": objective,
        "reference": reference,
        "stages": stages.log,
        "lexicographic_checks": checks,
        "budget": {
            "total_s": deadline - started,
            "elapsed_s": elapsed,
            "status": "WITHIN_BUDGET" if monotonic() <= deadline else "EXCEEDED",
            "validation_s": validation_s,
            "solver_stages_s": sum(r.get("elapsed_s", 0.0) for r in stages.log),
            "tie_break_s": sum(
                r.get("elapsed_s", 0.0) for r in stages.log if r["role"] == "tie_break"
            ),
        },
        "emission_data": emission_data_audit(validated),
        "plan": plan if failed is None else None,
        "summary": summary,
    }


def pareto_front(
    payload: dict[str, Any],
    *,
    external_checks: dict[str, Any],
    icd_loading_checks: list[dict[str, Any]],
    points: int = 6,
    allow_synthetic: bool = False,
    time_budget_s: int = 45,
) -> dict[str, Any]:
    """Offline cost-CO2e sweep (F11): balanced at evenly spaced integer epsilons.

    Anchors: E_hi = CO2e of the cheapest plan; E_lo = min CO2e with no cost cap (green
    with unlimited delta). ``points`` epsilons from E_hi down to E_lo (both included,
    floored to whole kg, duplicates removed). The grid is an analysis choice, not a
    policy. Rows are what the solver returned; nothing is interpolated or drawn.

    ``time_budget_s`` (1..3600, offline) is ONE budget for the whole sweep, started on
    entry. Each mode call gets what is left (at most 60 s); once it is spent, the
    remaining epsilons are reported as ``TIMEOUT`` without starting a solver.
    """
    started = monotonic()
    if type(points) is not int or not PARETO_MIN_POINTS <= points <= PARETO_MAX_POINTS:
        raise ValueError(
            f"points must be an int in {PARETO_MIN_POINTS}..{PARETO_MAX_POINTS}"
        )
    deadline = started + _check_budget(time_budget_s, PARETO_MAX_BUDGET_S)
    base: dict[str, Any] = {
        "external_checks": external_checks,
        "icd_loading_checks": icd_loading_checks,
        "allow_synthetic": allow_synthetic,
    }

    def run(mode: str, **extra: Any) -> dict[str, Any]:
        now = monotonic()
        return _solve_mode(
            payload,
            mode=mode,
            delta_vnd=extra.get("delta_vnd"),
            epsilon_kgco2e=extra.get("epsilon_kgco2e"),
            started=now,
            deadline=min(deadline, now + MAX_BUDGET_S),
            **base,
        )

    validated = validate_payload(payload, allow_synthetic=allow_synthetic)
    cheapest = run("cheapest")
    # E_lo: min CO2e without any cost cap; cheapest's cost is a valid finite delta base.
    unbounded = sum(
        (s["n20"] + s["n40"])
        * max(
            [s["truck_vnd_per_container"]]
            + [
                p["multimodal_vnd_per_container"]
                + Fraction(s["penalty_vnd_per_container"] * p["p_bps"], 10000)
                for p in validated["model"]["pairs"]
                if p["shipment"] == s["id"]
            ]
        )
        for s in validated["model"]["shipments"]
    ) + sum(t["fixed_vnd"] for t in validated["model"]["trips"])
    greenest = run("green", delta_vnd=Fraction(unbounded))
    out: dict[str, Any] = {
        "contract_version": CONTRACT,
        "analysis": "epsilon-constraint sweep (balanced mode), offline F11",
        "data_status": validated["data_status"],
        "policy_status": POLICY_STATUS,
        "emission_data": emission_data_audit(validated),
        "anchors": {"cheapest": cheapest["status"], "min_co2e": greenest["status"]},
        "rows": [],
    }

    def finish(status: str) -> dict[str, Any]:
        elapsed = monotonic() - started
        out["status"] = status
        out["budget"] = {
            "total_s": deadline - started,
            "elapsed_s": elapsed,
            "status": "WITHIN_BUDGET" if monotonic() <= deadline else "EXCEEDED",
        }
        return out

    if cheapest["status"] != "OPTIMAL" or greenest["status"] != "OPTIMAL":
        return finish("ANCHOR_NOT_OPTIMAL")
    e_hi = int(Fraction(cheapest["summary"]["total_co2e_kg"]))
    e_lo = int(Fraction(greenest["summary"]["total_co2e_kg"]))
    epsilons = sorted(
        {e_lo + (e_hi - e_lo) * i // (points - 1) for i in range(points)},
        reverse=True,
    )
    out["anchors"].update(e_hi_kgco2e=e_hi, e_lo_kgco2e=e_lo, epsilons=epsilons)
    for eps in epsilons:
        res = run("balanced", epsilon_kgco2e=eps)
        row: dict[str, Any] = {"epsilon_kgco2e": eps, "status": res["status"]}
        if res["summary"] is not None:
            sm = res["summary"]
            em = sm["emissions"]
            row.update(
                total_cost_vnd=sm["total_cost_vnd"],
                total_co2e_kg=sm["total_co2e_kg"],
                road_teu=em["road_teu"],
                barge_teu=em["barge_teu"],
                road_lots=em["road_lots"],
                barge_lots=em["barge_lots"],
                kgco2e_per_teu=em["kgco2e_per_teu"],
                opened_trips=sm["opened_trips"],
                expected_penalty_vnd=sm["expected_penalty_vnd"],
                max_assigned_p_bps=sm["max_assigned_p_bps"],
            )
        out["rows"].append(row)
    solved = [r for r in out["rows"] if r["status"] == "OPTIMAL"]
    for r in solved:
        c, e = Fraction(r["total_cost_vnd"]), Fraction(r["total_co2e_kg"])
        r["dominated"] = any(
            Fraction(o["total_cost_vnd"]) <= c
            and Fraction(o["total_co2e_kg"]) <= e
            and (Fraction(o["total_cost_vnd"]), Fraction(o["total_co2e_kg"])) != (c, e)
            for o in solved
        )
    if len(solved) == len(out["rows"]):
        return finish("OPTIMAL")
    return finish("PARTIAL" if solved else "NO_POINT_SOLVED")
