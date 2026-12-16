"""Builders, independent checker and brute-force reference for F5 stress fixtures.

Everything here is SYNTHETIC. Amounts are round placeholders chosen to make hand
arithmetic possible; none is a tariff, quote or operating measurement.

The checker and the brute-force enumerator deliberately import nothing from
``bargelink_optimizer``: they re-derive R1-R7 and the objective from the raw
fixture dict with exact Fractions, so they cannot share a bug with F5's validator.
"""

from datetime import UTC, datetime, timedelta
from fractions import Fraction
from itertools import product
from typing import Any

T0 = datetime(2026, 12, 7, tzinfo=UTC)  # synthetic planning-week origin
TERMINAL, ICD = "SYN-PORT", "SYN-ICD"
PARKS = ("SYN-P1", "SYN-P2", "SYN-P3")
ROAD_KG = {"20": 120, "40": 180}  # per container, synthetic placeholder
BARGE_KG = {"20": 60, "40": 90}
ROAD_VND = {"20": 5_800_000, "40": 6_900_000}  # per container, synthetic
GENERATION = "STRESS v1 hand-built synthetic fixture; no operating data."


def iso(hours: float) -> str:
    return (T0 + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")


def lot(
    sid: str,
    n20: int = 0,
    n40: int = 0,
    ready_h: float = 0,
    cutoff_h: float = 120,
    road_per_container: int | None = None,
    penalty: int = 1_500_000,
    park: str = "SYN-P1",
) -> dict[str, Any]:
    if road_per_container is None:
        road_per_container = ROAD_VND["40"] if n40 else ROAD_VND["20"]
    return {
        "id": sid,
        "park": park,
        "terminal": TERMINAL,
        "n20": n20,
        "n40": n40,
        "ready_at": iso(ready_h),
        "cutoff_at": iso(cutoff_h),
        "truck_vnd_per_container": road_per_container,
        "penalty_vnd_per_container": penalty,
        "truck_kgco2e": n20 * ROAD_KG["20"] + n40 * ROAD_KG["40"],
    }


def trip(
    tid: str,
    dep_h: float = 24,
    arr_h: float = 48,
    cap: int = 48,
    fixed: int = 0,
    chartered: bool = False,
) -> dict[str, Any]:
    return {
        "id": tid,
        "icd": ICD,
        "terminal": TERMINAL,
        "departure_at": iso(dep_h),
        "arrival_at": iso(arr_h),
        "capacity_teu": cap,
        "fixed_vnd": fixed,
        "chartered": chartered,
    }


def build(
    scenario_id: str,
    seed: int,
    shipments: list[dict[str, Any]],
    trips: list[dict[str, Any]],
    pair_fn: Any,
    *,
    beta_bps: int = 1000,
    max_chartered: int = 0,
    cap_kg: int | None = None,
    locks: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """``pair_fn(shipment, trip) -> dict`` with barge VND/container, p_bps, h, kg."""
    pairs, mm_costs = [], []
    for s in shipments:
        for j in trips:
            v = pair_fn(s, j)
            pairs.append(
                {
                    "shipment": s["id"],
                    "trip": j["id"],
                    "multimodal_vnd_per_container": v["vnd"],
                    "p_bps": v["p"],
                    "drayage_h": v.get("dray", 2),
                    "terminal_buffer_h": v.get("buf", 4),
                    "kgco2e": v.get(
                        "kg", s["n20"] * BARGE_KG["20"] + s["n40"] * BARGE_KG["40"]
                    ),
                }
            )
            mm_costs.append(
                {
                    "shipment": s["id"],
                    "trip": j["id"],
                    "basis": "VND/container",
                    "components": [{"code": "SYN_BARGE_TOTAL", "amount_vnd": v["vnd"]}],
                }
            )
    road = [
        {
            "shipment": s["id"],
            "basis": "VND/container",
            "components": [
                {"code": "SYN_ROAD_TOTAL", "amount_vnd": s["truck_vnd_per_container"]}
            ],
        }
        for s in shipments
    ]
    tcost = [
        {
            "trip": j["id"],
            "basis": "VND/trip",
            "components": [{"code": "SYN_TRIP_FIXED", "amount_vnd": j["fixed_vnd"]}],
        }
        for j in trips
    ]
    if cap_kg is None:
        cap_kg = sum(s["truck_kgco2e"] for s in shipments)
    model: dict[str, Any] = {
        "status": "synthetic",
        "reason": "SYNTHETIC F5 stress fixture; no real tariffs or operating data.",
        "industrial_parks": list(PARKS),
        "icd": ICD,
        "terminal": TERMINAL,
        "beta_bps": beta_bps,
        "max_chartered_trips": max_chartered,
        "emission_cap_kgco2e": cap_kg,
        "shipments": shipments,
        "trips": trips,
        "pairs": pairs,
    }
    if locks:
        model["locks"] = locks
    return {
        "contract_version": "f5-offline.1",
        "scenario_id": scenario_id,
        "data_status": "synthetic",
        "seed": seed,
        "generation_method": GENERATION,
        "model": model,
        "road_costs": road,
        "multimodal_costs": mm_costs,
        "trip_costs": tcost,
    }


# ---------------------------------------------------------------- independent logic
def _t(text: str) -> datetime:
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


def _teu(s: dict[str, Any]) -> int:
    return s["n20"] + 2 * s["n40"]


def eligible_pairs(raw: dict[str, Any]) -> set[tuple[str, str]]:
    """R3 and R4 recomputed from timestamps; not shared with F5."""
    m = raw["model"]
    js = {j["id"]: j for j in m["trips"]}
    out = set()
    for p in m["pairs"]:
        s = next(x for x in m["shipments"] if x["id"] == p["shipment"])
        j = js[p["trip"]]
        ok_time = _t(s["ready_at"]) + timedelta(hours=p["drayage_h"]) <= _t(
            j["departure_at"]
        ) and _t(j["arrival_at"]) + timedelta(hours=p["terminal_buffer_h"]) <= _t(
            s["cutoff_at"]
        )
        if ok_time and p["p_bps"] <= m["beta_bps"] and s["terminal"] == j["terminal"]:
            out.add((p["shipment"], p["trip"]))
    return out


def check_plan(raw: dict[str, Any], choice: dict[str, str | None]) -> dict[str, Any]:
    """``choice[shipment] = None`` for ROAD or a trip id. Returns violations + cost."""
    m = raw["model"]
    ss = {s["id"]: s for s in m["shipments"]}
    js = {j["id"]: j for j in m["trips"]}
    prs = {(p["shipment"], p["trip"]): p for p in m["pairs"]}
    ok = eligible_pairs(raw)
    bad: list[str] = []
    if set(choice) != set(ss):
        bad.append("R1")
    load = dict.fromkeys(js, 0)
    cost, kg = Fraction(0), 0
    for sid, tid in choice.items():
        s = ss[sid]
        if tid is None:
            cost += s["truck_vnd_per_container"] * (s["n20"] + s["n40"])
            kg += s["truck_kgco2e"]
            continue
        if (sid, tid) not in ok:
            bad.append("R3/R4")
        p = prs[sid, tid]
        load[tid] += _teu(s)
        kg += p["kgco2e"]
        cost += (s["n20"] + s["n40"]) * (
            p["multimodal_vnd_per_container"]
            + Fraction(s["penalty_vnd_per_container"] * p["p_bps"], 10000)
        )
    opened = {t for t in {t for t in choice.values() if t}}
    for tid in opened:
        cost += js[tid]["fixed_vnd"]
        if load[tid] > js[tid]["capacity_teu"]:
            bad.append("R2")
    if sum(js[t]["chartered"] for t in opened) > m["max_chartered_trips"]:
        bad.append("R5")
    for lk in m.get("locks", []):
        want = None if lk["option"] == "ROAD" else lk["option"]
        if choice.get(lk["shipment"]) != want:
            bad.append("R6")
    if kg > m["emission_cap_kgco2e"]:
        bad.append("R7")
    return {
        "violations": sorted(set(bad)),
        "cost_vnd": cost,
        "kgco2e": kg,
        "opened": sorted(opened),
        "load_teu": {k: v for k, v in load.items() if v},
    }


def brute_force(raw: dict[str, Any], limit: int = 400_000) -> dict[str, Any]:
    """Exhaustive optimum for small fixtures. Returns status and optimal cost."""
    m = raw["model"]
    sids = [s["id"] for s in m["shipments"]]
    tids = [j["id"] for j in m["trips"]]
    ok = eligible_pairs(raw)
    options = [[None, *[t for t in tids if (sid, t) in ok]] for sid in sids]
    size = 1
    for o in options:
        size *= len(o)
    if size > limit:
        return {"status": "TOO_LARGE", "space": size}
    best, best_costs, count = None, [], 0
    for combo in product(*options):
        choice = dict(zip(sids, combo, strict=True))
        r = check_plan(raw, choice)
        if r["violations"]:
            continue
        count += 1
        if best is None or r["cost_vnd"] < best:
            best, best_costs = r["cost_vnd"], [choice]
        elif r["cost_vnd"] == best:
            best_costs.append(choice)
    if best is None:
        return {"status": "INFEASIBLE", "space": size, "feasible_plans": 0}
    return {
        "status": "OPTIMAL",
        "cost_vnd": best,
        "space": size,
        "feasible_plans": count,
        "optimal_plan_count": len(best_costs),
    }


def min_possible_kg(raw: dict[str, Any]) -> int:
    """Smallest total CO2e over R3/R4-eligible options, ignoring R2/R5/R6."""
    m = raw["model"]
    ok = eligible_pairs(raw)
    prs = {(p["shipment"], p["trip"]): p for p in m["pairs"]}
    total = 0
    for s in m["shipments"]:
        best = s["truck_kgco2e"]
        for (sid, tid), p in prs.items():
            if sid == s["id"] and (sid, tid) in ok:
                best = min(best, p["kgco2e"])
        total += best
    return total
