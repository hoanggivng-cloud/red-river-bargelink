"""Audit frozen F5 BASE, independently recalculate GREEDY and run isolated controls."""

import argparse
import csv
import io
import json
import sys
from collections import Counter
from datetime import timedelta
from fractions import Fraction
from hashlib import sha256
from pathlib import Path

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[3]
BASE = OUT.parent / "f5-base-control-approved-v1-2026-11-24"
APPROVED = (
    ROOT
    / "data/research/research-dataset-v1-2026-11-24"
    / "runs/base-control-approved-v1-2026-11-24"
)
SRC = ROOT / ".cache/worktrees/f5-offline/services/optimizer/src"
sys.path.insert(0, str(SRC))
from bargelink_optimizer.f5_models import F5Input, OfflinePlan  # noqa: E402
from bargelink_optimizer.f7_baselines import evaluate_baseline  # noqa: E402
from bargelink_optimizer.milp import solve_plan  # noqa: E402
from bargelink_optimizer.validator import validate_plan  # noqa: E402


def need(ok, message):
    if not ok:
        raise ValueError(message)


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def write(name, value):
    path = OUT / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(value, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
        newline="\n",
    )


def rows(path):
    return list(csv.DictReader(io.StringIO(path.read_text(encoding="utf-8-sig"))))


def metrics(inp, raw_plan, request):
    """Arithmetic from assignments and input; no recorded totals trusted."""
    plan = OfflinePlan.model_validate(raw_plan)
    checked = validate_plan(inp, plan)
    need(checked["expected_cost_vnd"] is not None, "Malformed plan")
    choices = {a.shipment_id: a for a in plan.assignments}
    pairs = {(p.shipment, p.trip): p for p in inp.model.pairs}
    counter = Counter()
    cash, risk, co2 = Fraction(0), Fraction(0), 0
    lots, trip_loads = [], {j.id: {"teu": 0, "gross_kg": 0} for j in inp.model.trips}
    for s in inp.model.shipments:
        a = choices[s.id]
        p = pairs.get((s.id, a.trip_id))
        multi = a.option == "MULTIMODAL"
        unit_cash = (
            p.multimodal_vnd_per_container if multi else s.truck_vnd_per_container
        )
        unit_risk = (
            Fraction(s.penalty_vnd_per_container * p.p_bps, 10000)
            if multi
            else Fraction(0)
        )
        lot_co2 = p.kgco2e if multi else s.truck_kgco2e
        cash += unit_cash * s.count
        risk += unit_risk * s.count
        co2 += lot_co2
        counter[a.option + "_20"] += s.n20
        counter[a.option + "_40"] += s.n40
        road_time = request["external_checks"]["road_times"][s.id]["planned_elapsed_h"]
        road_arrival = s.ready_at + timedelta(hours=road_time)
        lot = {
            "shipment_id": s.id,
            "origin_park": s.park,
            "container_type": "20ft" if s.n20 else "40ft",
            "container_count": s.count,
            "teu": s.teu,
            "mode": a.option,
            "assigned_trip": a.trip_id or "DIRECT_ROAD",
            "unit_cash_vnd": unit_cash,
            "unit_risk_penalty_vnd": str(unit_risk),
            "unit_expected_total_vnd": str(unit_cash + unit_risk),
            "lot_cash_vnd": unit_cash * s.count,
            "lot_risk_penalty_vnd": str(unit_risk * s.count),
            "lot_expected_total_vnd": str((unit_cash + unit_risk) * s.count),
            "co2_kgco2e": lot_co2,
            "available_window_h": (s.cutoff_at - s.ready_at).total_seconds() / 3600,
            "road_elapsed_h": road_time,
            "road_deadline_pass": road_arrival <= s.cutoff_at,
        }
        if multi:
            j = next(j for j in inp.model.trips if j.id == a.trip_id)
            trip_loads[j.id]["teu"] += s.teu
            trip_loads[j.id]["gross_kg"] += request["external_checks"][
                "shipment_gross"
            ][s.id]["kg_per_lot"]
            receipt = max(
                s.ready_at + timedelta(hours=2.5),
                __import__("datetime").datetime.fromisoformat("2026-11-23T01:00:00Z"),
            ) + timedelta(hours=2)
            lot.update(
                ready_utc=s.ready_at.isoformat(),
                cutoff_utc=s.cutoff_at.isoformat(),
                departure_utc=j.departure_at.isoformat(),
                arrival_utc=j.arrival_at.isoformat(),
                drayage_h=p.drayage_h,
                terminal_buffer_h=p.terminal_buffer_h,
                p_bps=p.p_bps,
                r3_pass=s.ready_at + timedelta(hours=p.drayage_h) <= j.departure_at
                and j.arrival_at + timedelta(hours=p.terminal_buffer_h) <= s.cutoff_at,
                r4_pass=p.p_bps <= inp.model.beta_bps,
                icd_cutoff_pass=receipt
                <= __import__("datetime").datetime.fromisoformat("2026-11-24T01:00:00Z")
                and receipt + timedelta(hours=2) <= j.departure_at,
            )
        lots.append(lot)
    fixed = sum(j.fixed_vnd for j in inp.model.trips if j.id in plan.opened_trips)
    for j in inp.model.trips:
        trip_loads[j.id]["gross_limit_kg"] = request["external_checks"][
            "trip_weight_budgets"
        ][j.id]["available_container_gross_kg"]
        trip_loads[j.id]["gross_pass"] = (
            trip_loads[j.id]["gross_kg"] <= trip_loads[j.id]["gross_limit_kg"]
        )
    need(
        cash + risk + fixed == Fraction(checked["expected_cost_vnd"]),
        "Independent objective mismatch",
    )
    return {
        "validator": checked,
        "counts": dict(counter),
        "cash_vnd": str(cash),
        "risk_vnd": str(risk),
        "fixed_vnd": fixed,
        "cost_vnd": str(cash + risk + fixed),
        "co2_kgco2e": co2,
        "trip_loads": trip_loads,
        "lots": lots,
        "road_axle_status": "NEEDS_VERIFICATION_NOT_TESTED_BY_THIS_MODEL",
        "operational_feasibility": "NOT_ESTABLISHED_SYNTHETIC_ONLY",
    }


def check_csvs(summary, shipments, containers):
    expected = {r["shipment_id"]: r for r in summary["lots"]}
    need(
        len(shipments) == 16 and len({r["shipment_id"] for r in shipments}) == 16,
        "Shipment CSV cardinality",
    )
    numeric = {
        "container_count",
        "teu",
        "unit_cash_vnd",
        "unit_risk_penalty_vnd",
        "unit_expected_total_vnd",
        "lot_cash_vnd",
        "lot_risk_penalty_vnd",
        "lot_expected_total_vnd",
        "co2_kgco2e",
    }
    for row in shipments:
        for key, value in row.items():
            want = expected[row["shipment_id"]][key]
            need(
                Fraction(value) == Fraction(want) if key in numeric else value == want,
                "Shipment CSV mismatch: " + row["shipment_id"] + "/" + key,
            )
    need(
        len(containers) == 25 and len({r["container_id"] for r in containers}) == 25,
        "Container CSV cardinality",
    )
    need(
        {int(r["container_index"]) for r in containers} == set(range(1, 26)),
        "Container index reconciliation",
    )
    for ident, lot in expected.items():
        group = [r for r in containers if r["shipment_id"] == ident]
        need(len(group) == lot["container_count"], "Containers/lot mismatch")
        for row in group:
            for key in ("mode", "assigned_trip", "container_type", "origin_park"):
                need(row[key] == lot[key], "Container assignment mismatch")
            for key, unit in (
                ("cash_cost_vnd", "unit_cash_vnd"),
                ("risk_penalty_vnd", "unit_risk_penalty_vnd"),
                ("total_expected_cost_vnd", "unit_expected_total_vnd"),
            ):
                need(
                    Fraction(row[key]) == Fraction(lot[unit]), "Container cost mismatch"
                )
        need(
            sum(Fraction(r["co2_kgco2e"]) for r in group) == lot["co2_kgco2e"]
            and sum(int(r["teu"]) for r in group) == lot["teu"],
            "Container sums mismatch",
        )


def freeze():
    paths = [
        p
        for folder in (BASE, APPROVED)
        for p in folder.rglob("*")
        if p.is_file() and "__pycache__" not in p.parts
    ]
    paths += list((SRC / "bargelink_optimizer").glob("*.py"))
    paths += [p for p in (ROOT / "scratch").glob("*.py")]
    return {p.relative_to(ROOT).as_posix(): digest(p) for p in sorted(paths)}


def run():
    before = freeze()
    inp = F5Input.model_validate_json((APPROVED / "f5_input.json").read_bytes())
    request = json.loads((APPROVED / "tv1_input.approved.json").read_bytes())
    old = json.loads((BASE / "f5_solution.json").read_bytes())
    old_baselines = json.loads((BASE / "baseline_comparison.json").read_bytes())
    manifest = json.loads((BASE / "run_manifest.json").read_bytes())
    hash_checks = []
    for name, expected in manifest["sha256"].items():
        path = APPROVED / name if name == "f5_input.json" else BASE / name
        hash_checks.append(
            {
                "file": name,
                "expected": expected,
                "actual": digest(path),
                "pass": digest(path) == expected,
            }
        )
    need(all(r["pass"] for r in hash_checks), "Original BASE manifest mismatch")
    base = metrics(inp, old["plan"], request)
    need(
        base["validator"]["valid"] and base["cost_vnd"] == "152556800",
        "BASE validation failed",
    )
    need(
        old["validator"] == base["validator"]
        and old["cost_breakdown"] == base["validator"]["cost_breakdown"],
        "Stored validator/accounting differs",
    )
    check_csvs(
        base,
        rows(BASE / "shipment_allocation.csv"),
        rows(BASE / "container_allocation.csv"),
    )
    greedy = metrics(inp, old_baselines["GREEDY"]["plan"], request)
    need(
        greedy["validator"]["valid"]
        and Fraction(greedy["cost_vnd"]) == Fraction(old_baselines["GREEDY"]["cost"]),
        "GREEDY claimed cost/validity mismatch",
    )
    regenerated = evaluate_baseline(inp, "GREEDY")
    need(
        regenerated["plan"].model_dump(mode="json") == old_baselines["GREEDY"]["plan"],
        "GREEDY assignments not reproducible",
    )
    # Equivalent to removing R7 for this fixture: every MULTIMODAL coefficient <= ROAD,
    # so all-ROAD is an upper bound on emissions for every R1-consistent plan.
    relaxed = inp.model_dump(mode="json")
    relaxed["scenario_id"] = "AUDIT_BASE_R7_REDUNDANT_20261124"
    relaxed["generation_method"] += (
        " Audit-only R7 control; epsilon=all-road upper bound,"
        " not a new approved source."
    )
    cap = sum(s.truck_kgco2e for s in inp.model.shipments)
    ss = {s.id: s for s in inp.model.shipments}
    need(
        all(p.kgco2e <= ss[p.shipment].truck_kgco2e for p in inp.model.pairs),
        "All-road not an emissions upper bound",
    )
    relaxed["model"]["emission_cap_kgco2e"] = cap
    ctrl = F5Input.model_validate(relaxed)
    write("without-r7/f5_input.json", relaxed)
    replay = solve_plan(inp)
    counter = solve_plan(ctrl)
    write("base-replay/f5_solution.json", replay)
    write("without-r7/f5_solution.json", counter)
    need(
        replay["solve_status"] == counter["solve_status"] == "OPTIMAL",
        "Replay/control failed",
    )
    replay_metrics = metrics(inp, replay["plan"], request)
    control_metrics = metrics(ctrl, counter["plan"], request)
    need(
        replay_metrics["validator"]["valid"] and control_metrics["validator"]["valid"],
        "Replay/control invalid",
    )
    need(
        replay_metrics["cost_vnd"] == base["cost_vnd"]
        and replay_metrics["co2_kgco2e"] == base["co2_kgco2e"],
        "BASE result not reproduced",
    )
    rejected_under_base = validate_plan(
        inp, OfflinePlan.model_validate(counter["plan"])
    )
    findings = {
        "numerical_solution": "F5_BASE_RUN_VALIDATED_SYNTHETIC",
        "historical_report": "NEEDS_CORRECTION_SUPERSEDED_BY_AUDIT",
        "manifest": hash_checks,
        "base": base,
        "greedy": greedy,
        "greedy_equals_milp_objective": greedy["cost_vnd"] == base["cost_vnd"],
        "greedy_assignments_reproduced": True,
        "base_replay": replay_metrics,
        "without_r7": control_metrics,
        "without_r7_checked_under_base": rejected_under_base,
        "r7_cost_increment_vnd": str(
            Fraction(base["cost_vnd"]) - Fraction(control_metrics["cost_vnd"])
        ),
        "all_multimodal_ignoring_eligibility_kgco2e": sum(
            min(p.kgco2e for p in inp.model.pairs if p.shipment == s.id)
            for s in inp.model.shipments
        ),
        "root_branch_observed": "main",
        "root_head_observed": "d3171ad726b5028f8212761066a8e630ebdb8ad8",
        "originals_unchanged": before == freeze(),
        "source_data_status": "synthetic",
        "logistics_ready": False,
    }
    need(findings["originals_unchanged"], "Protected inputs/results changed")
    write("protected_inputs.json", before)
    write("audit.json", findings)
    for name, result in (
        ("base_verified", base),
        ("greedy_verified", greedy),
        ("without-r7/verified", control_metrics),
    ):
        write(name + ".json", result)
    print(
        json.dumps(
            {
                "base": base["cost_vnd"],
                "greedy": greedy["cost_vnd"],
                "without_r7": control_metrics["cost_vnd"],
                "control_co2": control_metrics["co2_kgco2e"],
                "originals_unchanged": True,
            }
        )
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify existing audit hashes and arithmetic; do not solve again",
    )
    if parser.parse_args().check:
        expected = json.loads((OUT / "protected_inputs.json").read_bytes())
        need(expected == freeze(), "Protected files drift")
        manifest = json.loads((OUT / "manifest.json").read_bytes())
        for name, value in manifest["sha256"].items():
            need(digest(ROOT / name) == value, "Audit manifest mismatch: " + name)
        print("PASS audit hashes and original preservation; no new solve")
    else:
        run()


if __name__ == "__main__":
    main()
