"""Run cheapest / green / balanced and the trade-off sweep; write an evidence file.

Usage (from services/optimizer):
    python scripts/run_multiobjective_synthetic.py
    (optional: --out evidence/multiobjective-synthetic-v1.json)

Inputs are read-only: the hash-pinned BASE CONTROL research input (synthetic) and F7
generated synthetic instances. delta/epsilon below are EXPLICIT EXAMPLE values for an
offline comparison (PROPOSED), not an approved policy. Timings are local wall-clock.
"""

import argparse
import json
import platform
import time
from pathlib import Path
from typing import Any

import ortools

from bargelink_optimizer.evidence_provenance import provenance
from bargelink_optimizer.f7_benchmark import generate_instance
from bargelink_optimizer.milp import solve_plan
from bargelink_optimizer.multiobjective import pareto_front, solve_mode
from bargelink_optimizer.research_base import load_base

ROOT = Path(__file__).resolve().parents[3]
EXAMPLE_DELTA_VND = 500_000  # PROPOSED example only
PERF_SIZES = (10, 60, 120)
PERF_SEED = 20261117


def row(name: str, result: dict[str, Any], elapsed: float) -> dict[str, Any]:
    out: dict[str, Any] = {
        "mode": name,
        "status": result["status"],
        "parameters": result["parameters"],
        "constraints": result["constraints"],
        "reference": result["reference"],
        "objective": result["objective"],
        "stages": [
            {k: v for k, v in s.items() if k not in ("elapsed_s", "phase_s")}
            for s in result["stages"]
        ],
        "lexicographic_checks": result["lexicographic_checks"],
        "wall_s": round(elapsed, 3),
        "budget_status": result["budget"]["status"],
        "emission_data": result["emission_data"],
    }
    if result["summary"]:
        sm, em = result["summary"], result["summary"]["emissions"]
        out["result"] = {
            "total_cost_vnd": sm["total_cost_vnd"],
            "total_co2e_kg": sm["total_co2e_kg"],
            "road_teu": em["road_teu"],
            "barge_teu": em["barge_teu"],
            "road_lots": em["road_lots"],
            "barge_lots": em["barge_lots"],
            "kgco2e_per_teu": em["kgco2e_per_teu"],
            "opened_trips": sm["opened_trips"],
            "expected_penalty_vnd": sm["expected_penalty_vnd"],
            "max_assigned_p_bps": sm["max_assigned_p_bps"],
            "beta_bps": sm["beta_bps"],
            "allocation": {
                a["shipment_id"]: a["trip_id"] or "ROAD"
                for a in result["plan"]["assignments"]
            },
        }
    return out


def timed(call: Any) -> tuple[Any, float]:
    started = time.perf_counter()
    value = call()
    return value, time.perf_counter() - started


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", default="evidence/multiobjective-synthetic-v1.json")
    args = parser.parse_args()
    payload, external, loading, base_input_sha256 = load_base(ROOT)
    common = {
        "external_checks": external,
        "icd_loading_checks": loading,
        "allow_synthetic": True,
    }
    cap = payload["model"]["emission_cap_kgco2e"]
    base_plan, base_s = timed(lambda: solve_plan(payload, **common))
    modes = []
    for name, extra in [
        ("cheapest", {}),
        ("green", {"delta_vnd": EXAMPLE_DELTA_VND}),
        ("balanced", {"epsilon_kgco2e": cap}),
    ]:
        result, elapsed = timed(
            lambda name=name, extra=extra: solve_mode(
                payload, mode=name, **extra, **common
            )
        )
        modes.append(row(name, result, elapsed))
    front, front_s = timed(lambda: pareto_front(payload, points=8, **common))
    perf = []
    for lots in PERF_SIZES:
        inst = generate_instance(lots, PERF_SEED)
        args_i = {
            "external_checks": inst.external,
            "icd_loading_checks": inst.loading,
            "allow_synthetic": True,
        }
        for name, extra in [
            ("cheapest", {}),
            ("green", {"delta_vnd": 10**7}),
            ("balanced", {"epsilon_kgco2e": 10**9}),
        ]:
            result, elapsed = timed(
                lambda name=name, extra=extra, inst=inst, args_i=args_i: solve_mode(
                    inst.payload, mode=name, time_budget_s=60, **extra, **args_i
                )
            )
            perf.append(
                {
                    "lots": lots,
                    "mode": name,
                    "status": result["status"],
                    "budget_status": result["budget"]["status"],
                    "wall_s": round(elapsed, 3),
                    "validation_s": round(result["budget"]["validation_s"], 3),
                    "solver_stages_s": round(result["budget"]["solver_stages_s"], 3),
                    "tie_break_s": round(result["budget"]["tie_break_s"], 3),
                    "stage_s": [
                        round(s.get("elapsed_s", 0.0), 3) for s in result["stages"]
                    ],
                    "stage_phase_s": [
                        {k: round(v, 3) for k, v in s.get("phase_s", {}).items()}
                        for s in result["stages"]
                    ],
                }
            )
    evidence = {
        "artifact": "TV1-08 multi-objective offline evidence (synthetic)",
        "data_status": "synthetic",
        "provenance": provenance(
            ROOT,
            script=Path(__file__),
            solver_version=base_plan["solver_version"],
            base_input_sha256=base_input_sha256,
        ),
        "inputs": {
            "base_control": "hash-pinned BASE CONTROL research input, read-only",
            "generated": f"F7 generator f7-gen.2, seed {PERF_SEED}",
        },
        "example_parameters": {
            "green_delta_vnd": EXAMPLE_DELTA_VND,
            "balanced_epsilon_kgco2e": cap,
            "balanced_epsilon_source": "BASE payload emission_cap_kgco2e (example)",
            "status": "PROPOSED example values, not an approved policy",
        },
        "solve_plan_base_control": {
            "status": base_plan["solve_status"],
            "total_cost_vnd": base_plan["metrics"]["total_cost_vnd"],
            "total_co2e_kg": base_plan["metrics"]["total_co2e_kg"],
            "payload_emission_cap_kgco2e": cap,
            "wall_s": round(base_s, 3),
        },
        "modes_base_control": modes,
        "pareto_base_control": {**front, "wall_s": round(front_s, 3)},
        "performance_generated": perf,
        "environment": {
            "python": platform.python_version(),
            "ortools": ortools.__version__,
            "platform": platform.platform(),
            "timing_note": "local wall-clock; not an SLA; not CI",
        },
    }
    out = Path(args.out)
    out.write_text(
        json.dumps(evidence, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
