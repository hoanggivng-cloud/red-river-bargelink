"""F7 synthetic benchmark on main's F5 core: F5 optimum vs three baselines.

Every instance is a seeded synthetic ``f5-offline.1`` payload plus the synthetic
producer prechecks main's core demands (road times, lot gross, trip weight budgets,
ICD loading evidence). Nothing here is an operating tariff, so the results do not
support any real economic conclusion. The F5 side is ``milp.solve_plan`` -- there is
no second MILP, validator or input model in this module.

Generator ``f7-gen.2`` differs from the feature-branch ``f7-gen.1`` only where main's
core forces it (see ``GENERATOR_CHANGES``): homogeneous lots, trips that depart after
every lot is ready, and explicit non-binding synthetic prechecks.
"""

import csv
import hashlib
import json
import math
import platform
import random
import statistics
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from fractions import Fraction
from functools import cached_property
from pathlib import Path
from time import perf_counter
from typing import Any, cast

from .f5_input import F5Problem, prepare_problem
from .f7_baselines import (
    ALL_MULTIMODAL,
    ALL_ROAD,
    BASELINES,
    evaluate_baseline,
    plan_metrics,
    savings,
)
from .milp import solve_plan
from .validator import validate_plan

SIZES = (10, 30, 60, 120)
# Calibration seeds: the generator was tuned while looking at these.
CALIBRATION_SEEDS = (20261117, 20261118, 20261119, 20261120, 20261121)
SEEDS = CALIBRATION_SEEDS
# Validation seeds: never used to tune the configuration.
VALIDATION_SEEDS = tuple(range(20270101, 20270111))
STAMP = "2026-12-06T00:00:00Z"  # artifact creation label, not web access
PROVEN_INFEASIBLE = "PROVEN_INFEASIBLE"
HEURISTIC_FAILED = "HEURISTIC_FAILED"
UNKNOWN = "UNKNOWN"
F5 = "F5_MILP"
METHODS = (F5, *BASELINES)
WEEK_START = datetime(2026, 11, 2, tzinfo=UTC)
GENERATION_METHOD = (
    "F7 seeded synthetic generator: random lot sizes, ready/cutoff times, trip "
    "schedule and disjoint cost components; no operating data."
)
RUNTIME_FIELDS = ("runtime_s", "solver_elapsed_s", "exact_check_runtime_s")


def _iso(value: datetime) -> str:
    return value.strftime("%Y-%m-%dT%H:%M:%SZ")


GENERATOR_VERSION = "f7-gen.2"
GENERATOR_CHANGES = (
    "gen.1 -> gen.2, forced by main's F5 core: (1) container_mix_choices contain no "
    "mixed 20/40 lots (core rejects them); (2) every trip departs after every lot is "
    "ready (core's ICD evidence needs ready <= accept <= complete <= departure for "
    "every lot-trip pair); (3) synthetic non-binding road-time, gross-weight and ICD "
    "evidence prechecks are generated (core demands them for every instance)."
)
# Frozen generator configuration. Every number below is an invented synthetic
# parameter (AGENTS.md section 5: status=synthetic); changing any value or the
# draw order requires a new GENERATOR_VERSION and new golden digests in tests.
GENERATOR_CONFIG: dict[str, Any] = {
    "seed_mix": {"seed_multiplier": 1_000_003, "added": "n_lots"},
    "industrial_parks": ["SYN-IP-A", "SYN-IP-B", "SYN-IP-C"],
    "trips": {
        "min_trips": 4,
        "lots_per_trip": 5,
        "schedule_span_h": 120,
        "first_departure_offset_h": 96,
        "transit_h": 6,
        "capacity_teu_choices": [16, 24, 32],
        "fixed_vnd_range": {"min": 4_000_000, "max": 8_000_000, "step": 1_000_000},
        "chartered_probability": 0.5,
    },
    "lots": {
        "ready_window_h": 96,
        "cutoff_after_ready_h": {"min": 48, "max": 144},
        "container_mix_choices": [[1, 0], [2, 0], [0, 1], [0, 2]],
        "truck_direct_vnd_range": {
            "min": 7_000_000,
            "max": 10_000_000,
            "step": 100_000,
        },
        "truck_toll_vnd_range": {"min": 50_000, "max": 150_000, "step": 50_000},
        "truck_port_fee_vnd_range": {"min": 50_000, "max": 150_000, "step": 50_000},
        "penalty_vnd_per_container": 10_000_000,
        "truck_kgco2e_per_container": 100,
        "truck_kgco2e_extra_per_40ft": 50,
    },
    "pairs": {
        "icd_vnd_range": {"min": 300_000, "max": 700_000, "step": 100_000},
        "drayage_vnd_range": {"min": 800_000, "max": 1_200_000, "step": 100_000},
        "lifting_vnd_range": {"min": 300_000, "max": 600_000, "step": 100_000},
        "barge_variable_vnd_range": {
            "min": 1_500_000,
            "max": 2_500_000,
            "step": 100_000,
        },
        "port_fee_vnd": 100_000,
        "p_bps_choices": [200, 400, 600, 800, 1000, 1200],
        "drayage_h": {"min": 2, "max": 4},
        "terminal_buffer_h": {"min": 2, "max": 4},
        "kgco2e_per_container": 40,
        "kgco2e_extra_per_40ft": 20,
    },
    "model": {
        "beta_bps": 1000,
        "max_chartered_fraction_floor_divisor": 2,
        "min_max_chartered_trips": 1,
        "emission_cap_factor": 1.1,
    },
    # Non-binding synthetic stand-ins for the producer prechecks. They constrain
    # nothing: every trip budget covers the gross of ALL lots of the instance.
    "prechecks": {
        "road_planned_elapsed_h": 8,
        "gross_kg_per_20ft": 20_000,
        "gross_kg_per_40ft": 30_000,
    },
}
PRECHECK_BASIS = "F7_SYNTHETIC_NON_BINDING"


def config_sha256() -> str:
    """Digest of version + config, recorded with every exported result."""
    blob = json.dumps(
        {"version": GENERATOR_VERSION, "config": GENERATOR_CONFIG},
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(blob.encode()).hexdigest()


@dataclass(frozen=True)
class F7Instance:
    """A payload and the producer prechecks that main's core requires with it."""

    payload: dict[str, Any]
    external: dict[str, Any]
    loading: list[dict[str, Any]]

    @property
    def scenario_id(self) -> str:
        return str(self.payload["scenario_id"])

    @property
    def seed(self) -> int:
        return int(self.payload["seed"])

    @cached_property
    def problem(self) -> F5Problem:
        return cast(
            F5Problem,
            prepare_problem(
                self.payload, self.external, self.loading, allow_synthetic=True
            ),
        )

    def solve(self, time_budget_s: int) -> dict[str, Any]:
        return cast(
            dict[str, Any],
            solve_plan(
                self.payload,
                external_checks=self.external,
                icd_loading_checks=self.loading,
                allow_synthetic=True,
                time_budget_s=time_budget_s,
            ),
        )

    def replace(self, payload: dict[str, Any]) -> "F7Instance":
        return F7Instance(payload, self.external, self.loading)


def instance_sha256(inst: F7Instance) -> str:
    blob = json.dumps(
        {
            "payload": inst.payload,
            "external_checks": inst.external,
            "icd_loading_checks": inst.loading,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(blob.encode()).hexdigest()


def _draw(rng: random.Random, spec: dict[str, int]) -> int:
    """Uniform multiple of ``step`` in [min, max] (same draw as randint(a, b))."""
    step = spec.get("step", 1)
    return rng.randint(spec["min"] // step, spec["max"] // step) * step


def generate_instance(n_lots: int, seed: int) -> F7Instance:
    """Deterministic in (n_lots, seed, GENERATOR_CONFIG); the cap is non-binding."""
    if n_lots < 1:
        raise ValueError("n_lots must be positive")
    c = GENERATOR_CONFIG
    lot, tr, pr, md, pc = (
        c["lots"],
        c["trips"],
        c["pairs"],
        c["model"],
        c["prechecks"],
    )
    if tr["first_departure_offset_h"] < lot["ready_window_h"]:
        raise ValueError("trips must depart after every lot is ready")
    rng = random.Random(seed * c["seed_mix"]["seed_multiplier"] + n_lots)
    parks = tuple(c["industrial_parks"])
    n_trips = max(tr["min_trips"], math.ceil(n_lots / tr["lots_per_trip"]))
    shipments: list[dict[str, Any]] = []
    road_costs: list[dict[str, Any]] = []
    for i in range(n_lots):
        ready = WEEK_START + timedelta(hours=rng.randint(0, lot["ready_window_h"] - 1))
        cutoff = ready + timedelta(hours=_draw(rng, lot["cutoff_after_ready_h"]))
        n20, n40 = rng.choice(lot["container_mix_choices"])
        direct = _draw(rng, lot["truck_direct_vnd_range"])
        toll = _draw(rng, lot["truck_toll_vnd_range"])
        port = _draw(rng, lot["truck_port_fee_vnd_range"])
        sid = f"S{i:03}"
        shipments.append(
            {
                "id": sid,
                "park": rng.choice(parks),
                "terminal": "SYN-PORT",
                "n20": n20,
                "n40": n40,
                "ready_at": _iso(ready),
                "cutoff_at": _iso(cutoff),
                "truck_vnd_per_container": direct + toll + port,
                "penalty_vnd_per_container": lot["penalty_vnd_per_container"],
                "truck_kgco2e": lot["truck_kgco2e_per_container"] * (n20 + n40)
                + lot["truck_kgco2e_extra_per_40ft"] * n40,
            }
        )
        road_costs.append(
            {
                "shipment": sid,
                "basis": "VND/container",
                "components": [
                    {"code": "TRUCK_DIRECT", "amount_vnd": direct},
                    {"code": "TOLL", "amount_vnd": toll},
                    {"code": "PORT_FEE", "amount_vnd": port},
                ],
            }
        )
    trips: list[dict[str, Any]] = []
    trip_costs: list[dict[str, Any]] = []
    for k in range(n_trips):
        departure = WEEK_START + timedelta(
            hours=(k * tr["schedule_span_h"]) // n_trips
            + tr["first_departure_offset_h"]
        )
        fixed = _draw(rng, tr["fixed_vnd_range"])
        trips.append(
            {
                "id": f"J{k:03}",
                "icd": "SYN-ICD",
                "terminal": "SYN-PORT",
                "departure_at": _iso(departure),
                "arrival_at": _iso(departure + timedelta(hours=tr["transit_h"])),
                "capacity_teu": rng.choice(tr["capacity_teu_choices"]),
                "fixed_vnd": fixed,
                "chartered": rng.random() < tr["chartered_probability"],
            }
        )
        trip_costs.append(
            {
                "trip": f"J{k:03}",
                "basis": "VND/trip",
                "components": [{"code": "BARGE_FIXED", "amount_vnd": fixed}],
            }
        )
    chartered = sum(1 for j in trips if j["chartered"])
    pairs: list[dict[str, Any]] = []
    multimodal_costs: list[dict[str, Any]] = []
    for s in shipments:
        kg_each = (
            pr["kgco2e_per_container"] * (s["n20"] + s["n40"])
            + pr["kgco2e_extra_per_40ft"] * s["n40"]
        )
        for j in trips:
            icd = _draw(rng, pr["icd_vnd_range"])
            drayage = _draw(rng, pr["drayage_vnd_range"])
            port = pr["port_fee_vnd"]
            lifting = _draw(rng, pr["lifting_vnd_range"])
            barge = _draw(rng, pr["barge_variable_vnd_range"])
            total = drayage + icd + lifting + barge + port
            sid, jid = s["id"], j["id"]
            pairs.append(
                {
                    "shipment": sid,
                    "trip": jid,
                    "multimodal_vnd_per_container": total,
                    "p_bps": rng.choice(pr["p_bps_choices"]),
                    "drayage_h": _draw(rng, pr["drayage_h"]),
                    "terminal_buffer_h": _draw(rng, pr["terminal_buffer_h"]),
                    "kgco2e": kg_each,
                }
            )
            multimodal_costs.append(
                {
                    "shipment": sid,
                    "trip": jid,
                    "basis": "VND/container",
                    "components": [
                        {"code": "DRAYAGE", "amount_vnd": drayage},
                        {"code": "ICD", "amount_vnd": icd},
                        {"code": "LIFTING", "amount_vnd": lifting},
                        {"code": "BARGE_VARIABLE", "amount_vnd": barge},
                        {"code": "PORT_FEE", "amount_vnd": port},
                    ],
                }
            )
    payload = {
        "contract_version": "f5-offline.1",
        "scenario_id": f"f7-n{n_lots:03}-s{seed}",
        "data_status": "synthetic",
        "seed": seed,
        "generation_method": GENERATION_METHOD,
        "model": {
            "status": "synthetic",
            "reason": "SYNTHETIC F7 benchmark; no real tariffs or operating data.",
            "industrial_parks": list(parks),
            "icd": "SYN-ICD",
            "terminal": "SYN-PORT",
            "beta_bps": md["beta_bps"],
            "max_chartered_trips": max(
                md["min_max_chartered_trips"],
                chartered // md["max_chartered_fraction_floor_divisor"],
            ),
            "emission_cap_kgco2e": math.ceil(
                md["emission_cap_factor"] * sum(s["truck_kgco2e"] for s in shipments)
            ),
            "shipments": shipments,
            "trips": trips,
            "pairs": pairs,
        },
        "road_costs": road_costs,
        "multimodal_costs": multimodal_costs,
        "trip_costs": trip_costs,
    }
    external, loading = synthetic_prechecks(payload, pc)
    return F7Instance(payload, external, loading)


def synthetic_prechecks(
    payload: dict[str, Any], cfg: dict[str, int]
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Non-binding synthetic prechecks in the shape main's core validates."""
    m = payload["model"]
    scenario = payload["scenario_id"]
    note = f"{PRECHECK_BASIS}: invented by f7-gen, not evidence, binds nothing"
    gross = {
        s["id"]: {
            "kg_per_lot": s["n20"] * cfg["gross_kg_per_20ft"]
            + s["n40"] * cfg["gross_kg_per_40ft"],
            "reason": note,
            "source_ref": f"f7://{scenario}/shipment_gross/{s['id']}",
        }
        for s in m["shipments"]
    }
    everything = sum(row["kg_per_lot"] for row in gross.values())
    external = {
        "road_times": {
            s["id"]: {
                "planned_elapsed_h": cfg["road_planned_elapsed_h"],
                "reason": note,
                "source_ref": f"f7://{scenario}/road_times/{s['id']}",
            }
            for s in m["shipments"]
        },
        "shipment_gross": gross,
        "trip_weight_budgets": {
            t["id"]: {
                "available_container_gross_kg": everything,
                "reason": note,
                "source_ref": f"f7://{scenario}/trip_weight_budgets/{t['id']}",
            }
            for t in m["trips"]
        },
    }
    loading = [
        {
            "shipment": s["id"],
            "trip": t["id"],
            "accept_complete_utc": s["ready_at"],
            "icd_cutoff_utc": t["departure_at"],
            "earliest_loading_complete_utc": s["ready_at"],
            "departure_utc": t["departure_at"],
            "status": "PASS",
            "basis": PRECHECK_BASIS + "_WINDOWS",
        }
        for s in m["shipments"]
        for t in m["trips"]
    ]
    return external, loading


def _plan_of(result: dict[str, Any]) -> dict[str, Any]:
    return {k: result[k] for k in ("assignments", "opened_trip_costs", "metrics")}


def _f5_row(inst: F7Instance, time_budget_s: int) -> dict[str, Any]:
    started = perf_counter()
    result = inst.solve(time_budget_s)
    runtime = perf_counter() - started
    feasible = result["solve_status"] in ("OPTIMAL", "FEASIBLE")
    row: dict[str, Any] = {
        "method": F5,
        "status": result["solve_status"],
        "feasible": feasible,
        "violations": list(result.get("verification", {}).get("violations", [])),
        "reason": None,
        "cost": None,
        "plan": None,
        "metrics": None,
        "runtime_s": runtime,
        "solver_elapsed_s": result["execution"]["elapsed_s"],
        "optimality_gap_pct": None,
        "failure_class": None,
        "witness_cost": None,
        "exact_check_runtime_s": None,
    }
    if not feasible:
        return row
    plan = _plan_of(result)
    validation = validate_plan(inst.problem, plan)  # re-check the published plan
    if validation["violations"]:
        row.update(status="ERROR", feasible=False, violations=validation["violations"])
        return row
    cost = Fraction(validation["total_cost_vnd"])
    objective = result["execution"].get("objective_scaled")
    bound = result["execution"].get("solver_best_bound_scaled")
    if objective is not None and bound is not None and int(objective) > 0:
        row["optimality_gap_pct"] = max(
            0.0, (int(objective) - float(bound)) / int(objective) * 100
        )
    row.update(cost=cost, plan=plan, metrics=plan_metrics(inst.problem, plan))
    return row


def forbid_road(inst: F7Instance) -> F7Instance:
    """Same instance where any ROAD choice alone breaks R7, so every lot must sail.

    Barge coefficients, R2-R6 and the R7 cap are untouched: a plan exists here iff
    an all-barge plan exists for ``inst``, and the F5 solver then decides it exactly.
    """
    payload = json.loads(json.dumps(inst.payload))
    cap = payload["model"]["emission_cap_kgco2e"]
    for s in payload["model"]["shipments"]:
        s["truck_kgco2e"] = cap + 1
    return inst.replace(payload)


def classify_failure(
    inst: F7Instance, method: str, f5: dict[str, Any], *, time_budget_s: int
) -> dict[str, Any]:
    """Separate a heuristic miss from a proof that no plan of the class exists."""
    unknown = {"failure_class": UNKNOWN, "witness_cost": None}
    if method == ALL_ROAD:
        # The class has exactly one plan and the validator rejected it.
        return {"failure_class": PROVEN_INFEASIBLE, "witness_cost": None}
    if method == ALL_MULTIMODAL:
        res = forbid_road(inst).solve(time_budget_s)
        if res["solve_status"] == "INFEASIBLE":
            return {"failure_class": PROVEN_INFEASIBLE, "witness_cost": None}
        if (
            res["solve_status"] in ("OPTIMAL", "FEASIBLE")
            and not res["verification"]["violations"]
        ):
            return {
                "failure_class": HEURISTIC_FAILED,
                "witness_cost": Fraction(res["metrics"]["total_cost_vnd"]),
            }
        return unknown
    # GREEDY may use any option, so the whole scenario decides it.
    if f5["status"] == "INFEASIBLE":
        return {"failure_class": PROVEN_INFEASIBLE, "witness_cost": None}
    if f5["feasible"]:
        return {"failure_class": HEURISTIC_FAILED, "witness_cost": f5["cost"]}
    return unknown


def run_instance(inst: F7Instance, *, time_budget_s: int = 60) -> dict[str, Any]:
    """One scenario: F5 and every baseline on the identical prepared problem."""
    methods: dict[str, dict[str, Any]] = {F5: _f5_row(inst, time_budget_s)}
    for name in BASELINES:
        started = perf_counter()
        row = evaluate_baseline(inst.problem, name)
        row["runtime_s"] = perf_counter() - started
        row["solver_elapsed_s"] = None
        row["optimality_gap_pct"] = None
        row.update(failure_class=None, witness_cost=None, exact_check_runtime_s=None)
        if not row["feasible"]:
            checked = perf_counter()
            row.update(
                classify_failure(inst, name, methods[F5], time_budget_s=time_budget_s)
            )
            row["exact_check_runtime_s"] = perf_counter() - checked
        methods[name] = row
    reference = methods[ALL_ROAD]["cost"]
    f5_cost = methods[F5]["cost"]
    for name, row in methods.items():
        row["saving_vs_all_road"] = savings(reference, row["cost"])
        # Positive = F5 is cheaper than this method; None if either plan is invalid.
        row["f5_saving_vs_method"] = (
            None if name == F5 else savings(row["cost"], f5_cost)
        )
    model = inst.payload["model"]
    return {
        "scenario_id": inst.scenario_id,
        "n_lots": len(model["shipments"]),
        "n_trips": len(model["trips"]),
        "seed": inst.seed,
        "instance_sha256": instance_sha256(inst),
        "methods": methods,
    }


def independent_check(
    inst: F7Instance, plan: dict[str, Any]
) -> tuple[list[str], Fraction]:
    """Recompute R1/R2/R3-R5/R7 and the cost from the raw payload tables only.

    Deliberately shares no code with ``validate_plan`` / ``assignment_values``: costs
    come from the disjoint component tables, eligibility from plain datetime
    arithmetic. Returns (problems, total cost).
    """
    p, m = inst.payload, inst.payload["model"]
    ships = {s["id"]: s for s in m["shipments"]}
    trips = {t["id"]: t for t in m["trips"]}
    pairs = {(x["shipment"], x["trip"]): x for x in m["pairs"]}
    road = {
        r["shipment"]: sum(c["amount_vnd"] for c in r["components"])
        for r in p["road_costs"]
    }
    multi = {
        (r["shipment"], r["trip"]): sum(c["amount_vnd"] for c in r["components"])
        for r in p["multimodal_costs"]
    }
    fixed = {
        r["trip"]: sum(c["amount_vnd"] for c in r["components"])
        for r in p["trip_costs"]
    }
    problems: list[str] = []
    seen = [a["shipment_id"] for a in plan["assignments"]]
    if sorted(seen) != sorted(ships):
        problems.append("R1: coverage")
    total, co2 = Fraction(0), 0
    load: dict[str, int] = {}
    for a in plan["assignments"]:
        s = ships[a["shipment_id"]]
        n = s["n20"] + s["n40"]
        if a["option"] == "ROAD":
            total += n * road[s["id"]]
            co2 += s["truck_kgco2e"]
            continue
        tid = a["trip_id"]
        pair, trip = pairs[s["id"], tid], trips[tid]
        total += n * (
            multi[s["id"], tid]
            + Fraction(s["penalty_vnd_per_container"] * pair["p_bps"], 10000)
        )
        co2 += pair["kgco2e"]
        load[tid] = load.get(tid, 0) + s["n20"] + 2 * s["n40"]
        ready = datetime.fromisoformat(s["ready_at"].replace("Z", "+00:00"))
        cutoff = datetime.fromisoformat(s["cutoff_at"].replace("Z", "+00:00"))
        dep = datetime.fromisoformat(trip["departure_at"].replace("Z", "+00:00"))
        arr = datetime.fromisoformat(trip["arrival_at"].replace("Z", "+00:00"))
        if not (
            ready + timedelta(hours=pair["drayage_h"]) <= dep
            and arr + timedelta(hours=pair["terminal_buffer_h"]) <= cutoff
            and pair["p_bps"] <= m["beta_bps"]
        ):
            problems.append("R3/R4: ineligible")
    total += sum(fixed[t] for t in load)
    problems += [
        "R2: capacity" for t, v in load.items() if v > trips[t]["capacity_teu"]
    ]
    if sum(1 for t in load if trips[t]["chartered"]) > m["max_chartered_trips"]:
        problems.append("R5: charter cap")
    if co2 > m["emission_cap_kgco2e"]:
        problems.append("R7: emissions")
    for lock in m.get("locks", []):
        chosen = next(
            (
                "ROAD" if a["option"] == "ROAD" else a["trip_id"]
                for a in plan["assignments"]
                if a["shipment_id"] == lock["shipment"]
            ),
            None,
        )
        if chosen != lock["option"]:
            problems.append("R6: lock")
    return problems, total


def audit_record(inst: F7Instance, record: dict[str, Any]) -> list[str]:
    """Re-derive every published comparison from scratch; return the problems found.

    Costs come only from validator-approved plans, re-validated here with the core
    validator and with an independent component-table recomputation.
    """
    issues: list[str] = []
    methods = record["methods"]
    costs: dict[str, Fraction] = {}
    for name, row in methods.items():
        tag = f"{record['scenario_id']}/{name}"
        if row["feasible"]:
            plan, cost = row["plan"], row["cost"]
            if plan is None or cost is None:
                issues.append(f"{tag}: feasible without plan or cost")
                continue
            check = validate_plan(inst.problem, plan)
            problems, independent = independent_check(inst, plan)
            if check["violations"]:
                issues.append(f"{tag}: validator rejects published plan")
            elif Fraction(check["total_cost_vnd"]) != cost:
                issues.append(f"{tag}: cost differs from recomputed components")
            elif problems or independent != cost:
                issues.append(f"{tag}: independent R1-R7/cost arithmetic disagrees")
            else:
                costs[name] = cost
        else:
            if row["cost"] is not None or row["plan"] is not None or row["metrics"]:
                issues.append(f"{tag}: infeasible row carries a plan, cost or metrics")
            if row["saving_vs_all_road"] or row["f5_saving_vs_method"]:
                issues.append(f"{tag}: saving computed against an invalid plan")
            if name != F5 and row["failure_class"] is None:
                issues.append(f"{tag}: baseline failure not classified")
    for name, row in methods.items():
        tag = f"{record['scenario_id']}/{name}"
        if row["saving_vs_all_road"] != savings(costs.get(ALL_ROAD), costs.get(name)):
            issues.append(f"{tag}: saving_vs_all_road not reproducible")
        expected = None if name == F5 else savings(costs.get(name), costs.get(F5))
        if row["f5_saving_vs_method"] != expected:
            issues.append(f"{tag}: f5_saving_vs_method not reproducible")
    f5 = methods[F5]
    if f5["status"] == "OPTIMAL" and F5 in costs:
        for name in BASELINES:
            if name in costs and costs[name] < costs[F5]:
                issues.append(f"{name} beats an OPTIMAL F5 plan")
    return issues


def run_audited(inst: F7Instance, time_budget_s: int = 60) -> dict[str, Any]:
    """run_instance plus an audit; export refuses records that skipped it."""
    record = run_instance(inst, time_budget_s=time_budget_s)
    record["audit_issues"] = audit_record(inst, record)
    return record


def run_benchmark(
    sizes: tuple[int, ...] = SIZES,
    seeds: tuple[int, ...] = CALIBRATION_SEEDS,
    *,
    time_budget_s: int = 60,
) -> list[dict[str, Any]]:
    return [
        run_audited(generate_instance(n, seed), time_budget_s)
        for n in sizes
        for seed in seeds
    ]


def _num(value: Fraction | float | None) -> float | None:
    return None if value is None else float(value)


def flat_rows(records: list[dict[str, Any]], suite: str) -> list[dict[str, Any]]:
    rows = []
    for rec in records:
        for name, m in rec["methods"].items():
            metrics = m["metrics"] or {}
            saving = m["saving_vs_all_road"]
            f5s = m["f5_saving_vs_method"]
            rows.append(
                {
                    "suite": suite,
                    "scenario_id": rec["scenario_id"],
                    "n_lots": rec["n_lots"],
                    "n_trips": rec["n_trips"],
                    "seed": rec["seed"],
                    "method": name,
                    "status": m["status"],
                    "feasible": m["feasible"],
                    "failure_class": m["failure_class"] or "",
                    "violations": ";".join(m["violations"]),
                    "reason": m["reason"] or "",
                    "cost_vnd_exact": "" if m["cost"] is None else str(m["cost"]),
                    "cost_vnd": _num(m["cost"]),
                    "witness_cost_vnd": _num(m["witness_cost"]),
                    "runtime_s": m["runtime_s"],
                    "solver_elapsed_s": m["solver_elapsed_s"],
                    "exact_check_runtime_s": m["exact_check_runtime_s"],
                    "optimality_gap_pct": m["optimality_gap_pct"],
                    "barge_lots": metrics.get("barge_lots"),
                    "barge_teu": metrics.get("barge_teu"),
                    "total_teu": metrics.get("total_teu"),
                    "barge_teu_share": metrics.get("barge_teu_share"),
                    "opened_trips": metrics.get("opened_trips"),
                    "trip_utilization": metrics.get("trip_utilization"),
                    "saving_vs_all_road_vnd": saving and _num(saving["vnd"]),
                    "saving_vs_all_road_pct": saving and saving["pct"],
                    "f5_saving_vs_method_vnd": f5s and _num(f5s["vnd"]),
                    "f5_saving_vs_method_pct": f5s and f5s["pct"],
                    "instance_sha256": rec["instance_sha256"],
                }
            )
    return rows


def _stats(values: list[float]) -> dict[str, float | None]:
    if not values:
        return {"mean": None, "median": None, "min": None, "max": None}
    return {
        "mean": statistics.fmean(values),
        "median": statistics.median(values),
        "min": min(values),
        "max": max(values),
    }


def summarize(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Aggregate per (suite, n_lots, method).

    Savings are paired: a saving exists only where both plans passed the validator,
    and ``*_paired`` counts exactly those instances. Costs, gaps and shares average
    over the method's own feasible plans; runtime averages over all attempts (a
    baseline that gives up early is fast, so read it with the feasibility count).
    """
    out = []
    for suite in sorted({r["suite"] for r in rows}):
        for n in sorted({r["n_lots"] for r in rows if r["suite"] == suite}):
            for method in METHODS:
                sel = [
                    r
                    for r in rows
                    if r["suite"] == suite
                    and r["n_lots"] == n
                    and r["method"] == method
                ]
                if not sel:
                    continue
                feasible = [r for r in sel if r["feasible"]]

                def col(key: str, src: list[dict[str, Any]] = feasible) -> list[float]:
                    return [r[key] for r in src if r[key] is not None]

                row: dict[str, Any] = {
                    "suite": suite,
                    "n_lots": n,
                    "method": method,
                    "instances": len(sel),
                    "feasible": len(feasible),
                    "feasibility_rate": len(feasible) / len(sel),
                    "failures_proven_infeasible": sum(
                        r["failure_class"] == PROVEN_INFEASIBLE for r in sel
                    ),
                    "failures_heuristic": sum(
                        r["failure_class"] == HEURISTIC_FAILED for r in sel
                    ),
                    "failures_unknown": sum(r["failure_class"] == UNKNOWN for r in sel),
                    "paired_with_all_road": len(col("saving_vs_all_road_pct")),
                    "f5_paired": len(col("f5_saving_vs_method_pct")),
                    "mean_cost_vnd": _stats(col("cost_vnd"))["mean"],
                }
                for key in (
                    "runtime_s",
                    "optimality_gap_pct",
                    "barge_teu_share",
                    "trip_utilization",
                    "saving_vs_all_road_pct",
                    "f5_saving_vs_method_pct",
                ):
                    src = sel if key == "runtime_s" else feasible
                    for stat, value in _stats(col(key, src)).items():
                        row[f"{key}_{stat}"] = value
                out.append(row)
    return out


def _write_csv(path: Path, rows: list[dict[str, Any]]) -> None:
    with path.open("w", encoding="utf-8", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=list(rows[0]), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def numeric_leaves(value: Any, path: str = "") -> list[tuple[str, int | float]]:
    """Every numeric config leaf with a stable dotted path (labels are skipped)."""
    if isinstance(value, dict):
        return [
            leaf
            for key, v in value.items()
            for leaf in numeric_leaves(v, f"{path}.{key}".strip("."))
        ]
    if isinstance(value, list):
        return [
            leaf
            for i, v in enumerate(value)
            for leaf in numeric_leaves(v, f"{path}.{i}")
        ]
    if isinstance(value, bool) or not isinstance(value, int | float):
        return []
    return [(path, value)]


def _unit(path: str) -> str:
    if "bps" in path:
        return "basis_point"
    if "kgco2e" in path:
        return "kgCO2e"
    if "gross_kg" in path:
        return "kg"
    if "capacity_teu" in path:
        return "TEU"
    if "fixed_vnd" in path:
        return "VND/trip"
    if "vnd" in path:
        return "VND/container"
    if "_h" in path:
        return "h"
    if "probability" in path or "factor" in path or "fraction" in path:
        return "ratio"
    return "integer"


def provenance_rows(
    seed_sets: dict[str, tuple[int, ...]], sizes: tuple[int, ...]
) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    """Registry-shaped synthetic rows for every generator parameter and seed.

    Written beside the results; data/source_registry.csv is deliberately untouched.
    """
    leaves = [(f"generator.{p}", v) for p, v in numeric_leaves(GENERATOR_CONFIG)] + [
        (f"seeds.{name}.{i}", s)
        for name, ss in seed_sets.items()
        for i, s in enumerate(ss)
    ]
    leaves += [(f"sizes.{i}", n) for i, n in enumerate(sizes)]
    source_rows, catalog_rows = [], []
    for path, value in leaves:
        key = "SYN_F7_" + path.replace(".", "_")
        unit = "integer" if path.startswith(("seeds.", "sizes.")) else _unit(path)
        source_rows.append(
            {
                "source_id": key,
                "param_id": key,
                "node_id": "",
                "field": path,
                "value": str(value),
                "min": "",
                "mode": "",
                "max": "",
                "unit": unit,
                "source_url": "repo:///services/optimizer/src/bargelink_optimizer/"
                "f7_benchmark.py",
                "accessed_at": STAMP,
                "published_at": "",
                "effective_at": "",
                "quote": f"{path} = {value}",
                "evidence_file": "services/optimizer/benchmarks/f7/"
                "f7_generator_config.json",
                "source_type": "synthetic",
                "status": "synthetic",
                "confidence_level": "low",
                "owner": "TV1",
                "note": (
                    f"generator={GENERATOR_VERSION}; invented benchmark parameter, "
                    "no operating data; creation label, not website access"
                ),
            }
        )
        catalog_rows.append(
            {
                "param_id": key,
                "name": path,
                "node_id": "",
                "unit": unit,
                "data_type": "number",
                "priority": "P1",
                "owner": "TV1",
            }
        )
    return source_rows, catalog_rows


def export(
    results: dict[str, list[dict[str, Any]]],
    out_dir: Path,
    *,
    time_budget_s: int,
) -> dict[str, Path]:
    """Write CSV, JSON and provenance sidecars for ``{suite: records}``."""
    out_dir.mkdir(parents=True, exist_ok=True)
    rows = [r for suite, recs in results.items() for r in flat_rows(recs, suite)]
    summary = summarize(rows)
    seed_sets = {
        suite: tuple(sorted({rec["seed"] for rec in recs}))
        for suite, recs in results.items()
    }
    sizes = tuple(sorted({rec["n_lots"] for recs in results.values() for rec in recs}))
    issues = [
        i
        for recs in results.values()
        for rec in recs
        for i in rec.get(
            "audit_issues", [f"{rec['scenario_id']}: record was not audited"]
        )
    ]
    meta = {
        "data_status": "synthetic",
        "warning": (
            "Synthetic benchmark. Savings reflect invented coefficients and must "
            "not be read as real economics."
        ),
        "generator_version": GENERATOR_VERSION,
        "generator_config_sha256": config_sha256(),
        "generator_changes": GENERATOR_CHANGES,
        "sizes": list(sizes),
        "seed_sets": {k: list(v) for k, v in seed_sets.items()},
        "time_budget_s": time_budget_s,
        "python": platform.python_version(),
        "audit": {"instances": sum(len(r) for r in results.values()), "issues": issues},
    }
    config = {
        "generator_version": GENERATOR_VERSION,
        "config_sha256": config_sha256(),
        "config": GENERATOR_CONFIG,
        "seed_sets": {k: list(v) for k, v in seed_sets.items()},
        "sizes": list(sizes),
        "calibration_note": (
            "Parameters were tuned on the calibration seeds; validation seeds were "
            "never used to tune the configuration."
        ),
    }
    source_rows, catalog_rows = provenance_rows(seed_sets, sizes)
    paths = {
        "results_csv": out_dir / "f7_results.csv",
        "summary_csv": out_dir / "f7_summary.csv",
        "json": out_dir / "f7_benchmark.json",
        "config_json": out_dir / "f7_generator_config.json",
        "provenance_csv": out_dir / "f7_provenance.csv",
        "param_catalog_csv": out_dir / "f7_param_catalog.csv",
    }
    _write_csv(paths["results_csv"], rows)
    _write_csv(paths["summary_csv"], summary)
    _write_csv(paths["provenance_csv"], source_rows)
    _write_csv(paths["param_catalog_csv"], catalog_rows)
    for key, payload in (
        ("json", {"meta": meta, "summary": summary, "rows": rows}),
        ("config_json", config),
    ):
        paths[key].write_text(
            json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False) + "\n",
            encoding="utf-8",
            newline="\n",
        )
    return paths
