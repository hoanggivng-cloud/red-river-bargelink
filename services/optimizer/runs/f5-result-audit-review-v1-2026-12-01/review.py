"""Revalidate saved BASE audit without solving or modifying historical artifacts."""

import importlib.util
import json
from fractions import Fraction
from pathlib import Path

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[3]
OLD = OUT.parent / "f5-result-audit-v1-2026-11-24"
spec = importlib.util.spec_from_file_location("saved_result_audit", OLD / "audit.py")
a = importlib.util.module_from_spec(spec)
spec.loader.exec_module(a)


def review():
    old_manifest = json.loads((OLD / "manifest.json").read_bytes())
    for name, expected in old_manifest["sha256"].items():
        a.need(a.digest(ROOT / name) == expected, "Audit hash mismatch: " + name)
    protected = json.loads((OLD / "protected_inputs.json").read_bytes())
    a.need(a.freeze() == protected, "Protected inputs drift")
    inp = a.F5Input.model_validate_json((a.APPROVED / "f5_input.json").read_bytes())
    request = json.loads((a.APPROVED / "tv1_input.approved.json").read_bytes())
    result = json.loads((a.BASE / "f5_solution.json").read_bytes())
    baselines = json.loads((a.BASE / "baseline_comparison.json").read_bytes())
    base = a.metrics(inp, result["plan"], request)
    a.check_csvs(
        base,
        a.rows(a.BASE / "shipment_allocation.csv"),
        a.rows(a.BASE / "container_allocation.csv"),
    )
    greedy = a.metrics(inp, baselines["GREEDY"]["plan"], request)
    regenerated = a.evaluate_baseline(inp, "GREEDY")
    a.need(
        regenerated["plan"].model_dump(mode="json") == baselines["GREEDY"]["plan"],
        "GREEDY not reproducible",
    )
    ctrl = a.F5Input.model_validate_json(
        (OLD / "without-r7/f5_input.json").read_bytes()
    )
    ctrl_result = json.loads((OLD / "without-r7/f5_solution.json").read_bytes())
    control = a.metrics(ctrl, ctrl_result["plan"], request)
    original_model = inp.model.model_dump(mode="json")
    changed_model = ctrl.model.model_dump(mode="json")
    changed_model["emission_cap_kgco2e"] = original_model["emission_cap_kgco2e"]
    a.need(changed_model == original_model, "Control changed another model coefficient")
    a.need(
        base["validator"]["valid"]
        and greedy["validator"]["valid"]
        and control["validator"]["valid"],
        "Plan invalid",
    )
    a.need(
        base["cost_vnd"] == greedy["cost_vnd"] == "152556800", "BASE/GREEDY mismatch"
    )
    a.need(
        control["cost_vnd"] == "151915200" and control["co2_kgco2e"] == 3360,
        "R7 control mismatch",
    )
    a.need(all(r["road_deadline_pass"] for r in base["lots"]), "ROAD deadline failed")
    a.need(
        all(r.get("icd_cutoff_pass", True) for r in base["lots"]), "ICD cutoff failed"
    )
    checks = json.loads((a.BASE / "run_manifest.json").read_bytes())["sha256"]
    for name, expected in checks.items():
        path = a.APPROVED / name if name == "f5_input.json" else a.BASE / name
        a.need(a.digest(path) == expected, "BASE hash mismatch: " + name)
    a.need(a.freeze() == protected, "Read-only review altered input")
    return {
        "status": "F5_BASE_RUN_VALIDATED_SYNTHETIC",
        "review_date_local": "2026-12-01",
        "base_manifest_hashes_pass": len(checks),
        "audit_manifest_hashes_pass": len(old_manifest["sha256"]),
        "base_cost_vnd": int(Fraction(base["cost_vnd"])),
        "base_cash_vnd": int(Fraction(base["cash_vnd"])),
        "base_risk_vnd": int(Fraction(base["risk_vnd"])),
        "base_co2_kgco2e": base["co2_kgco2e"],
        "counts": base["counts"],
        "base_gross_kg_by_trip": {
            k: v["gross_kg"] for k, v in base["trip_loads"].items()
        },
        "greedy_cost_vnd": int(Fraction(greedy["cost_vnd"])),
        "greedy_cash_vnd": int(Fraction(greedy["cash_vnd"])),
        "greedy_risk_vnd": int(Fraction(greedy["risk_vnd"])),
        "greedy_co2_kgco2e": greedy["co2_kgco2e"],
        "greedy_assignment_reproduced": True,
        "control_cost_vnd": int(Fraction(control["cost_vnd"])),
        "control_co2_kgco2e": control["co2_kgco2e"],
        "control_counts": control["counts"],
        "r7_cost_increment_vnd": int(
            Fraction(base["cost_vnd"]) - Fraction(control["cost_vnd"])
        ),
        "control_r7_violations_under_base": a.validate_plan(
            inp, a.OfflinePlan.model_validate(ctrl_result["plan"])
        )["violations"],
        "correction_3060": (
            "3780-12*60=3060 assumes all12 twenty-foot containers use barge; "
            "five of those containers are ineligible. Actual no-R7 is"
            "3780-7*60=3360. Eight would give3300, not3060."
        ),
        "original_independent_gross_kg": 232600,
        "approved_selected_gross_kg": sum(
            v["gross_kg"] for v in base["trip_loads"].values()
        ),
        "road_elapsed_h": sorted({r["road_elapsed_h"] for r in base["lots"]}),
        "window_h_min": min(r["available_window_h"] for r in base["lots"]),
        "window_h_max": max(r["available_window_h"] for r in base["lots"]),
        "base_preserved": True,
        "solver_executed_in_this_review": False,
        "logistics_ready": False,
    }


if __name__ == "__main__":
    result = review()
    (OUT / "review.json").write_text(
        json.dumps(result, indent=2) + "\n", encoding="utf-8", newline="\n"
    )
    print(json.dumps(result))
