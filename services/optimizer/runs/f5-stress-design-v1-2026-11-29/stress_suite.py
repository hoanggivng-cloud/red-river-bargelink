"""F5 stress-test suite definitions (SYNTHETIC, independent of the BASE run and of
the F7 benchmark generator).

Expectations are derived by hand or by closed-form arithmetic written here, NOT by
running F5/GREEDY. They are frozen before any solver output is read. A failed
expectation is reported as a failure; fixtures are never retuned to pass.

Several fixtures are *mechanism tests*: they are constructed so that one constraint
binds. They show what each method does when that constraint binds, not how often it
binds in practice. Control fixtures (``*_control``) are constructed so that the
mechanism is absent and GREEDY is expected to tie MILP.
"""

import math
import random
from fractions import Fraction
from typing import Any

from stress_lib import (
    BARGE_KG,
    ROAD_KG,
    ROAD_VND,
    build,
    eligible_pairs,
    lot,
    min_possible_kg,
    trip,
)

M = 1_000_000
PEN = 1_500_000


def price_fn(vnd20=4_600_000, vnd40=7_000_000, p=200, by_lot=None):
    """Barge VND/container by container type, optionally overridden per lot."""

    def fn(s, j):
        base = vnd40 if s["n40"] else vnd20
        v = {"vnd": base, "p": p}
        if by_lot and s["id"] in by_lot:
            v.update(by_lot[s["id"]])
        return v

    return fn


def case(cid, family, purpose, assumptions, seed, raw, expect, param=None):
    return {
        "id": cid,
        "family": family,
        "param": param,
        "purpose": purpose,
        "assumptions": assumptions,
        "seed": seed,
        "raw": raw,
        "expect": expect,
    }


def lots_20(n, cutoff=120):
    return [lot(f"L{i}", n20=2, cutoff_h=cutoff) for i in range(1, n + 1)]


def eff_cost(s, price, p, pen=PEN):
    """Exact expected VND of one lot on barge (excluding trip fixed cost)."""
    return (s["n20"] + s["n40"]) * (price + Fraction(pen * p, 10000))


def decoupled_optimum(raw) -> Fraction:
    """Optimum when R2/R5/R6/R7 do not bind and every F_j = 0: each lot independently
    takes min(road, cheapest eligible barge pair). Only valid for such fixtures."""
    m = raw["model"]
    ok = eligible_pairs(raw)
    total = Fraction(0)
    for s in m["shipments"]:
        best = Fraction(s["truck_vnd_per_container"] * (s["n20"] + s["n40"]))
        for p in m["pairs"]:
            if p["shipment"] == s["id"] and (s["id"], p["trip"]) in ok:
                best = min(
                    best,
                    eff_cost(
                        s,
                        p["multimodal_vnd_per_container"],
                        p["p_bps"],
                        s["penalty_vnd_per_container"],
                    ),
                )
        total += best
    return total


# ------------------------------------------------------------------------ fixtures
def core_cases() -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []

    # S01/S02 fixed trip cost ---------------------------------------------------
    for tag, fixed, greedy_equal in (("S01", 4 * M, False), ("S02", 1 * M, True)):
        raw = build(
            f"STRESS_{tag}_FIXED_{fixed // M}M",
            20261201,
            lots_20(4),
            [trip("J1", fixed=fixed), trip("J2", fixed=fixed)],
            price_fn(),
        )
        # Per lot: road 2*5.8M = 11.6M; barge 2*(4.6M+30k) = 9.26M, saving 2.34M.
        milp = 4 * 9_260_000 + fixed
        out.append(
            case(
                f"{tag}_fixed_cost_{fixed // M}m",
                "fixed_cost",
                "F_j>0: opening a trip pays only if several lots share it."
                if not greedy_equal
                else "Control: F_j below one lot's saving; GREEDY should tie MILP.",
                "4 identical 2x20ft lots; 2 identical trips cap 48 TEU, F per trip; "
                "p=200 bps; non-binding R2/R5/R7. Hand values: road lot 11.6M, "
                "barge lot 9.26M.",
                20261201,
                raw,
                {
                    "milp_status": "OPTIMAL",
                    "milp_cost": milp,
                    "opened_trips": 1,
                    "greedy_cost": milp if greedy_equal else 4 * 11_600_000,
                    "greedy_vs_milp": "equal" if greedy_equal else "greater",
                    "all_road_cost": 4 * 11_600_000,
                },
            )
        )

    # S03 capacity knapsack and control
    for tag, cap in (("S03", 8), ("S03C", 16)):
        shipments = [
            lot("L1", n40=3, cutoff_h=90),
            lot("L2", n40=2, cutoff_h=100),
            lot("L3", n40=2, cutoff_h=110),
        ]
        by_lot = {
            "L1": {"vnd": 6_750_000},
            "L2": {"vnd": 5_900_000},
            "L3": {"vnd": 5_900_000},
        }
        raw = build(
            f"STRESS_{tag}_CAP_{cap}",
            20261202,
            shipments,
            [trip("J1", cap=cap)],
            price_fn(by_lot=by_lot),
        )
        l1, l23 = 3 * (6_750_000 + 30_000), 2 * (5_900_000 + 30_000)
        road = 3 * 6_900_000 + 2 * 2 * 6_900_000
        if cap == 8:
            # MILP: L2+L3 on barge (8 TEU), L1 (6 TEU) road.
            # GREEDY: earliest cutoff L1 takes 6 TEU; L2, L3 no longer fit.
            milp = 3 * 6_900_000 + 2 * l23
            greedy, rel = l1 + 2 * (2 * 6_900_000), "greater"
        else:
            milp = l1 + 2 * l23
            greedy, rel = milp, "equal"
        out.append(
            case(
                f"{tag}_capacity_{cap}teu",
                "capacity",
                "R2 binding: three lots compete for 8 TEU (knapsack)."
                if cap == 8
                else "Control: capacity 16 TEU, R2 non-binding.",
                "L1 6 TEU saves 0.36M total; L2,L3 4 TEU save 1.94M each; L1 has "
                "the earliest cutoff (GREEDY's order). Mechanism test, not "
                "representative of real price spreads.",
                20261202,
                raw,
                {
                    "milp_status": "OPTIMAL",
                    "milp_cost": milp,
                    "greedy_cost": greedy,
                    "greedy_vs_milp": rel,
                    "all_road_cost": road,
                },
            )
        )

    # S04 deadline binding
    sh4 = [
        lot("A", n20=2, cutoff_h=60),
        lot("B", n20=2, cutoff_h=120),
        lot("C", n20=2, ready_h=30, cutoff_h=110),
        lot("D", n20=2, cutoff_h=50),
        lot("E", n20=2, cutoff_h=120),
    ]
    tr4 = [
        trip("J1", dep_h=24, arr_h=48, cap=4),
        trip("J2", dep_h=72, arr_h=96, cap=48),
    ]
    raw4 = build("STRESS_S04_DEADLINES", 20261203, sh4, tr4, price_fn())
    out.append(
        case(
            "S04_deadline_binding",
            "deadline",
            "R3 binding: some lots can only use one trip; D has no feasible trip.",
            "drayage 2 h, terminal buffer 4 h. A only J1 (J2 arrives too late); "
            "C only J2 (misses J1 departure); D neither -> forced ROAD; B,E both; "
            "J1 cap 4 TEU holds two lots.",
            20261203,
            raw4,
            {
                "milp_status": "OPTIMAL",
                "milp_cost": 11_600_000 + 4 * 9_260_000,
                "forbidden_pairs": [["A", "J2"], ["C", "J1"], ["D", "J1"], ["D", "J2"]],
                "forced_road": ["D"],
            },
        )
    )

    # S05 infeasible variants
    inf = []
    inf.append(
        ("lock_to_late_trip", {"locks": [{"shipment": "D", "option": "J1"}]}, None)
    )
    inf.append(("cap_below_minimum", {"cap_kg": min_possible_kg(raw4) - 1}, None))
    inf.append(
        (
            "k0_lock_chartered",
            {"locks": [{"shipment": "B", "option": "J2"}], "chartered": ["J2"]},
            None,
        )
    )
    inf.append(
        (
            "lock_overload_J1",
            {
                "locks": [
                    {"shipment": "A", "option": "J1"},
                    {"shipment": "E", "option": "J1"},
                    {"shipment": "B", "option": "J1"},
                ]
            },
            None,
        )
    )
    inf.append(
        (
            "conflicting_locks",
            {
                "locks": [
                    {"shipment": "B", "option": "ROAD"},
                    {"shipment": "B", "option": "J2"},
                ]
            },
            None,
        )
    )
    for name, kw, _ in inf:
        trips = [dict(t) for t in tr4]
        for t in trips:
            t["chartered"] = t["id"] in kw.get("chartered", [])
        raw = build(
            f"STRESS_S05_{name.upper()}",
            20261204,
            [dict(s) for s in sh4],
            trips,
            price_fn(),
            max_chartered=0,
            cap_kg=kw.get("cap_kg"),
            locks=kw.get("locks"),
        )
        out.append(
            case(
                f"S05_infeasible_{name}",
                "infeasible",
                "Proven-infeasible scenario: solver must say INFEASIBLE and no "
                "baseline may return a validated plan.",
                "Built on S04; infeasibility is by construction (see name).",
                20261204,
                raw,
                {"milp_status": "INFEASIBLE", "all_baselines_infeasible": True},
            )
        )

    # S06 emission cap sweep
    sh6 = [lot(f"T{i}", n20=2) for i in range(1, 5)] + [
        lot(f"F{i}", n40=2) for i in range(1, 5)
    ]
    base6 = 4 * 240 + 4 * 360
    for cap in (2400, 1920, 1900, 1740, 1500, 1200, 1199):
        raw = build(
            f"STRESS_S06_EPS_{cap}",
            20261205,
            [dict(s) for s in sh6],
            [trip("J1")],
            price_fn(),
            cap_kg=cap,
        )
        # Unconstrained: only 20ft lots on barge, 92.24M. Each 40ft lot moved to
        # barge costs +0.26M and cuts 180 kg; 20ft barge cuts 120 kg per lot.
        need_cut = max(0, 1920 - cap)
        k = math.ceil(need_cut / 180)
        e = {"milp_status": "OPTIMAL", "milp_cost": 92_240_000 + k * 260_000}
        if cap < 1200:
            e = {"milp_status": "INFEASIBLE"}
        assert base6 == 2400
        out.append(
            case(
                f"S06_epsilon_{cap}",
                "epsilon",
                "R7 sweep: tightening epsilon should force 40ft lots onto barge, "
                "cost nondecreasing, infeasible below the minimum.",
                "4 lots 2x20ft (barge cheaper) + 4 lots 2x40ft (barge +0.26M/lot); "
                "all-road 2400 kg; minimum 1200 kg; cap in kgCO2e.",
                20261205,
                raw,
                e,
                param=cap,
            )
        )

    # S07 beta sweep
    p7 = [0, 200, 800, 1400, 2500, 5000]
    for beta in (0, 200, 800, 1400, 2500, 5000, 10000):
        sh = [lot(f"R{i}", n20=2) for i in range(len(p7))]
        raw = build(
            f"STRESS_S07_BETA_{beta}",
            20261206,
            sh,
            [trip("J1")],
            lambda s, j: {"vnd": 4_600_000, "p": p7[int(s["id"][1:])]},
            beta_bps=beta,
        )
        out.append(
            case(
                f"S07_beta_{beta}",
                "beta",
                "R4 sweep: raising beta enlarges the feasible set; cost nonincreasing.",
                "6 lots 2x20ft with p = 0,200,800,1400,2500,5000 bps; every barge "
                "option stays cheaper than road after penalty; one trip, F=0.",
                20261206,
                raw,
                {"milp_status": "OPTIMAL", "milp_cost": int(decoupled_optimum(raw))},
                param=beta,
            )
        )

    # S08 K and locks
    def raw8(name, k, locks=None):
        return build(
            name,
            20261207,
            [lot(x, n20=2) for x in "ABCD"],
            [
                trip("JC1", cap=48, fixed=2 * M, chartered=True),
                trip("JC2", cap=48, fixed=2 * M, chartered=True),
                trip("JS", cap=2, fixed=0, chartered=False),
            ],
            price_fn(),
            max_chartered=k,
            locks=locks,
        )

    for k, cost in ((0, 44_060_000), (1, 39_040_000), (2, 39_040_000)):
        out.append(
            case(
                f"S08_K_{k}",
                "k",
                "R5 sweep: more chartered trips allowed never raises cost.",
                "4 lots 2x20ft; JC1,JC2 chartered cap 48 F=2M; JS own slot cap 2 "
                "TEU F=0. Hand values: K=0 44.06M, K>=1 39.04M.",
                20261207,
                raw8(f"STRESS_S08_K{k}", k),
                {"milp_status": "OPTIMAL", "milp_cost": cost},
                param=k,
            )
        )
    out.append(
        case(
            "S08_lock_road",
            "locks",
            "R6: lock lot A to ROAD with K=1.",
            "Same as S08 K=1; locking only restricts, so cost >= 39.04M (41.38M).",
            20261207,
            raw8("STRESS_S08_LOCK_ROAD", 1, [{"shipment": "A", "option": "ROAD"}]),
            {"milp_status": "OPTIMAL", "milp_cost": 41_380_000, "forced_road": ["A"]},
        )
    )
    out.append(
        case(
            "S08_lock_trip",
            "locks",
            "R6: lock lot A to chartered JC2 with K=1.",
            "JC2 is opened by the lock and consumes the one allowed charter; "
            "other lots join it. Cost 39.04M.",
            20261207,
            raw8("STRESS_S08_LOCK_JC2", 1, [{"shipment": "A", "option": "JC2"}]),
            {
                "milp_status": "OPTIMAL",
                "milp_cost": 39_040_000,
                "forced_trip": {"A": "JC2"},
            },
        )
    )

    # S09 price / penalty grid
    for ratio in (0.90, 0.95, 1.00, 1.05):
        for pi in (0, 1_500_000, 5_000_000, 15_000_000):
            price = round(ROAD_VND["40"] * ratio)
            sh = [lot(f"X{i}", n40=2, penalty=pi) for i in range(1, 5)]
            raw = build(
                f"STRESS_S09_R{int(ratio * 100)}_PI{pi // 1000}K",
                20261208,
                sh,
                [trip("J1")],
                price_fn(vnd40=price, p=800),
            )
            out.append(
                case(
                    f"S09_r{int(ratio * 100)}_pi{pi // 1000}k",
                    "price_penalty",
                    "40ft barge price ratio and penalty pi sweep: barge share "
                    "falls and cost rises as barge gets dearer or riskier.",
                    "4 lots 2x40ft, p=800 bps, one trip F=0; barge price = ratio "
                    "x road 6.9M/container. Barge is chosen iff price + pi*p < road.",
                    20261208,
                    raw,
                    {
                        "milp_status": "OPTIMAL",
                        "milp_cost": int(decoupled_optimum(raw)),
                    },
                    param=[ratio, pi],
                )
            )
    return out


# ------------------------------------------------------------------- random suite
REGIMES = {
    "A_loose": "F=0, ample capacity, loose epsilon.",
    "B_capacity": "F=0, total trip capacity = 40% of demand TEU.",
    "C_fixed_cost": "F in {2,4,6}M, half the trips chartered, K=ceil(trips/4).",
    "D_emission": "F=0, epsilon = min + 25% of (all-road - min).",
}
SIZES = (10, 30, 60, 120)
SEEDS_FINAL = tuple(range(20261201, 20261231))  # 30 frozen seeds, run once
SEEDS_SMOKE = (
    20260101,
    20260102,
    20260103,
)  # code check only, never reported as results


def random_instance(n: int, seed: int, regime: str) -> dict[str, Any]:
    if regime not in REGIMES or n < 1:
        raise ValueError((n, regime))
    rng = random.Random(f"{regime}:{n}:{seed}")
    lots = []
    for i in range(n):
        n20, n40 = rng.choice([(1, 0), (2, 0), (3, 0), (0, 1), (0, 2)])
        ready = rng.randint(0, 48)
        cutoff = ready + rng.choice([60, 72, 84, 96, 108, 120, 132, 144])
        lots.append(
            lot(
                f"S{i:03}",
                n20=n20,
                n40=n40,
                ready_h=ready,
                cutoff_h=cutoff,
                park="SYN-P" + str(1 + i % 3),
            )
        )
    m = max(2, math.ceil(n / 6))
    demand = sum(s["n20"] + 2 * s["n40"] for s in lots)
    caps = (
        [max(2, 2 * math.floor(0.4 * demand / m / 2))] * m
        if regime == "B_capacity"
        else [rng.choice([16, 24, 32, 48]) for _ in range(m)]
    )
    trips = []
    for k in range(m):
        dep = 24 + (120 * k) // m
        fixed = rng.choice([2 * M, 4 * M, 6 * M]) if regime == "C_fixed_cost" else 0
        trips.append(
            trip(
                f"J{k:03}",
                dep_h=dep,
                arr_h=dep + 24,
                cap=caps[k],
                fixed=fixed,
                chartered=(regime == "C_fixed_cost" and k % 2 == 0),
            )
        )
    table = {}
    for s in lots:
        for j in trips:
            base = (
                rng.randrange(4_400_000, 5_400_001, 100_000)
                if s["n20"]
                else (rng.randrange(6_400_000, 7_400_001, 100_000))
            )
            table[s["id"], j["id"]] = {
                "vnd": base,
                "p": rng.choice([200, 800, 1400]),
                "dray": rng.randint(1, 3),
                "buf": rng.randint(2, 6),
            }
    k_max = math.ceil(m / 4) if regime == "C_fixed_cost" else 0
    raw = build(
        f"STRESS_RANDOM_{regime}_N{n}_S{seed}",
        seed,
        lots,
        trips,
        lambda s, j: table[s["id"], j["id"]],
        beta_bps=1000,
        max_chartered=k_max,
    )
    if regime == "D_emission":
        lo = min_possible_kg(raw)
        hi = sum(s["truck_kgco2e"] for s in lots)
        raw["model"]["emission_cap_kgco2e"] = lo + (hi - lo) // 4
    return raw


assert ROAD_KG and BARGE_KG  # constants documented in design.md
