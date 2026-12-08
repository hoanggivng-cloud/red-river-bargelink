"""Run the Monte Carlo pipeline on the SYNTHETIC fixture and write an evidence file.

    python scripts/run_mc_synthetic.py [--out evidence/mc-synthetic-v1.json]

Offline only (no HTTP). Inputs are tests/fixtures/mc (hand-authored, SYNTHETIC, not in
any approved dataset) and F7's seeded generator for the timing table. Timings are local
measurements on the machine named in the file, not an SLA.
"""

import argparse
import json
import platform
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tests"))

import numpy  # noqa: E402
from mc_support import SEED, load_fixture, uniform_time_model_for  # noqa: E402

from bargelink_optimizer.f7_benchmark import generate_instance  # noqa: E402
from bargelink_optimizer.risk_pipeline import plan_with_risk  # noqa: E402

LABEL = "SYNTHETIC - not operating data; not in the approved dataset catalog"


def fixture_run(season):
    payload, external, loading, model = load_fixture()
    out = plan_with_risk(
        payload,
        external_checks=external,
        icd_loading_checks=loading,
        time_model=model,
        season=season,
        seed=SEED,
        allow_synthetic=True,
    )
    post = out["post_evaluation"]
    return {
        "season": season,
        "pre_pairs": [
            {k: r[k] for k in ("shipment", "trip", "late_count", "p_bps", "p_bps_ci95")}
            for r in out["pre_risk"]["pairs"]
        ],
        "f5_status": out["f5_result"]["solve_status"],
        "f5_assignments": [
            {k: a[k] for k in ("shipment_id", "option", "trip_id", "miss_probability")}
            for a in out["f5_result"]["assignments"]
        ],
        "f5_total_cost_vnd": out["f5_result"]["metrics"]["total_cost_vnd"],
        "f5_violations": out["f5_result"]["verification"]["violations"],
        "post_lots": [
            {
                k: r.get(k)
                for k in ("shipment_id", "option", "trip_id", "pre_p_bps", "post_p_bps")
            }
            for r in post["lots"]
        ],
        "post_plan": post["plan"],
        "post_lots_exceeding_beta": post["r4_post_check"]["lots_exceeding_beta"],
    }


def timing_table():
    rows = []
    for n_lots in (10, 30, 60, 120):
        for seed in (20270101, 20270102):
            inst = generate_instance(n_lots, seed)
            out = plan_with_risk(
                inst.payload,
                external_checks=inst.external,
                icd_loading_checks=inst.loading,
                time_model=uniform_time_model_for(inst.payload),
                season="dry",
                seed=seed,
                allow_synthetic=True,
            )
            t = out["timing_s"]
            rows.append(
                {
                    "lots": n_lots,
                    "trips": len(inst.payload["model"]["trips"]),
                    "seed": seed,
                    "f5_status": out["f5_result"]["solve_status"],
                    **{
                        k: round(v, 3)
                        for k, v in t.items()
                        if k.endswith("monte_carlo")
                    },
                    "f5_solve": round(t["f5_solve"], 3),
                    "total": round(t["total"], 3),
                    "budget_status": out["budget"]["status"],
                }
            )
    return rows


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--out", default=str(HERE.parent / "evidence/mc-synthetic-v1.json")
    )
    parser.add_argument("--skip-timing", action="store_true")
    args = parser.parse_args()
    evidence = {
        "label": LABEL,
        "contract_version": "mc-risk.v1",
        "seed": SEED,
        "samples": {"pre_optimization": 1000, "post_optimization": 10000},
        "environment": {
            "python": platform.python_version(),
            "numpy": numpy.__version__,
            "machine": platform.platform(),
        },
        "fixture_runs": [fixture_run("dry"), fixture_run("wet")],
        "timing_note": "local wall-clock; MC(1k) + F5 core + MC(10k); not an SLA",
        "timing": [] if args.skip_timing else timing_table(),
    }
    Path(args.out).write_text(json.dumps(evidence, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {args.out}")


if __name__ == "__main__":
    main()
