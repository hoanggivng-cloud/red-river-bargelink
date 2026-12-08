"""TV1-08G independent oracle: R5, charter limit, weights, capacity, INFEASIBLE.

``oracle_f5`` enumerates every allocation without calling the MILP, the validator or
``F5Problem.eligible``. Here the solver (``milp.solve_plan``, ``multiobjective``) is
compared with it on a hand-built synthetic 10-lot instance (at most 184,320 allocations
before pruning, so fully enumerable) on solve status, cost, CO2e, assignment and the
constraints each result says it applied. Every rule is also shown to *bind*: switching
it off in the oracle gives a strictly cheaper optimum.

All data are SYNTHETIC test inputs written for this file; nothing is real or approved.
"""

from datetime import UTC, datetime, timedelta
from fractions import Fraction

import oracle_f5 as oracle
import pytest

from bargelink_optimizer import multiobjective as mo
from bargelink_optimizer.f5_input import prepare_problem
from bargelink_optimizer.f7_benchmark import GENERATOR_CONFIG, synthetic_prechecks
from bargelink_optimizer.milp import solve_plan

WEEK = datetime(2026, 11, 2, tzinfo=UTC)
BETA = 1000
PENALTY = 10_000_000


def iso(hours):
    return (WEEK + timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%SZ")


def build(lots, trips, *, max_chartered, cap=10**6, locks=None):
    """A valid f5-offline.1 payload from compact tables, with its prechecks.

    lots:  (id, n20, n40, ready_h, cutoff_h, truck_vnd, [(p_bps, mm_vnd, kg, dray_h)])
    trips: (id, chartered, departure_h, capacity_teu, fixed_vnd)
    """
    shipments, pairs, road, multi, fixed = [], [], [], [], []
    for sid, n20, n40, ready, cutoff, truck, per_trip in lots:
        count = n20 + n40
        shipments.append(
            {
                "id": sid,
                "park": "SYN-IP-A",
                "terminal": "SYN-PORT",
                "n20": n20,
                "n40": n40,
                "ready_at": iso(ready),
                "cutoff_at": iso(cutoff),
                "truck_vnd_per_container": truck,
                "penalty_vnd_per_container": PENALTY,
                "truck_kgco2e": 100 * count + 50 * n40,
            }
        )
        road.append(
            {
                "shipment": sid,
                "basis": "VND/container",
                "components": [{"code": "TRUCK", "amount_vnd": truck}],
            }
        )
        for (tid, *_), (p_bps, mm, kg, dray) in zip(trips, per_trip, strict=True):
            pairs.append(
                {
                    "shipment": sid,
                    "trip": tid,
                    "multimodal_vnd_per_container": mm,
                    "p_bps": p_bps,
                    "drayage_h": dray,
                    "terminal_buffer_h": 3,
                    "kgco2e": kg,
                }
            )
            multi.append(
                {
                    "shipment": sid,
                    "trip": tid,
                    "basis": "VND/container",
                    "components": [{"code": "MULTIMODAL", "amount_vnd": mm}],
                }
            )
    trip_rows = []
    for tid, chartered, departure, capacity, fixed_vnd in trips:
        trip_rows.append(
            {
                "id": tid,
                "icd": "SYN-ICD",
                "terminal": "SYN-PORT",
                "departure_at": iso(departure),
                "arrival_at": iso(departure + 6),
                "capacity_teu": capacity,
                "fixed_vnd": fixed_vnd,
                "chartered": chartered,
            }
        )
        fixed.append(
            {
                "trip": tid,
                "basis": "VND/trip",
                "components": [{"code": "BARGE_FIXED", "amount_vnd": fixed_vnd}],
            }
        )
    model = {
        "status": "synthetic",
        "reason": "SYNTHETIC TV1-08G oracle instance; invented numbers, no real data.",
        "industrial_parks": ["SYN-IP-A"],
        "icd": "SYN-ICD",
        "terminal": "SYN-PORT",
        "beta_bps": BETA,
        "max_chartered_trips": max_chartered,
        "emission_cap_kgco2e": cap,
        "shipments": shipments,
        "trips": trip_rows,
        "pairs": pairs,
    }
    if locks:
        model["locks"] = locks
    payload = {
        "contract_version": "f5-offline.1",
        "scenario_id": "TEST_ONLY_TV1_08G_ORACLE",
        "data_status": "synthetic",
        "seed": 20261208,
        "generation_method": "Hand-built test-only instance; not approved data.",
        "model": model,
        "road_costs": road,
        "multimodal_costs": multi,
        "trip_costs": fixed,
    }
    external, loading = synthetic_prechecks(payload, GENERATOR_CONFIG["prechecks"])
    return payload, external, loading


# ------------------------------------------------------------- the instances
# Trips J1/J2 are chartered (at most one may open), J3/J4 are scheduled.
TRIPS = [
    ("J1", True, 96, 6, 2_000_000),
    ("J2", True, 120, 6, 2_500_000),
    ("J3", False, 144, 6, 4_000_000),
    ("J4", False, 168, 4, 1_000_000),
]
MM_BASE = (6_500_000, 6_800_000, 7_900_000, 8_600_000)  # VND / container
KG_PER_CONTAINER = (45, 40, 50, 30)  # barge kgCO2e / container; road is 100


def lot_row(
    index, sid, n20, n40, ready, cutoff, truck, p_bps, dray=(3, 3, 3, 3), discount=None
):
    count = n20 + n40
    per_trip = [
        (
            p_bps[j],
            MM_BASE[j] + 20_000 * index - (discount or {}).get(j, 0),
            count * KG_PER_CONTAINER[j] + 20 * n40,
            dray[j],
        )
        for j in range(4)
    ]
    return (sid, n20, n40, ready, cutoff, truck, per_trip)


# p_bps above BETA (1200) are R4-excluded; cutoff 110 leaves only J1 in time; L05's
# 8 h drayage to J1 misses its departure. Options per lot: 4,4,2,4,3,4,2,3,4,5.
LOTS = [
    lot_row(1, "L01", 2, 0, 10, 300, 9_000_000, (400, 600, 1200, 800)),
    lot_row(2, "L02", 1, 0, 14, 300, 8_000_000, (200, 1200, 600, 400)),
    lot_row(3, "L03", 0, 1, 18, 110, 9_500_000, (600, 400, 200, 1200)),
    # (L04, J1) is R4-excluded (1200 > beta) yet very cheap: R4 must bind on cost too.
    lot_row(
        4,
        "L04",
        2,
        0,
        22,
        300,
        8_500_000,
        (1200, 400, 800, 600),
        discount={0: 2_500_000},
    ),
    lot_row(5, "L05", 0, 1, 90, 300, 9_000_000, (200, 600, 1200, 400), (8, 3, 3, 3)),
    lot_row(6, "L06", 1, 0, 26, 300, 7_500_000, (800, 200, 400, 1200)),
    lot_row(7, "L07", 2, 0, 30, 110, 9_000_000, (400, 800, 600, 200)),
    lot_row(8, "L08", 0, 1, 34, 300, 9_500_000, (1200, 1200, 600, 400)),
    lot_row(9, "L09", 1, 0, 38, 300, 8_000_000, (600, 400, 1200, 200)),
    lot_row(10, "L10", 2, 0, 42, 300, 8_500_000, (200, 800, 400, 600)),
]
ENUMERATION_BOUND = 4 * 4 * 2 * 4 * 3 * 4 * 2 * 3 * 4 * 5  # 184,320


def ten_lots(**kwargs):
    return build(LOTS, TRIPS, max_chartered=1, **kwargs)


def kw(external, loading):
    return {
        "external_checks": external,
        "icd_loading_checks": loading,
        "allow_synthetic": True,
    }


@pytest.fixture(scope="module")
def ten():
    payload, external, loading = ten_lots()
    return payload, external, loading, oracle.enumerate_plans(payload, external)


def allocation(result):
    return {a["shipment_id"]: a["trip_id"] for a in result["plan"]["assignments"]}


# ------------------------------------------------------ the oracle itself, by hand
HAND_LOTS = [  # A 1x20ft p=10%, B 1x20ft p=5%, C 1x40ft p=8%; one 3-TEU scheduled trip
    ("A", 1, 0, 0, 300, 10_000_000, [(1000, 6_000_000, 40, 3)]),
    ("B", 1, 0, 0, 300, 10_000_000, [(500, 6_000_000, 40, 3)]),
    ("C", 0, 1, 0, 300, 10_000_000, [(800, 6_000_000, 60, 3)]),
]
HAND_TRIP = [("J1", False, 96, 3, 4_000_000)]


def hand():
    return build(HAND_LOTS, HAND_TRIP, max_chartered=1)


def test_oracle_matches_a_calculation_done_by_hand():
    """Barge cost/container: A 6.0+1.0=7.0M, B 6.0+0.5=6.5M, C 6.0+0.8=6.8M; road 10M;
    trip 4.0M, 3 TEU (A=1, B=1, C=2 TEU). Pairs on the trip: {A,B}=27.5M, {A,C}=27.8M,
    {B,C}=27.3M (the cheapest, A by road), all three need 4 TEU and are not allowed
    (24.3M if they were), all road 30.0M. kgCO2e: road 100/100/150, barge 40/40/60, so
    the cheapest plan emits 100+40+60 = 200."""
    payload, external, _ = hand()
    plans = oracle.enumerate_plans(payload, external)
    by_cost = {p.cost for p in plans}
    assert Fraction(27_300_000) in by_cost and Fraction(24_300_000) not in by_cost
    best = oracle.cheapest(plans)
    assert (best.cost, best.co2) == (27_300_000, 200)
    assert best.allocations == [{"A": None, "B": "J1", "C": "J1"}]
    free = oracle.enumerate_plans(payload, external, capacity=False)
    assert oracle.cheapest(free).cost == 24_300_000  # capacity is what stops it
    assert oracle.balanced(plans, 199) is None  # 200 is the least kgCO2e attainable
    assert oracle.green(plans, 500_000).allocations == best.allocations


def test_solver_agrees_with_the_hand_calculation():
    payload, external, loading = hand()
    result = mo.solve_mode(payload, mode="cheapest", **kw(external, loading))
    assert result["status"] == "OPTIMAL"
    assert result["summary"]["total_cost_vnd"] == "27300000"
    assert result["summary"]["total_co2e_kg"] == "200"
    assert allocation(result) == {"A": None, "B": "J1", "C": "J1"}


def test_oracle_weight_rule_on_its_own_data():
    """Weights cannot bind for an admitted instance (admission needs each trip budget
    to cover all its eligible lots), so the oracle's weight rule is checked directly
    with a budget the solver would refuse: gross A = 20,000, B = 20,000, C = 30,000 kg
    and J1 holds 45,000. {B,C} and {A,C} (50,000 each) no longer fit, {A,B} (40,000)
    does: the optimum becomes A+B on J1 and C by road (7.0+6.5+4.0+10.0 = 27.5M,
    230 kg)."""
    payload, external, _ = hand()
    external["trip_weight_budgets"]["J1"]["available_container_gross_kg"] = 45_000
    assert not oracle.weight_admission_ok(payload, external)  # the solver rejects it
    best = oracle.cheapest(oracle.enumerate_plans(payload, external))
    assert (best.cost, best.co2) == (27_500_000, 230)
    assert best.allocations == [{"A": "J1", "B": "J1", "C": None}]
    free = oracle.enumerate_plans(payload, external, weights=False)
    assert oracle.cheapest(free).cost == 27_300_000  # weight is what changed it


# ------------------------------------------------------------- 10 lots: rules bind
def test_ten_lot_instance_is_fully_enumerable(ten):
    payload, external, _, plans = ten
    assert len(payload["model"]["shipments"]) == 10
    assert 0 < len(plans) <= ENUMERATION_BOUND
    assert len({p.allocation for p in plans}) == len(plans)


def test_capacity_r5_and_risk_each_bind(ten):
    payload, external, _, plans = ten
    best = oracle.cheapest(plans).cost
    for rule in ("capacity", "charter_limit", "risk"):
        relaxed = oracle.enumerate_plans(payload, external, **{rule: False})
        assert oracle.cheapest(relaxed).cost < best, rule
    # the charter limit really is what stops two chartered trips opening
    relaxed = oracle.enumerate_plans(payload, external, charter_limit=False)
    assert any({"J1", "J2"} <= p.trips() for p in relaxed)
    assert not any({"J1", "J2"} <= p.trips() for p in plans)


def test_weights_never_bind_once_the_instance_is_admitted(ten):
    """Admission demands budget >= gross of all eligible lots, so the weight row is
    redundant in the MILP; the oracle confirms it on this instance."""
    payload, external, _, plans = ten
    assert oracle.weight_admission_ok(payload, external)
    unweighted = oracle.enumerate_plans(payload, external, weights=False)
    assert {p.allocation for p in unweighted} == {p.allocation for p in plans}


# ------------------------------------------------- 10 lots: solver == oracle (modes)
def assert_stage_proofs(result):
    for row in result["stages"]:
        evidence = row["optimality"]
        assert evidence["claimed_by_solver"] == "OPTIMAL"
        assert evidence["proven_optimal"] is True and evidence["bound_closes_gap"]
        value = (
            row["total_cost_vnd"] if row["minimize"] == "cost" else row["total_co2e_kg"]
        )
        assert Fraction(evidence["objective"]) == Fraction(value)
        assert evidence["bound_consistent"] is True
    assert result["lexicographic_checks"]
    assert all(c["holds"] for c in result["lexicographic_checks"])


def assert_matches(result, expected, plans):
    if expected is None:
        assert result["status"] == "INFEASIBLE"
        assert result["failed_stage"] == result["stages"][0]["stage"]
        assert result["plan"] is None and result["summary"] is None
        assert result["lexicographic_checks"] == []
        return
    assert result["status"] == "OPTIMAL", result["stages"]
    assert Fraction(result["summary"]["total_cost_vnd"]) == expected.cost
    assert Fraction(result["summary"]["total_co2e_kg"]) == expected.co2
    got = allocation(result)
    assert got in expected.allocations
    assert {r["trip_id"] for r in result["plan"]["opened_trip_costs"]} == {
        t for t in got.values() if t
    }
    chosen = next(p for p in plans if p.as_dict() == got)
    assert (chosen.cost, chosen.co2) == (expected.cost, expected.co2)
    assert result["plan"]["verification"]["violations"] == []
    assert_stage_proofs(result)


def eps_values(plans):
    co2s = sorted({p.co2 for p in plans})
    low, high = co2s[0], co2s[-1]
    out = {low - 1, low, low + 1, (low + high) // 2, high, high * 10}
    return sorted(e for e in out if e >= 0)


def test_cheapest_matches_the_oracle(ten):
    payload, external, loading, plans = ten
    result = mo.solve_mode(payload, mode="cheapest", **kw(external, loading))
    expected = oracle.cheapest(plans)
    assert_matches(result, expected, plans)
    c = result["constraints"]
    assert (
        c["emission_cap_applied_kgco2e"] is None and c["cost_cap_applied_vnd"] is None
    )
    assert c["payload_emission_cap_applied"] is False
    first, tie = result["stages"]
    assert (first["emission_cap_kgco2e"], first["cost_cap_vnd"]) == (None, None)
    assert (
        tie["cost_cap_vnd"] == str(expected.cost) and tie["emission_cap_kgco2e"] is None
    )


def test_balanced_matches_the_oracle_for_every_epsilon(ten):
    payload, external, loading, plans = ten
    seen = set()
    for eps in eps_values(plans):
        result = mo.solve_mode(
            payload, mode="balanced", epsilon_kgco2e=eps, **kw(external, loading)
        )
        expected = oracle.balanced(plans, eps)
        assert_matches(result, expected, plans)
        c = result["constraints"]
        assert c["emission_cap_applied_kgco2e"] == eps
        assert c["payload_emission_cap_applied"] is False
        assert all(s["emission_cap_kgco2e"] == eps for s in result["stages"])
        if expected is not None:
            assert Fraction(result["summary"]["total_co2e_kg"]) <= eps
            seen.add(expected.cost)
    assert len(seen) >= 3  # epsilon really moves the optimum on this instance


DELTAS = (0, 1, 150_000, 400_000, 1_000_000, 3_000_000, 10**10)


@pytest.mark.parametrize("delta", DELTAS)
def test_green_matches_the_oracle_and_respects_the_cost_cap(ten, delta):
    payload, external, loading, plans = ten
    result = mo.solve_mode(
        payload, mode="green", delta_vnd=delta, **kw(external, loading)
    )
    expected = oracle.green(plans, delta)
    assert_matches(result, expected, plans)
    c_min = min(p.cost for p in plans)
    cap = c_min + delta
    assert Fraction(result["reference"]["c_min_vnd"]) == c_min
    assert result["constraints"]["cost_cap_applied_vnd"] == str(cap)
    assert result["constraints"]["emission_cap_applied_kgco2e"] is None
    assert Fraction(result["summary"]["total_cost_vnd"]) <= cap


def test_solve_plan_with_the_r7_cap_matches_the_oracle(ten):
    payload, external, loading, plans = ten
    for cap in eps_values(plans):
        p = {**payload, "model": {**payload["model"], "emission_cap_kgco2e": cap}}
        result = solve_plan(p, **kw(external, loading))
        expected = oracle.min_cost_under_cap(plans, cap)
        if expected is None:
            assert result["solve_status"] == "INFEASIBLE" and result["metrics"] is None
            continue
        assert result["solve_status"] == "OPTIMAL"
        assert Fraction(result["metrics"]["total_cost_vnd"]) == expected.cost
        got = {a["shipment_id"]: a["trip_id"] for a in result["assignments"]}
        assert got in expected.allocations
        chosen = next(q for q in plans if q.as_dict() == got)
        assert Fraction(result["metrics"]["total_co2e_kg"]) == chosen.co2 <= cap
        assert result["verification"]["violations"] == []
        assert result["execution"]["optimality"]["proven_optimal"] is True


def test_pareto_sweep_lands_on_the_oracle_front(ten):
    payload, external, loading, plans = ten
    points = oracle.front(plans)
    out = mo.pareto_front(payload, points=10, **kw(external, loading))
    assert out["status"] == "OPTIMAL"
    assert out["anchors"]["e_hi_kgco2e"] == points[0][1]
    assert out["anchors"]["e_lo_kgco2e"] == points[-1][1]
    assert len(points) >= 3
    for row in out["rows"]:
        point = (Fraction(row["total_cost_vnd"]), Fraction(row["total_co2e_kg"]))
        assert point in points
        expected = oracle.balanced(plans, row["epsilon_kgco2e"])
        assert point == (expected.cost, expected.co2)
        assert row["dominated"] is False


# ------------------------------------------------------------ 10 lots: INFEASIBLE
def infeasible_cases():
    """name -> locks; each leaves the oracle with no allocation at all."""
    return {
        # R6: one lot forced to ROAD and to a trip
        "conflicting_locks": [
            {"shipment": "L01", "option": "ROAD"},
            {"shipment": "L01", "option": "J1"},
        ],
        # R4: p_bps 1200 > beta, so the pair does not exist for the solver
        "lock_on_a_risk_excluded_pair": [{"shipment": "L01", "option": "J3"}],
        # R3: L03 cannot reach J2 in time
        "lock_on_a_pair_that_misses_its_cutoff": [{"shipment": "L03", "option": "J2"}],
        # R2: J4 holds 4 TEU; L04, L08 and L10 are 2 + 2 + 2 TEU
        "locks_over_capacity": [
            {"shipment": "L04", "option": "J4"},
            {"shipment": "L08", "option": "J4"},
            {"shipment": "L10", "option": "J4"},
        ],
        # R5: J1 and J2 are both chartered, max_chartered_trips is 1
        "locks_over_the_charter_limit": [
            {"shipment": "L01", "option": "J1"},
            {"shipment": "L06", "option": "J2"},
        ],
    }


@pytest.mark.parametrize("name", sorted(infeasible_cases()))
def test_infeasible_cases_agree_between_oracle_and_every_solver_path(name):
    payload, external, loading = ten_lots(locks=infeasible_cases()[name])
    assert oracle.enumerate_plans(payload, external) == []
    plan = solve_plan(payload, **kw(external, loading))
    assert plan["solve_status"] == "INFEASIBLE" and plan["assignments"] == []
    assert plan["execution"]["optimality"]["proven_optimal"] is False
    for mode, extra in [
        ("cheapest", {}),
        ("green", {"delta_vnd": 10**10}),
        ("balanced", {"epsilon_kgco2e": 10**6}),
    ]:
        result = mo.solve_mode(payload, mode=mode, **extra, **kw(external, loading))
        assert_matches(result, None, [])
        assert result["objective"]["tie_break"] is None  # never reached


def test_each_infeasible_case_is_feasible_without_its_rule():
    """Not infeasible by accident: dropping the one rule lets each case solve."""
    cases = infeasible_cases()
    payload, external, _ = ten_lots(locks=cases["locks_over_capacity"])
    assert oracle.enumerate_plans(payload, external, capacity=False)
    payload, external, _ = ten_lots(locks=cases["locks_over_the_charter_limit"])
    assert oracle.enumerate_plans(payload, external, charter_limit=False)
    payload, external, _ = ten_lots(locks=cases["lock_on_a_risk_excluded_pair"])
    assert oracle.enumerate_plans(payload, external, risk=False)


def test_epsilon_below_the_least_emission_is_infeasible_and_not_relaxed(ten):
    payload, external, loading, plans = ten
    eps = min(p.co2 for p in plans) - 1
    result = mo.solve_mode(
        payload, mode="balanced", epsilon_kgco2e=eps, **kw(external, loading)
    )
    assert_matches(result, oracle.balanced(plans, eps), plans)
    assert result["constraints"]["emission_cap_applied_kgco2e"] == eps


# --------------------------------------------------------------- weight admission
def test_weight_budget_equal_to_the_eligible_gross_is_admitted_and_matches():
    payload, external, loading = ten_lots()
    gross = oracle.eligible_gross(payload, external)
    for tid, kilos in gross.items():
        external["trip_weight_budgets"][tid]["available_container_gross_kg"] = kilos
    assert oracle.weight_admission_ok(payload, external)
    plans = oracle.enumerate_plans(payload, external)
    result = mo.solve_mode(payload, mode="cheapest", **kw(external, loading))
    assert_matches(result, oracle.cheapest(plans), plans)


def test_weight_budget_one_kilo_short_is_rejected_by_both():
    payload, external, loading = ten_lots()
    gross = oracle.eligible_gross(payload, external)
    tid = max(gross, key=gross.get)
    external["trip_weight_budgets"][tid]["available_container_gross_kg"] = (
        gross[tid] - 1
    )
    assert not oracle.weight_admission_ok(payload, external)
    with pytest.raises(ValueError, match="conservative gross precheck failed"):
        prepare_problem(payload, external, loading, allow_synthetic=True)
    with pytest.raises(ValueError, match="conservative gross precheck failed"):
        mo.solve_mode(payload, mode="cheapest", **kw(external, loading))
