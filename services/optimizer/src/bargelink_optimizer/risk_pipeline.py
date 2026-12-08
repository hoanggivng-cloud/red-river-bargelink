"""Offline weekly pipeline: MC (1,000) -> F5 MILP core -> MC (10,000 new samples).

Glue only. The solver is ``milp.solve_plan`` -- the one F5 core; there is no second
solver, validator or input model here. This module is NOT wired into the HTTP service:
the service still admits only the hash-pinned BASE CONTROL input.

Total time budget (offline control, not an SLA):

* ``total_budget_s`` (1..60) covers pre-MC + F5 + post-MC.
* After pre-MC, F5 gets ``floor(total - elapsed - post_reserve)`` seconds, capped by
  ``solver_budget_s``; ``post_reserve`` is an estimate scaled from the measured pre-MC
  time (``post_samples / pre_samples`` x pre time + 1 s). If fewer than 1 s remain, F5
  is NOT called.
* Post-MC is skipped when the budget is already spent after F5.
* The returned ``budget.status`` is ``WITHIN_BUDGET`` only when the measured total is
  within ``total_budget_s``; otherwise ``EXCEEDED`` / ``EXHAUSTED_BEFORE_SOLVE`` /
  ``EXHAUSTED_BEFORE_POST``. Results are never reported as within budget when they
  are not. Neither F5 (validation/post-checks) nor MC can be pre-empted mid-way, so an
  overrun is possible and is reported, not hidden.
"""

import math
from time import perf_counter
from typing import Any

from .milp import solve_plan
from .simulation import (
    POST_SAMPLES,
    PRE_SAMPLES,
    apply_pair_risk,
    estimate_pair_risk,
    evaluate_plan,
)

# Proposal target (weekly plan <= 60 s, <= 120 lots). Measured per run, never assumed.
WEEKLY_PLANNING_TARGET_S = 60
POST_RESERVE_MARGIN_S = 1.0  # PROPOSED fixed margin on top of the scaled estimate


def _check_budget(value: Any, name: str) -> int:
    if type(value) is not int or not 1 <= value <= WEEKLY_PLANNING_TARGET_S:
        raise ValueError(f"{name} must be an int in 1..{WEEKLY_PLANNING_TARGET_S}")
    return int(value)


def plan_with_risk(
    payload: dict[str, Any],
    *,
    external_checks: dict[str, Any],
    icd_loading_checks: list[dict[str, Any]],
    time_model: dict[str, Any],
    season: str,
    seed: int,
    pre_samples: int = PRE_SAMPLES,
    post_samples: int = POST_SAMPLES,
    total_budget_s: int = WEEKLY_PLANNING_TARGET_S,
    solver_budget_s: int = 45,
    allow_synthetic: bool = False,
) -> dict[str, Any]:
    total = _check_budget(total_budget_s, "total_budget_s")
    solver_cap = _check_budget(solver_budget_s, "solver_budget_s")
    started = perf_counter()
    pre = estimate_pair_risk(
        payload,
        time_model,
        season=season,
        seed=seed,
        n_samples=pre_samples,
        icd_loading_checks=icd_loading_checks,
        allow_synthetic=allow_synthetic,
    )
    pre_s = perf_counter() - started
    post_reserve = pre_s * post_samples / pre_samples + POST_RESERVE_MARGIN_S
    f5_budget = min(solver_cap, math.floor(total - pre_s - post_reserve))
    risky_payload = apply_pair_risk(
        payload,
        pre,
        time_model=time_model,
        season=season,
        icd_loading_checks=icd_loading_checks,
        allow_synthetic=allow_synthetic,
    )
    f5: dict[str, Any] | None = None
    post: dict[str, Any] | None = None
    status = "WITHIN_BUDGET"
    f5_s = post_s = 0.0
    if f5_budget < 1:
        status = "EXHAUSTED_BEFORE_SOLVE"
    else:
        f5_started = perf_counter()
        f5 = solve_plan(
            risky_payload,
            external_checks=external_checks,
            icd_loading_checks=icd_loading_checks,
            allow_synthetic=allow_synthetic,
            objective_mode="cheapest",
            time_budget_s=f5_budget,
        )
        f5_s = perf_counter() - f5_started
        if f5["solve_status"] in ("OPTIMAL", "FEASIBLE"):
            if perf_counter() - started >= total:
                status = "EXHAUSTED_BEFORE_POST"
            else:
                post_started = perf_counter()
                post = evaluate_plan(
                    risky_payload,
                    f5,
                    time_model,
                    season=season,
                    seed=seed,
                    n_samples=post_samples,
                    icd_loading_checks=icd_loading_checks,
                    allow_synthetic=allow_synthetic,
                )
                post_s = perf_counter() - post_started
    elapsed = perf_counter() - started
    if status == "WITHIN_BUDGET" and elapsed > total:
        status = "EXCEEDED"
    return {
        "pre_risk": pre,
        "f5_input_with_risk": risky_payload,
        "f5_result": f5,
        "post_evaluation": post,
        "budget": {
            "status": status,
            "total_budget_s": total,
            "solver_budget_cap_s": solver_cap,
            "f5_time_budget_s": f5_budget if f5 is not None else None,
            "post_reserve_estimate_s": post_reserve,
            "note": "offline control on measured wall time; not an SLA",
        },
        "timing_s": {
            "pre_monte_carlo": pre_s,
            "f5_solve": f5_s,
            "post_monte_carlo": post_s,
            "total": elapsed,
        },
    }
