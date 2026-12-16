"""Exact incumbent checks independent of MIP variables and constraint rows."""

from fractions import Fraction

from .f5_input import F5Problem

PAYLOAD_CAP = object()  # default: R7 uses the payload's emission_cap_kgco2e


def validate_plan(
    problem: F5Problem,
    result: dict,
    *,
    emission_cap_kgco2e=PAYLOAD_CAP,
    cost_cap_vnd=None,
) -> dict:
    """Check a result against the payload, independently of the MIP.

    Defaults reproduce the f5-offline.1 checks. For epsilon-constraint solves the caller
    passes the caps that solve actually imposed: ``emission_cap_kgco2e`` (int, or None
    when R7 is not imposed) and ``cost_cap_vnd`` (exact, or None).
    """
    m = problem.model
    shipments = {s["id"]: s for s in m["shipments"]}
    trips = {t["id"]: t for t in m["trips"]}
    pairs = {(p["shipment"], p["trip"]): p for p in m["pairs"]}
    violations, choices, seen_trips = [], {}, set()
    loads = {t: {"teu": 0, "gross_kg": 0, "containers40": 0} for t in trips}
    total_cost, total_co2 = Fraction(0), 0
    for row in result["assignments"]:
        sid, tid = row["shipment_id"], row["trip_id"]
        if sid not in shipments or sid in choices:
            violations.append("R1: unknown or duplicate shipment")
            continue
        s = shipments[sid]
        count = s["n20"] + s["n40"]
        if row["option"] == "ROAD" and tid is None:
            choices[sid] = "ROAD"
            amount = Fraction(count * s["truck_vnd_per_container"])
            co2, probability = s["truck_kgco2e"], None
        elif row["option"] == "MULTIMODAL" and (sid, tid) in pairs:
            choices[sid] = tid
            p = pairs[sid, tid]
            if not problem.eligible(s, trips[tid], p):
                violations.append("R3/R4: ineligible pair")
            amount = count * (
                Fraction(p["multimodal_vnd_per_container"])
                + Fraction(s["penalty_vnd_per_container"] * p["p_bps"], 10000)
            )
            co2, probability = p["kgco2e"], Fraction(p["p_bps"], 10000)
            loads[tid]["teu"] += s["n20"] + 2 * s["n40"]
            loads[tid]["containers40"] += s["n40"]
            loads[tid]["gross_kg"] += problem.external["shipment_gross"][sid][
                "kg_per_lot"
            ]
            seen_trips.add(tid)
        else:
            violations.append("R1: invalid mode/trip")
            continue
        try:
            if (
                Fraction(row["assignment_cost_vnd"]) != amount
                or Fraction(row["co2e_kg"]) != co2
            ):
                violations.append("cost/emission coefficient mismatch")
            actual = row["miss_probability"]
            if (actual is None) != (probability is None) or (
                actual is not None and Fraction(actual) != probability
            ):
                violations.append("risk coefficient mismatch")
        except (ValueError, TypeError, ZeroDivisionError):
            violations.append("invalid exact numeric output")
        total_cost += amount
        total_co2 += co2
    if set(choices) != set(shipments):
        violations.append("R1: incomplete coverage")
    for tid, load in loads.items():
        if (
            load["teu"] > trips[tid]["capacity_teu"]
            or load["containers40"] > trips[tid]["capacity_teu"] // 2
        ):
            violations.append("R2: capacity exceeded")
        if (
            load["gross_kg"]
            > problem.external["trip_weight_budgets"][tid][
                "available_container_gross_kg"
            ]
        ):
            violations.append("external gross budget exceeded")
    if sum(trips[t]["chartered"] for t in seen_trips) > m["max_chartered_trips"]:
        violations.append("R5: charter cap exceeded")
    for lock in m.get("locks", []):
        if choices.get(lock["shipment"]) != lock["option"]:
            violations.append("R6: lock violated")
    cap = (
        m["emission_cap_kgco2e"]
        if emission_cap_kgco2e is PAYLOAD_CAP
        else emission_cap_kgco2e
    )
    if cap is not None and total_co2 > cap:
        violations.append("R7: emissions exceeded")
    opened = set()
    for row in result["opened_trip_costs"]:
        tid = row["trip_id"]
        if tid not in seen_trips or tid in opened:
            violations.append("fixed-trip coverage mismatch")
            continue
        opened.add(tid)
        if Fraction(row["cost_vnd"]) != trips[tid]["fixed_vnd"]:
            violations.append("fixed-trip cost mismatch")
        total_cost += trips[tid]["fixed_vnd"]
    if opened != seen_trips:
        violations.append("missing opened-trip cost")
    if (
        Fraction(result["metrics"]["total_cost_vnd"]) != total_cost
        or Fraction(result["metrics"]["total_co2e_kg"]) != total_co2
    ):
        violations.append("total metric mismatch")
    if cost_cap_vnd is not None and total_cost > Fraction(cost_cap_vnd):
        violations.append("epsilon cost cap exceeded")
    return {
        "violations": violations,
        "trip_loads": loads,
        "total_cost_vnd": str(total_cost),
        "total_co2e_kg": str(total_co2),
    }
