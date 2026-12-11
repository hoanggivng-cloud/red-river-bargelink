"""Compatibility run of the 30 hybrid scenarios against the TV1 optimizer (read-only).

Uses TV1 code exactly as published (no change to TV1, no change to these scenarios):

1. ``f5_input.validate_payload``          schema, exact numbers, coverage, costs
2. ``simulation.validate_time_model``     mc-time-model.v1 (allow_synthetic)
3. ``simulation.estimate_pair_risk``      p_bps recomputed by TV1, must equal ours
4. ``f5_input.prepare_problem``           external + ICD prechecks, weight admission
5. ``multiobjective.solve_mode``          cheapest / balanced / green (if admitted)

    python run_tv1_compat.py --tv1-src <services/optimizer/src> --tv1-ref <commit>

Writes solver_results.csv and tv1_compat.json. Exported JSON is not solver success:
each row states which step passed and how a failure is classified:
INVALID_DATA, MISSING_PARAMETER, TV1_ADMISSION_REJECTION, NO_TRANSPORT_OPTION,
CORRECT_INFEASIBLE (solver proved no plan under the stated caps), SOLVER_ERROR/TIMEOUT.
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
import time
from pathlib import Path

PKG = Path(__file__).resolve().parent
HEADER = [
    "scenario_id",
    "tv1_ref",
    "validate_payload",
    "validate_time_model",
    "p_bps_match",
    "p_bps_pairs",
    "prepare_problem",
    "admission_detail",
    "mode",
    "solve_status",
    "classification",
    "total_cost_vnd",
    "total_co2e_kg",
    "road_lots",
    "barge_lots",
    "trips_opened",
    "chartered_opened",
    "violations",
    "elapsed_s",
]


def classify_error(message: str) -> str:
    if "conservative gross" in message:
        return "TV1_ADMISSION_REJECTION"
    if "ROAD deadline" in message:
        return "NO_TRANSPORT_OPTION"
    if "INSUFFICIENT_DATA" in message or "required" in message:
        return "MISSING_PARAMETER"
    return "INVALID_DATA"


def plan_counts(result: dict, payload: dict) -> dict:
    plan = result.get("plan") or {}
    assign = plan.get("assignments") or []
    road = sum(1 for a in assign if a.get("option") == "ROAD")
    used = {a.get("trip_id") for a in assign if a.get("option") != "ROAD"}
    chartered = {t["id"] for t in payload["model"]["trips"] if t["chartered"]}
    metrics = plan.get("metrics") or {}
    viol = (plan.get("verification") or {}).get("violations")
    return {
        "total_cost_vnd": metrics.get("total_cost_vnd", ""),
        "total_co2e_kg": metrics.get("total_co2e_kg", ""),
        "road_lots": road if assign else "",
        "barge_lots": (len(assign) - road) if assign else "",
        "trips_opened": len(used) if assign else "",
        "chartered_opened": len(used & chartered) if assign else "",
        "violations": "" if viol is None else len(viol),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument(
        "--tv1-src",
        required=True,
        help="path to services/optimizer/src of the TV1 commit",
    )
    ap.add_argument("--tv1-ref", required=True, help="TV1 commit id used (recorded)")
    ap.add_argument("--modes", default="cheapest,balanced,green")
    ap.add_argument("--time-budget", type=int, default=45)
    args = ap.parse_args()
    sys.path.insert(0, str(Path(args.tv1_src).resolve()))
    from bargelink_optimizer import f5_input, multiobjective, simulation

    rows, detail = [], {}
    for sdir in sorted((PKG / "scenarios").iterdir()):
        sid = sdir.name
        payload = json.loads((sdir / "f5_input.json").read_text(encoding="utf-8"))
        pre = json.loads((sdir / "tv1_prechecks.json").read_text(encoding="utf-8"))
        tm = json.loads((sdir / "time_model.mc.json").read_text(encoding="utf-8"))
        scen = json.loads((sdir / "scenario.json").read_text(encoding="utf-8"))
        base = {"scenario_id": sid, "tv1_ref": args.tv1_ref}
        try:
            f5_input.validate_payload(payload, allow_synthetic=True)
            base["validate_payload"] = "PASS"
        except ValueError as e:
            rows.append(
                {
                    **base,
                    "validate_payload": f"FAIL {e}",
                    "classification": "INVALID_DATA",
                }
            )
            continue
        try:
            simulation.validate_time_model(tm, allow_synthetic=True)
            base["validate_time_model"] = "PASS"
            risk = simulation.estimate_pair_risk(
                payload,
                tm,
                season=scen["season"],
                seed=payload["seed"],
                n_samples=1000,
                icd_loading_checks=pre["icd_loading_checks"],
                allow_synthetic=True,
            )
            tv1_p = {(r["shipment"], r["trip"]): r["p_bps"] for r in risk["pairs"]}
            ours = {
                (p["shipment"], p["trip"]): p["p_bps"]
                for p in payload["model"]["pairs"]
            }
            base["p_bps_match"] = "PASS" if tv1_p == ours else "FAIL"
            base["p_bps_pairs"] = len(ours)
        except ValueError as e:
            rows.append(
                {
                    **base,
                    "validate_time_model": f"FAIL {e}",
                    "classification": classify_error(str(e)),
                }
            )
            continue
        try:
            f5_input.prepare_problem(
                payload,
                pre["external_checks"],
                pre["icd_loading_checks"],
                allow_synthetic=True,
            )
            base["prepare_problem"] = "PASS"
        except ValueError as e:
            rows.append(
                {
                    **base,
                    "prepare_problem": "REJECTED",
                    "admission_detail": str(e),
                    "classification": classify_error(str(e)),
                }
            )
            continue
        for mode in args.modes.split(","):
            kw = {}
            if mode == "balanced":
                kw["epsilon_kgco2e"] = pre["solver_mode_parameters"]["epsilon_kgco2e"]
            if mode == "green":
                kw["delta_vnd"] = pre["solver_mode_parameters"]["delta_vnd"]
            t0 = time.monotonic()
            try:
                res = multiobjective.solve_mode(
                    payload,
                    external_checks=pre["external_checks"],
                    icd_loading_checks=pre["icd_loading_checks"],
                    mode=mode,
                    allow_synthetic=True,
                    time_budget_s=args.time_budget,
                    **kw,
                )
            except ValueError as e:
                rows.append(
                    {
                        **base,
                        "mode": mode,
                        "solve_status": "RAISED",
                        "admission_detail": str(e),
                        "classification": classify_error(str(e)),
                    }
                )
                continue
            status = res["status"]
            cls = {"OPTIMAL": "SOLVED_OPTIMAL", "INFEASIBLE": "CORRECT_INFEASIBLE"}.get(
                status, status
            )
            rows.append(
                {
                    **base,
                    "mode": mode,
                    "solve_status": status,
                    "classification": cls,
                    "elapsed_s": f"{time.monotonic() - t0:.2f}",
                    **plan_counts(res, payload),
                }
            )
            detail[f"{sid}/{mode}"] = {
                "status": status,
                "failed_stage": res.get("failed_stage"),
                "objective": res.get("objective"),
                "summary": res.get("summary"),
                "parameters": res.get("parameters"),
            }
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=HEADER, lineterminator="\n")
    w.writeheader()
    for r in rows:
        w.writerow({k: r.get(k, "") for k in HEADER})
    (PKG / "solver_results.csv").write_text(
        buf.getvalue(), encoding="utf-8", newline="\n"
    )
    (PKG / "tv1_compat.json").write_text(
        json.dumps(
            {"tv1_ref": args.tv1_ref, "runs": detail},
            ensure_ascii=False,
            indent=2,
            default=str,
        )
        + "\n",
        encoding="utf-8",
        newline="\n",
    )
    counts: dict[str, int] = {}
    for r in rows:
        counts[r.get("classification", "")] = (
            counts.get(r.get("classification", ""), 0) + 1
        )
    print(json.dumps(counts))
    return 0


if __name__ == "__main__":
    sys.exit(main())
