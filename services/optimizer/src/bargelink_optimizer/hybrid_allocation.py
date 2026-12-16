"""Offline F6 allocation evidence for the admitted TV2 hybrid research scenarios.

Research only. For every scenario that passes TV1 admission, each of the three
modes is solved again with the same TV1 code (``solve_mode``), and the solver's
own decisions are exported: the per-shipment assignment (ROAD, or MULTIMODAL
on a named trip) and the opened trips. Nothing is inferred from aggregate
counts. Each exported plan must:

* reproduce the pinned TV1 run evidence exactly (counts, objective, summary);
* pass independent checks against the TV2 scenario input: coverage, trip TEU
  and 40 ft slots, trip gross weight budget, TEU totals, cost and CO2e
  coefficients and totals, per-trip barge loads and risk figures.

Any mismatch raises; no partial or substituted evidence is written. Rejected
scenarios are listed with their TV1 reason and carry no allocation.

Trip departure and arrival times are TV2 ASSUMED schedule inputs (assumption
H06, not a real ICD timetable); they are exported as such and are not approved
scheduling evidence. Nothing here is wired to an HTTP route or a database.
"""

from __future__ import annotations

import argparse
import hashlib
import json
from fractions import Fraction
from pathlib import Path
from typing import Any

import rfc8785

from . import hybrid_research as hybrid

FORMAT = "hybrid-allocation-evidence.v1"
ALLOCATION_PATH = (
    "apps/frontend/src/data/research/hybrid/hybrid-allocation-evidence.v1.json"
)
# SHA-256 of the committed artifact; the frontend pins the same value.
ALLOCATION_SHA256 = "c6b4d29b257da800b0bb12452bde4cf168ee1f80fc40ea3627beb98f4f2ab651"
INPUT_FILES = ("f5_input.json", "tv1_prechecks.json", "scenario.json")
TIMING = {
    "status": "ASSUMED_NOT_APPROVED",
    "gantt_eligible": False,
    "time_zone": "UTC (ISO 8601, suffix Z)",
    "reason": (
        "Trip departure_at/arrival_at are TV2 ASSUMED schedule inputs (assumption "
        "H06: two scheduled sailings Tue/Fri 03:00Z + optional Thu charter, not a "
        "real ICD Que Vo timetable). Season mapping is PENDING TV5 and DATA-19 T03 "
        "departure delay is MISSING. The solver does not decide times."
    ),
}
FIELD_SOURCES = {
    "solver_decision": [
        "modes.*.assignments[].option",
        "modes.*.assignments[].trip_id",
        "modes.*.opened_trip_costs[].trip_id",
    ],
    "solver_output_exact_coefficients": [
        "modes.*.assignments[].assignment_cost_vnd",
        "modes.*.assignments[].co2e_kg",
        "modes.*.assignments[].miss_probability",
        "modes.*.opened_trip_costs[].cost_vnd",
        "modes.*.total_cost_vnd",
        "modes.*.total_co2e_kg",
    ],
    "derived_from_decision_and_input": ["modes.*.trip_loads[]"],
    "tv2_scenario_input": [
        "shipments[] (lots SYNTHETIC seeded; gross_kg = SYNTHETIC net + ASSUMED tare)",
        "trips[] (capacity_teu ASSUMED/SOURCE_BASED x season; capacity_gross_kg "
        "DERIVED; assumed_departure_at/assumed_arrival_at ASSUMED)",
        "route_status (TV2 research status of park legs)",
    ],
    "missing": [
        "route geometry and route identifiers",
        "vehicle or barge identifiers beyond the TV2 trip identifier",
        "approved trip timing (actual or approved schedule)",
    ],
}


def _digest(value: Any) -> str:
    return hashlib.sha256(rfc8785.dumps(value)).hexdigest()


def _check(name: str, expected: Any, actual: Any) -> dict[str, Any]:
    return {
        "check": name,
        "expected": expected,
        "actual": actual,
        "holds": expected == actual,
    }


def _shipments(payload: dict[str, Any], prechecks: dict[str, Any]) -> list[dict]:
    gross = prechecks["external_checks"]["shipment_gross"]
    return [
        {
            "shipment_id": s["id"],
            "park": s["park"],
            "terminal": s["terminal"],
            "n20": s["n20"],
            "n40": s["n40"],
            "containers": s["n20"] + s["n40"],
            "teu": s["n20"] + 2 * s["n40"],
            "gross_kg": gross[s["id"]]["kg_per_lot"],
            "ready_at": s["ready_at"],
            "cutoff_at": s["cutoff_at"],
        }
        for s in payload["model"]["shipments"]
    ]


def _trips(
    payload: dict[str, Any], prechecks: dict[str, Any], scenario: dict[str, Any]
) -> list[dict]:
    budgets = prechecks["external_checks"]["trip_weight_budgets"]
    schedules = {row["trip_id"]: row for row in scenario["barge_schedules"]}
    trips = payload["model"]["trips"]
    hybrid._require(
        set(schedules) == {t["id"] for t in trips},
        "hybrid trip schedule does not match the solver input",
    )
    return [
        {
            "trip_id": t["id"],
            "trip_type": schedules[t["id"]]["trip_type"],
            "origin": t["icd"],
            "destination": t["terminal"],
            "chartered": t["chartered"],
            "capacity_teu": t["capacity_teu"],
            "capacity_gross_kg": budgets[t["id"]]["available_container_gross_kg"],
            "fixed_vnd": t["fixed_vnd"],
            "assumed_departure_at": t["departure_at"],
            "assumed_arrival_at": t["arrival_at"],
        }
        for t in trips
    ]


def _mode_evidence(
    *,
    payload: dict[str, Any],
    shipments: list[dict],
    trips: list[dict],
    entry: dict[str, Any],
    mode: str,
    result: dict[str, Any],
    pinned: dict[str, Any],
) -> dict[str, Any]:
    plan = result.get("plan")
    hybrid._require(
        result["status"] == "OPTIMAL" and plan is not None,
        f"hybrid allocation not optimal: {entry['scenario_id']}/{mode}",
    )
    model = payload["model"]
    by_id = {s["shipment_id"]: s for s in shipments}
    trip_by_id = {t["trip_id"]: t for t in trips}
    inputs = {s["id"]: s for s in model["shipments"]}
    pairs = {(p["shipment"], p["trip"]): p for p in model["pairs"]}
    assignments = [
        {
            "shipment_id": row["shipment_id"],
            "option": row["option"],
            "trip_id": row["trip_id"],
            "assignment_cost_vnd": row["assignment_cost_vnd"],
            "co2e_kg": row["co2e_kg"],
            "miss_probability": row["miss_probability"],
        }
        for row in plan["assignments"]
    ]
    opened = [
        {"trip_id": row["trip_id"], "cost_vnd": row["cost_vnd"]}
        for row in plan["opened_trip_costs"]
    ]
    ids = [row["shipment_id"] for row in assignments]
    valid_options = all(
        (row["option"] == "ROAD" and row["trip_id"] is None)
        or (row["option"] == "MULTIMODAL" and row["trip_id"] in trip_by_id)
        for row in assignments
    )
    coefficients_match = True
    penalty = Fraction(0)
    risks = []
    loads = {
        t["trip_id"]: {"teu": 0, "containers40": 0, "gross_kg": 0, "kgco2e": 0}
        for t in trips
    }
    for row in assignments:
        s = inputs.get(row["shipment_id"])
        if s is None:
            coefficients_match = False
            continue
        count = s["n20"] + s["n40"]
        if row["option"] == "ROAD":
            cost = Fraction(count * s["truck_vnd_per_container"])
            co2, probability = Fraction(s["truck_kgco2e"]), None
        else:
            pair = pairs.get((s["id"], row["trip_id"]))
            if pair is None:
                coefficients_match = False
                continue
            cost = count * (
                Fraction(pair["multimodal_vnd_per_container"])
                + Fraction(s["penalty_vnd_per_container"] * pair["p_bps"], 10000)
            )
            co2, probability = Fraction(pair["kgco2e"]), Fraction(pair["p_bps"], 10000)
            penalty += Fraction(
                count * s["penalty_vnd_per_container"] * pair["p_bps"], 10000
            )
            risks.append(pair["p_bps"])
            load = loads[row["trip_id"]]
            load["teu"] += by_id[s["id"]]["teu"]
            load["containers40"] += s["n40"]
            load["gross_kg"] += by_id[s["id"]]["gross_kg"]
            load["kgco2e"] += pair["kgco2e"]
        actual_probability = row["miss_probability"]
        if (
            Fraction(row["assignment_cost_vnd"]) != cost
            or Fraction(row["co2e_kg"]) != co2
            or (actual_probability is None) != (probability is None)
            or (
                actual_probability is not None
                and Fraction(actual_probability) != probability
            )
        ):
            coefficients_match = False
    used = sorted({row["trip_id"] for row in assignments if row["trip_id"]})
    trip_loads = [{"trip_id": tid, **loads[tid]} for tid in used]
    total_cost = sum(
        (Fraction(r["assignment_cost_vnd"]) for r in assignments), Fraction(0)
    ) + sum((Fraction(r["cost_vnd"]) for r in opened), Fraction(0))
    total_co2 = sum((Fraction(r["co2e_kg"]) for r in assignments), Fraction(0))
    summary = pinned["summary"]
    emissions = summary["emissions"]
    counts = entry["evidence"]["modes"][mode]
    road = [r for r in assignments if r["option"] == "ROAD"]
    barge = [r for r in assignments if r["option"] == "MULTIMODAL"]
    chartered = sorted(tid for tid in used if trip_by_id[tid]["chartered"])
    checks = [
        _check(
            "coverage_each_shipment_once",
            {"assigned": len(by_id), "missing": [], "duplicates": [], "unknown": []},
            {
                "assigned": len(ids),
                "missing": sorted(set(by_id) - set(ids)),
                "duplicates": sorted({i for i in ids if ids.count(i) > 1}),
                "unknown": sorted(set(ids) - set(by_id)),
            },
        ),
        _check("assignment_option_trip_valid", True, valid_options),
        _check("assignment_coefficients_match_input", True, coefficients_match),
        _check(
            "trip_capacity_teu",
            True,
            all(
                load["teu"] <= trip_by_id[load["trip_id"]]["capacity_teu"]
                and load["containers40"]
                <= trip_by_id[load["trip_id"]]["capacity_teu"] // 2
                for load in trip_loads
            ),
        ),
        _check(
            "trip_gross_weight_budget",
            True,
            all(
                load["gross_kg"] <= trip_by_id[load["trip_id"]]["capacity_gross_kg"]
                for load in trip_loads
            ),
        ),
        _check(
            "teu_total_allocated",
            entry["teu"],
            sum(by_id[r["shipment_id"]]["teu"] for r in assignments),
        ),
        _check(
            "teu_road_barge",
            [emissions["road_teu"], emissions["barge_teu"]],
            [
                sum(by_id[r["shipment_id"]]["teu"] for r in road),
                sum(by_id[r["shipment_id"]]["teu"] for r in barge),
            ],
        ),
        _check(
            "road_barge_lots",
            [counts["road_lots"], counts["barge_lots"]],
            [str(len(road)), str(len(barge))],
        ),
        _check(
            "opened_trips",
            [
                summary["opened_trips"],
                counts["trips_opened"],
                counts["chartered_opened"],
            ],
            [sorted(r["trip_id"] for r in opened), str(len(used)), str(len(chartered))],
        ),
        _check(
            "opened_trips_match_used_trips", used, sorted(r["trip_id"] for r in opened)
        ),
        _check(
            "total_cost_vnd",
            [counts["total_cost_vnd"], summary["total_cost_vnd"]],
            [str(total_cost), str(total_cost)],
        ),
        _check(
            "total_co2e_kg",
            [counts["total_co2e_kg"], summary["total_co2e_kg"]],
            [str(total_co2), str(total_co2)],
        ),
        _check(
            "barge_trip_loads",
            {
                tid: [v["teu"], v["kgco2e"]]
                for tid, v in emissions["barge_trips"].items()
            },
            {load["trip_id"]: [load["teu"], load["kgco2e"]] for load in trip_loads},
        ),
        _check(
            "expected_penalty_and_max_risk",
            [summary["expected_penalty_vnd"], summary["max_assigned_p_bps"]],
            [str(penalty), max(risks) if risks else None],
        ),
        _check(
            "solver_verification_violations",
            [],
            list((plan.get("verification") or {}).get("violations") or []),
        ),
    ]
    failed = [c["check"] for c in checks if not c["holds"]]
    hybrid._require(
        not failed,
        f"hybrid allocation evidence mismatch: {entry['scenario_id']}/{mode} {failed}",
    )
    decision = {"assignments": assignments, "opened_trip_costs": opened}
    return {
        "solve_status": result["status"],
        "solver_version": plan["solver_version"],
        "parameters": result["parameters"],
        "objective_definition": result["objective"]["definition"],
        "total_cost_vnd": str(total_cost),
        "total_co2e_kg": str(total_co2),
        "assignments": assignments,
        "opened_trip_costs": opened,
        "trip_loads": trip_loads,
        "checks": checks,
        "decision_sha256": _digest(decision),
    }


def export_allocation(root: Path, *, time_budget_s: int = 45) -> dict[str, Any]:
    """Verified per-shipment allocation for every admitted scenario and mode."""
    registry = hybrid.load_registry(root)
    _, compat = hybrid._evidence(root)
    scenarios = []
    rejected = []
    for entry in registry:
        sid = entry["scenario_id"]
        files = hybrid.load_scenario(root, sid)
        results = hybrid.solve_scenario_modes(files, hybrid.MODES, time_budget_s)
        if isinstance(results, str):
            hybrid._require(
                entry["admission"]["status"] == "REJECTED"
                and entry["admission"]["reason"] == results,
                f"hybrid admission differs from the pinned evidence: {sid}",
            )
            rejected.append(
                {
                    "scenario_id": sid,
                    "reason": results,
                    "classification": entry["admission"]["classification"],
                }
            )
            continue
        hybrid._require(
            entry["admission"]["status"] == "ADMITTED",
            f"hybrid admission differs from the pinned evidence: {sid}",
        )
        payload = files["f5_input.json"]
        prechecks = files["tv1_prechecks.json"]
        run = {
            "scenario_id": sid,
            "admission": {"status": "ADMITTED", "reason": None},
            "runs": {
                mode: {
                    "counts": hybrid._plan_counts(result, payload),
                    "objective": hybrid._jsonable(result.get("objective")),
                    "summary": hybrid._jsonable(result.get("summary")),
                }
                for mode, result in results.items()
            },
        }
        differences = hybrid.compare_with_evidence(root, run)
        hybrid._require(
            not differences,
            f"hybrid run differs from the pinned TV1 evidence: {sid} {differences}",
        )
        shipments = _shipments(payload, prechecks)
        trips = _trips(payload, prechecks, files["scenario.json"])
        hybrid._require(
            len(shipments) == entry["shipment_count"]
            and sum(s["containers"] for s in shipments) == entry["container_count"],
            f"hybrid allocation input does not match the registry: {sid}",
        )
        scenarios.append(
            {
                "scenario_id": sid,
                "seed": entry["seed"],
                "input_sha256": {
                    name: entry["provenance"]["file_sha256"][name]
                    for name in INPUT_FILES
                },
                "route_status": files["scenario.json"]["route_status"],
                "shipments": shipments,
                "trips": trips,
                "modes": {
                    mode: _mode_evidence(
                        payload=payload,
                        shipments=shipments,
                        trips=trips,
                        entry=entry,
                        mode=mode,
                        result=hybrid._jsonable(results[mode]),
                        pinned=compat[f"{sid}/{mode}"],
                    )
                    for mode in hybrid.MODES
                },
            }
        )
    return {
        "format": FORMAT,
        "package_id": hybrid.PACKAGE_ID,
        "scenario_version": hybrid.SCENARIO_VERSION,
        "package_status": hybrid.PACKAGE_STATUS,
        "logistics_ready": False,
        "manifest_sha256": hybrid.MANIFEST_SHA256,
        "evidence_tv1_ref": hybrid.EVIDENCE_TV1_REF,
        "evidence_sha256": hybrid.EVIDENCE_SHA256,
        "generator": "bargelink_optimizer.hybrid_allocation.export_allocation",
        "scope": (
            "Offline research allocation of semi-synthetic scenarios, reproduced "
            "with the TV1 solver and reconciled with the pinned TV1 evidence. Not "
            "a plan, not operational data, not exposed through an HTTP API."
        ),
        "digest": "decision_sha256 = SHA-256 of RFC 8785 JSON of "
        "{assignments, opened_trip_costs}",
        "field_sources": FIELD_SOURCES,
        "timing": TIMING,
        "rejected": rejected,
        "scenarios": scenarios,
    }


def allocation_bytes(root: Path) -> bytes:
    text = json.dumps(export_allocation(root), ensure_ascii=False, indent=1) + "\n"
    return text.encode("utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", type=Path, required=True)
    parser.add_argument(
        "--write",
        action="store_true",
        help=f"write {ALLOCATION_PATH}; otherwise print a summary",
    )
    args = parser.parse_args()
    content = allocation_bytes(args.repo_root)
    if args.write:
        target = args.repo_root / ALLOCATION_PATH
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
    evidence = json.loads(content)
    print(
        json.dumps(
            {
                "format": evidence["format"],
                "admitted": len(evidence["scenarios"]),
                "rejected": len(evidence["rejected"]),
                "modes": sum(len(s["modes"]) for s in evidence["scenarios"]),
                "sha256": hashlib.sha256(content).hexdigest(),
                "bytes": len(content),
            }
        )
    )


if __name__ == "__main__":
    main()
