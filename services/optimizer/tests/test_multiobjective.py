"""TV1-08 cheapest / balanced / green and the trade-off sweep vs an exhaustive oracle.

The oracle enumerates every allocation of the (small) BASE CONTROL instance and its
test-only variants with its own eligibility, capacity, charter and lock rules and exact
Fractions -- it shares no code with the solver, F5Problem.eligible or the validator.
BASE data are read, never modified; variants are deep copies with a test scenario id.
"""

import hashlib
import json
import time
from datetime import datetime, timedelta
from fractions import Fraction
from itertools import product
from pathlib import Path

import pytest

from bargelink_optimizer import multiobjective as mo
from bargelink_optimizer.base_regression import EVIDENCE as BASE_EVIDENCE_PATH
from bargelink_optimizer.base_regression import EVIDENCE_SHA256, compare
from bargelink_optimizer.emissions import plan_emissions
from bargelink_optimizer.f5_input import prepare_problem
from bargelink_optimizer.f7_benchmark import generate_instance
from bargelink_optimizer.milp import optimality_evidence, solve_epsilon, solve_plan
from bargelink_optimizer.research_base import load_base
from bargelink_optimizer.validator import validate_plan

ROOT = Path(__file__).resolve().parents[3]
EVIDENCE = Path(__file__).resolve().parents[1] / "evidence/base-control-milp-v1.json"

# Exhaustive-oracle Pareto front of BASE CONTROL (cost VND, kgCO2e), R7 not imposed.
BASE_FRONT = [
    (151915200, 3360),
    (152165600, 3270),
    (152236000, 3180),
    (152486400, 3090),
    (152556800, 3000),
    (152807200, 2910),
    (153057600, 2820),
    (153308000, 2730),
]


# ---------------------------------------------------------------- instances
def base():
    payload, external, loading, _ = load_base(ROOT)
    return payload, external, loading


def variant(name):
    payload, external, loading = base()
    m = payload["model"]
    payload["scenario_id"] = f"TEST_ONLY_TV1_08_{name.upper()}"
    payload["generation_method"] = "Test-only variant of BASE; not approved BASE data."
    if name == "tight_capacity":
        for t in m["trips"]:
            t["capacity_teu"] = 12
    elif name == "low_beta":
        values = sorted(p["p_bps"] for p in m["pairs"])
        m["beta_bps"] = values[len(values) // 2]
    elif name == "zero_co2":
        # Test-only zeros: one ROAD coefficient and one barge pair coefficient.
        next(s for s in m["shipments"] if s["id"] == "SYN_KCN001_20")[
            "truck_kgco2e"
        ] = 0
        next(
            r
            for r in m["pairs"]
            if (r["shipment"], r["trip"]) == ("SYN_KCN002_20", "SYN_J1")
        )["kgco2e"] = 0
    elif name == "locked":
        m["locks"] = [
            {"shipment": "SYN_KCN001_20", "option": "ROAD"},
            {"shipment": "SYN_KCN006_40", "option": "SYN_J2"},
        ]
    else:
        assert name == "base"
    return payload, external, loading


VARIANTS = ["base", "tight_capacity", "low_beta", "locked", "zero_co2"]


def kw(external, loading):
    return {
        "external_checks": external,
        "icd_loading_checks": loading,
        "allow_synthetic": True,
    }


# ---------------------------------------------------------------- oracle
def enumerate_plans(payload):
    """Every feasible allocation: [(cost, co2, {shipment: trip|None})]."""
    m = payload["model"]
    trips = {t["id"]: t for t in m["trips"]}
    pairs = {(r["shipment"], r["trip"]): r for r in m["pairs"]}
    locks = {lk["shipment"]: lk["option"] for lk in m.get("locks", [])}
    dt = datetime.fromisoformat
    options = []
    for s in m["shipments"]:
        n = s["n20"] + s["n40"]
        teu = s["n20"] + 2 * s["n40"]
        opts = [
            (None, Fraction(n * s["truck_vnd_per_container"]), s["truck_kgco2e"], 0)
        ]
        for tid, t in trips.items():
            r = pairs[s["id"], tid]
            if (
                s["terminal"] == t["terminal"]
                and t["icd"] == m["icd"]
                and dt(s["ready_at"]) + timedelta(hours=r["drayage_h"])
                <= dt(t["departure_at"])
                and dt(t["arrival_at"]) + timedelta(hours=r["terminal_buffer_h"])
                <= dt(s["cutoff_at"])
                and r["p_bps"] <= m["beta_bps"]
            ):
                price = Fraction(r["multimodal_vnd_per_container"]) + Fraction(
                    s["penalty_vnd_per_container"] * r["p_bps"], 10000
                )
                opts.append((tid, n * price, r["kgco2e"], teu))
        if s["id"] in locks:
            want = None if locks[s["id"]] == "ROAD" else locks[s["id"]]
            opts = [o for o in opts if o[0] == want]
        options.append(opts)
    plans = []
    ids = [s["id"] for s in m["shipments"]]
    for choice in product(*options):
        used = {o[0] for o in choice if o[0]}
        if any(
            sum(o[3] for o in choice if o[0] == tid) > trips[tid]["capacity_teu"]
            for tid in used
        ):
            continue
        if sum(trips[t]["chartered"] for t in used) > m["max_chartered_trips"]:
            continue
        cost = sum(o[1] for o in choice) + sum(trips[t]["fixed_vnd"] for t in used)
        co2 = sum(o[2] for o in choice)
        plans.append((cost, co2, dict(zip(ids, (o[0] for o in choice), strict=True))))
    return plans


def lexi(plans, first, second):
    """Lexicographic optimum value pair and the set of allocations attaining it."""
    if not plans:
        return None
    best1 = min(first(p) for p in plans)
    tied = [p for p in plans if first(p) == best1]
    best2 = min(second(p) for p in tied)
    winners = [p for p in tied if second(p) == best2]
    return (winners[0][0], winners[0][1]), [w[2] for w in winners]


def oracle_cheapest(plans):
    return lexi(plans, lambda p: p[0], lambda p: p[1])


def oracle_green(plans, delta):
    c_min = min(p[0] for p in plans)
    return lexi(
        [p for p in plans if p[0] <= c_min + delta], lambda p: p[1], lambda p: p[0]
    )


def oracle_balanced(plans, epsilon):
    return lexi([p for p in plans if p[1] <= epsilon], lambda p: p[0], lambda p: p[1])


def oracle_front(plans):
    front = []
    for cost, co2 in sorted({(p[0], p[1]) for p in plans}):
        if not front or co2 < front[-1][1]:
            front.append((cost, co2))
    return front


def allocation(result):
    return {a["shipment_id"]: a["trip_id"] for a in result["plan"]["assignments"]}


def assert_matches(result, expected):
    if expected is None:
        assert result["status"] == "INFEASIBLE"
        assert result["plan"] is None and result["summary"] is None
        return
    (cost, co2), winners = expected
    assert result["status"] == "OPTIMAL", result["stages"]
    assert Fraction(result["summary"]["total_cost_vnd"]) == cost
    assert Fraction(result["summary"]["total_co2e_kg"]) == co2
    assert allocation(result) in winners
    assert result["plan"]["verification"]["violations"] == []


@pytest.fixture(scope="module")
def instances():
    out = {}
    for name in VARIANTS:
        p, e, loading = variant(name)
        out[name] = (p, e, loading, enumerate_plans(p))
    return out


# ---------------------------------------------------------------- oracle tests
def test_oracle_reproduces_the_pinned_base_front(instances):
    *_, plans = instances["base"]
    assert len(plans) == 3**9  # nine lots have ROAD + two trips, capacity never binds
    assert len({(x[0], x[1]) for x in plans}) == 168
    assert oracle_front(plans) == [(Fraction(c), e) for c, e in BASE_FRONT]


@pytest.mark.parametrize("name", VARIANTS)
def test_cheapest_matches_oracle(instances, name):
    p, e, loading, plans = instances[name]
    assert_matches(
        mo.solve_mode(p, mode="cheapest", **kw(e, loading)), oracle_cheapest(plans)
    )


@pytest.mark.parametrize("name", VARIANTS)
@pytest.mark.parametrize("delta", [0, 1, 250_400, 500_000, 1_392_800, 10**10])
def test_green_matches_oracle_and_respects_cost_cap(instances, name, delta):
    p, e, loading, plans = instances[name]
    result = mo.solve_mode(p, mode="green", delta_vnd=delta, **kw(e, loading))
    assert_matches(result, oracle_green(plans, delta))
    c_min = min(x[0] for x in plans)
    assert Fraction(result["reference"]["c_min_vnd"]) == c_min
    assert Fraction(result["summary"]["total_cost_vnd"]) <= c_min + delta


@pytest.mark.parametrize("name", VARIANTS)
def test_balanced_matches_oracle_and_respects_epsilon(instances, name):
    p, e, loading, plans = instances[name]
    co2s = sorted({x[1] for x in plans})
    for eps in sorted({co2s[0] - 1, co2s[0], (co2s[0] + co2s[-1]) // 2, co2s[-1], 0}):
        result = mo.solve_mode(p, mode="balanced", epsilon_kgco2e=eps, **kw(e, loading))
        assert_matches(result, oracle_balanced(plans, eps))
        if result["summary"]:
            assert Fraction(result["summary"]["total_co2e_kg"]) <= eps


@pytest.mark.parametrize("name", VARIANTS)
def test_pareto_sweep_lands_on_the_oracle_front(instances, name):
    p, e, loading, plans = instances[name]
    front = oracle_front(plans)
    out = mo.pareto_front(p, points=10, **kw(e, loading))
    assert out["status"] == "OPTIMAL"
    assert out["anchors"]["e_hi_kgco2e"] == front[0][1]
    assert out["anchors"]["e_lo_kgco2e"] == front[-1][1]
    for row in out["rows"]:
        point = (Fraction(row["total_cost_vnd"]), Fraction(row["total_co2e_kg"]))
        assert point in front
        assert point == oracle_balanced(plans, row["epsilon_kgco2e"])[0]
        assert row["dominated"] is False
        assert row["road_teu"] + row["barge_teu"] == sum(
            s["n20"] + 2 * s["n40"] for s in p["model"]["shipments"]
        )


def test_base_sweep_with_eight_points_recovers_the_whole_front(instances):
    p, e, loading, _ = instances["base"]
    out = mo.pareto_front(p, points=8, **kw(e, loading))
    got = [(int(r["total_cost_vnd"]), int(r["total_co2e_kg"])) for r in out["rows"]]
    assert got == BASE_FRONT


def test_green_with_zero_delta_is_cheapest_with_min_co2e_tie_break(instances):
    p, e, loading, _ = instances["base"]
    cheap = mo.solve_mode(p, mode="cheapest", **kw(e, loading))
    green = mo.solve_mode(p, mode="green", delta_vnd=0, **kw(e, loading))
    assert green["summary"]["total_cost_vnd"] == cheap["summary"]["total_cost_vnd"]
    assert green["summary"]["total_co2e_kg"] == cheap["summary"]["total_co2e_kg"]


def test_balanced_at_the_base_r7_cap_equals_the_locked_base_result(instances):
    """epsilon = payload cap reproduces solve_plan's BASE optimum (R7 cap = epsilon)."""
    p, e, loading, _ = instances["base"]
    cap = p["model"]["emission_cap_kgco2e"]
    result = mo.solve_mode(p, mode="balanced", epsilon_kgco2e=cap, **kw(e, loading))
    evidence = json.loads(EVIDENCE.read_text("utf-8"))
    assert result["summary"]["total_cost_vnd"] == evidence["metrics"]["total_cost_vnd"]
    assert result["summary"]["total_co2e_kg"] == evidence["metrics"]["total_co2e_kg"]


def test_risk_r4_is_never_bypassed(instances):
    p, e, loading, _ = instances["low_beta"]
    beta = p["model"]["beta_bps"]
    pairs = {(r["shipment"], r["trip"]): r["p_bps"] for r in p["model"]["pairs"]}
    assert any(v > beta for v in pairs.values())  # the variant really excludes pairs
    for result in [
        mo.solve_mode(p, mode="cheapest", **kw(e, loading)),
        mo.solve_mode(p, mode="green", delta_vnd=10**10, **kw(e, loading)),
        mo.solve_mode(p, mode="balanced", epsilon_kgco2e=10**6, **kw(e, loading)),
    ]:
        for a in result["plan"]["assignments"]:
            if a["trip_id"]:
                assert pairs[a["shipment_id"], a["trip_id"]] <= beta
        assert result["summary"]["max_assigned_p_bps"] <= beta


# ---------------------------------------------------------------- fail-closed
def test_infeasible_epsilon_returns_no_plan_and_is_not_relaxed(instances):
    p, e, loading, plans = instances["base"]
    eps = min(x[1] for x in plans) - 1
    result = mo.solve_mode(p, mode="balanced", epsilon_kgco2e=eps, **kw(e, loading))
    assert result["status"] == "INFEASIBLE"
    assert result["failed_stage"] == "min_cost"
    assert result["plan"] is None and result["summary"] is None
    assert result["constraints"]["emission_cap_applied_kgco2e"] == eps


def test_conflicting_locks_make_every_mode_infeasible():
    p, e, loading = variant("base")
    sid = p["model"]["shipments"][0]["id"]
    p["model"]["locks"] = [
        {"shipment": sid, "option": "ROAD"},
        {"shipment": sid, "option": p["model"]["trips"][0]["id"]},
    ]
    for mode, extra in [
        ("cheapest", {}),
        ("green", {"delta_vnd": 10**9}),
        ("balanced", {"epsilon_kgco2e": 10**6}),
    ]:
        result = mo.solve_mode(p, mode=mode, **extra, **kw(e, loading))
        assert result["status"] == "INFEASIBLE"
        assert result["plan"] is None


def test_exhausted_budget_never_reports_a_plan(monkeypatch):
    p, e, loading = base()
    ticks = iter([0.0] + [1000.0] * 50)
    monkeypatch.setattr(mo, "monotonic", lambda: next(ticks))
    result = mo.solve_mode(p, mode="green", delta_vnd=0, **kw(e, loading))
    assert result["status"] == "TIMEOUT"
    assert result["stages"][0]["solver_invoked"] is False
    assert result["plan"] is None and result["summary"] is None


@pytest.mark.parametrize(
    ("mode", "extra", "message"),
    [
        ("fastest", {}, "mode must be"),
        ("green", {}, "delta_vnd"),
        ("green", {"delta_vnd": -1}, "delta_vnd"),
        ("green", {"delta_vnd": 1.5}, "delta_vnd"),
        ("green", {"delta_vnd": True}, "delta_vnd"),
        ("green", {"delta_vnd": 1, "epsilon_kgco2e": 1}, "balanced only"),
        ("balanced", {}, "epsilon_kgco2e"),
        ("balanced", {"epsilon_kgco2e": -1}, "epsilon_kgco2e"),
        ("balanced", {"epsilon_kgco2e": 3000.0}, "epsilon_kgco2e"),
        ("balanced", {"epsilon_kgco2e": 1, "delta_vnd": 1}, "green only"),
        ("cheapest", {"delta_vnd": 0}, "green only"),
        ("cheapest", {"epsilon_kgco2e": 0}, "balanced only"),
        ("cheapest", {"time_budget_s": 0}, "time_budget_s"),
        ("cheapest", {"time_budget_s": 61}, "time_budget_s"),
    ],
)
def test_parameters_are_explicit_and_checked(mode, extra, message):
    p, e, loading = base()
    with pytest.raises(ValueError, match=message):
        mo.solve_mode(p, mode=mode, **extra, **kw(e, loading))


def test_synthetic_opt_in_is_never_implied():
    p, e, loading = base()
    with pytest.raises(ValueError, match="opt-in"):
        mo.solve_mode(p, mode="cheapest", external_checks=e, icd_loading_checks=loading)


@pytest.mark.parametrize("points", [1, 11, 2.0, True])
def test_pareto_point_count_is_bounded(points):
    p, e, loading = base()
    with pytest.raises(ValueError, match="points"):
        mo.pareto_front(p, points=points, **kw(e, loading))


# ---------------------------------------------------------------- CO2e
def test_zero_coefficients_are_used_as_supplied_and_listed(instances):
    """A schema-valid 0 is the producer's value: not rejected, not replaced, listed."""
    p, e, loading, plans = instances["zero_co2"]
    green = mo.solve_mode(p, mode="green", delta_vnd=10**10, **kw(e, loading))
    assert_matches(green, oracle_green(plans, 10**10))
    audit = green["emission_data"]
    assert audit["zero_truck_kgco2e_shipments"] == ["SYN_KCN001_20"]
    assert audit["zero_pair_kgco2e"] == ["SYN_KCN002_20/SYN_J1"]
    assert audit["provenance"]["data_status"] == "synthetic"
    assert "PENDING_APPROVAL" in audit["zero_rule_status"]
    base_audit = mo.solve_mode(p, mode="cheapest", **kw(e, loading))["emission_data"]
    assert base_audit == audit


@pytest.mark.parametrize("where", ["truck", "pair"])
@pytest.mark.parametrize("value", ["drop", None, -1, 1.5, "60", True])
def test_missing_or_invalid_coefficient_is_rejected_never_read_as_zero(where, value):
    p, e, loading = variant("base")
    row = p["model"]["shipments"][0] if where == "truck" else p["model"]["pairs"][0]
    key = "truck_kgco2e" if where == "truck" else "kgco2e"
    if value == "drop":
        del row[key]
    else:
        row[key] = value
    for mode, extra in [
        ("cheapest", {}),
        ("green", {"delta_vnd": 0}),
        ("balanced", {"epsilon_kgco2e": 10**6}),
    ]:
        with pytest.raises(ValueError, match="f5-offline.1|floating point"):
            mo.solve_mode(p, mode=mode, **extra, **kw(e, loading))
    with pytest.raises(ValueError, match="f5-offline.1|floating point"):
        mo.pareto_front(p, **kw(e, loading))


def test_plan_emissions_is_an_exact_independent_recount(instances):
    p, e, loading, _ = instances["base"]
    result = mo.solve_mode(p, mode="green", delta_vnd=500_000, **kw(e, loading))
    co2 = plan_emissions(p, result["plan"])
    m = p["model"]
    shipments = {s["id"]: s for s in m["shipments"]}
    pairs = {(r["shipment"], r["trip"]): r for r in m["pairs"]}
    road = [a for a in result["plan"]["assignments"] if a["option"] == "ROAD"]
    barge = [a for a in result["plan"]["assignments"] if a["option"] == "MULTIMODAL"]
    assert co2["road_kgco2e"] == sum(
        shipments[a["shipment_id"]]["truck_kgco2e"] for a in road
    )
    assert co2["barge_kgco2e"] == sum(
        pairs[a["shipment_id"], a["trip_id"]]["kgco2e"] for a in barge
    )
    assert co2["total_kgco2e"] == int(result["plan"]["metrics"]["total_co2e_kg"])
    assert co2["road_lots"] + co2["barge_lots"] == len(m["shipments"])
    assert sum(v["kgco2e"] for v in co2["barge_trips"].values()) == co2["barge_kgco2e"]
    assert sum(v["teu"] for v in co2["barge_trips"].values()) == co2["barge_teu"]
    total_teu = co2["road_teu"] + co2["barge_teu"]
    assert Fraction(co2["kgco2e_per_teu"]) == Fraction(co2["total_kgco2e"], total_teu)
    assert co2["unit"] == "kgCO2e" and co2["data_status"] == "synthetic"


def test_each_lot_contributes_exactly_one_emission_term(instances):
    """No double count: E equals the sum of the per-lot coefficients actually chosen."""
    p, e, loading, plans = instances["base"]
    for cost, co2 in BASE_FRONT:
        result = mo.solve_mode(p, mode="balanced", epsilon_kgco2e=co2, **kw(e, loading))
        rows = result["plan"]["assignments"]
        assert len(rows) == len({r["shipment_id"] for r in rows}) == 16
        assert sum(int(r["co2e_kg"]) for r in rows) == co2
        assert int(result["summary"]["total_cost_vnd"]) == cost


# ---------------------------------------------------------------- core regression
def test_solve_plan_on_base_is_unchanged_from_locked_evidence():
    p, e, loading = base()
    result = solve_plan(p, **kw(e, loading))
    evidence = json.loads(EVIDENCE.read_text("utf-8"))
    for key in ["solve_status", "assignments", "opened_trip_costs", "metrics"]:
        assert result[key] == evidence[key], key
    for key in ["objective_scale", "objective_scaled", "seed", "time_budget_s"]:
        assert result["execution"][key] == evidence["execution"][key], key
    assert "objective" not in result


def test_solve_epsilon_never_applies_the_payload_cap_implicitly():
    p, e, loading = base()
    result = solve_epsilon(
        p,
        **kw(e, loading),
        minimize="cost",
        emission_cap_kgco2e=None,
        cost_cap_vnd=None,
    )
    assert int(result["metrics"]["total_co2e_kg"]) > p["model"]["emission_cap_kgco2e"]
    assert result["objective"]["payload_emission_cap_applied"] is False
    assert result["verification"]["violations"] == []


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"minimize": "co2"}, "minimize"),
        ({"emission_cap_kgco2e": -1}, "emission_cap"),
        ({"emission_cap_kgco2e": 3000.0}, "emission_cap"),
        ({"emission_cap_kgco2e": True}, "emission_cap"),
        ({"cost_cap_vnd": -1}, "cost_cap"),
        ({"cost_cap_vnd": 1.0}, "cost_cap"),
        ({"cost_cap_vnd": False}, "cost_cap"),
    ],
)
def test_solve_epsilon_arguments_are_checked(change, message):
    p, e, loading = base()
    args = {"minimize": "cost", "emission_cap_kgco2e": None, "cost_cap_vnd": None}
    args.update(change)
    with pytest.raises(ValueError, match=message):
        solve_epsilon(p, **kw(e, loading), **args)


def test_validator_checks_the_caps_the_solve_imposed():
    p, e, loading = base()
    result = solve_epsilon(
        p,
        **kw(e, loading),
        minimize="cost",
        emission_cap_kgco2e=None,
        cost_cap_vnd=None,
    )
    problem = prepare_problem(p, e, loading, allow_synthetic=True)
    # Default = f5-offline.1 semantics: payload cap 3024 < 3360 -> R7 violation.
    assert "R7: emissions exceeded" in validate_plan(problem, result)["violations"]
    assert validate_plan(problem, result, emission_cap_kgco2e=None)["violations"] == []
    cost = Fraction(result["metrics"]["total_cost_vnd"])
    tight = validate_plan(
        problem,
        result,
        emission_cap_kgco2e=None,
        cost_cap_vnd=cost - Fraction(1, 10000),
    )
    assert tight["violations"] == ["epsilon cost cap exceeded"]
    assert (
        validate_plan(problem, result, emission_cap_kgco2e=None, cost_cap_vnd=cost)[
            "violations"
        ]
        == []
    )


def test_fractional_cost_cap_is_exact(instances):
    """A cap 1/10000 VND below a plan's cost excludes that plan."""
    p, e, loading, plans = instances["base"]
    (c_min, _), _ = oracle_cheapest(plans)
    below = solve_epsilon(
        p,
        **kw(e, loading),
        minimize="cost",
        emission_cap_kgco2e=None,
        cost_cap_vnd=c_min - Fraction(1, 10000),
    )
    assert below["solve_status"] == "INFEASIBLE"


# ---------------------------------------------------------------- generated instances
def test_modes_are_consistent_on_a_generated_instance():
    inst = generate_instance(10, 20261117)
    args = kw(inst.external, inst.loading)
    cheap = mo.solve_mode(inst.payload, mode="cheapest", **args)
    green = mo.solve_mode(inst.payload, mode="green", delta_vnd=10**7, **args)
    c, g = cheap["summary"], green["summary"]
    assert cheap["status"] == green["status"] == "OPTIMAL"
    assert Fraction(g["total_co2e_kg"]) <= Fraction(c["total_co2e_kg"])
    assert Fraction(c["total_cost_vnd"]) <= Fraction(g["total_cost_vnd"])
    assert Fraction(g["total_cost_vnd"]) <= Fraction(c["total_cost_vnd"]) + 10**7
    mid = (int(c["total_co2e_kg"]) + int(g["total_co2e_kg"])) // 2
    bal = mo.solve_mode(inst.payload, mode="balanced", epsilon_kgco2e=mid, **args)
    assert bal["status"] == "OPTIMAL"
    assert Fraction(bal["summary"]["total_co2e_kg"]) <= mid


@pytest.mark.perf
@pytest.mark.parametrize("lots", [60, 120])
def test_three_modes_measured_time_on_generated_instances(lots):
    """Wall-clock on the local machine; recorded, not an SLA."""
    inst = generate_instance(lots, 20261117)
    args = kw(inst.external, inst.loading)
    for mode, extra in [
        ("cheapest", {}),
        ("green", {"delta_vnd": 10**7}),
        ("balanced", {"epsilon_kgco2e": 10**9}),
    ]:
        started = time.perf_counter()
        result = mo.solve_mode(
            inst.payload, mode=mode, time_budget_s=60, **extra, **args
        )
        elapsed = time.perf_counter() - started
        assert result["status"] == "OPTIMAL", (mode, result["stages"])
        assert elapsed <= 60, (mode, elapsed)


# ---------------------------------------------------------------- budget (fake clock)
class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def scripted_evidence(status):
    """The optimality evidence the real solver path attaches (built by the real helper).

    OPTIMAL gets a closed bound; FEASIBLE gets an open one, as after a time limit."""
    return optimality_evidence(
        claimed=status,
        objective=100,
        solver_objective=100.0,
        best_bound=100.0 if status == "OPTIMAL" else 60.0,
        unit=Fraction(1),
    )


def scripted(monkeypatch, steps, *, real=False, evidence=True, values=None):
    """Replace solve_epsilon: each call advances the fake clock by ``seconds`` and
    returns ``status`` (or raises). ``real=True`` solves for real, then advances.
    ``evidence=False`` leaves out the optimality evidence of an OPTIMAL result;
    ``values`` is one (cost, co2e) pair per call (default 100 VND, 10 kg)."""
    clock, calls = Clock(), []
    real_solve = mo.solve_epsilon

    def solve(**kwargs):
        status, seconds = steps[len(calls)]
        calls.append(kwargs)
        clock.now += seconds
        if status == "RAISE":
            raise RuntimeError("MIP backend failed")
        if status == "VALUE_ERROR":
            raise ValueError("bad input")
        if real:
            return real_solve(**kwargs)
        metrics = None
        execution = {"solver_invoked": True, "elapsed_s": seconds}
        if status in ("OPTIMAL", "FEASIBLE"):
            cost, co2 = values[len(calls) - 1] if values else ("100", "10")
            metrics = {"total_cost_vnd": cost, "total_co2e_kg": co2}
            if evidence:
                execution["optimality"] = scripted_evidence(status)
        return {"solve_status": status, "metrics": metrics, "execution": execution}

    monkeypatch.setattr(mo, "monotonic", clock)
    monkeypatch.setattr(mo, "solve_epsilon", solve)
    return clock, calls


def budgets(calls):
    return [c["time_budget_s"] for c in calls]


def test_each_stage_gets_only_the_whole_seconds_left(monkeypatch):
    p, e, loading = base()
    _, calls = scripted(
        monkeypatch, [("OPTIMAL", 10.2), ("OPTIMAL", 44.9), ("FEASIBLE", 1)]
    )
    result = mo.solve_mode(
        p, mode="green", delta_vnd=0, time_budget_s=60, **kw(e, loading)
    )
    assert budgets(calls) == [60, 49, 4]
    assert result["status"] == "TIMEOUT"  # FEASIBLE = time limit hit, not proven
    assert result["failed_stage"] == "tie_break_min_cost"
    assert result["plan"] is None and result["summary"] is None


def test_no_stage_starts_with_less_than_one_second_left(monkeypatch):
    p, e, loading = base()
    _, calls = scripted(monkeypatch, [("OPTIMAL", 44.5)])
    result = mo.solve_mode(p, mode="cheapest", time_budget_s=45, **kw(e, loading))
    assert len(calls) == 1
    assert result["stages"][1] == {
        "stage": "tie_break_min_co2e",
        "role": "tie_break",
        "minimize": "emissions",
        "emission_cap_kgco2e": None,
        "cost_cap_vnd": "100",
        "solve_status": "TIMEOUT",
        "solver_invoked": False,
    }
    assert result["status"] == "TIMEOUT" and result["plan"] is None


def test_budget_clock_starts_on_entry_before_validation(monkeypatch):
    p, e, loading = base()
    clock, calls = scripted(monkeypatch, [("OPTIMAL", 1)])
    original = mo.validate_payload

    def slow_validation(*args, **kwargs):
        clock.now += 44.5  # validation time counts against the budget
        return original(*args, **kwargs)

    monkeypatch.setattr(mo, "validate_payload", slow_validation)
    result = mo.solve_mode(p, mode="cheapest", time_budget_s=45, **kw(e, loading))
    assert calls == [] and result["status"] == "TIMEOUT"


@pytest.mark.parametrize(
    ("steps", "status", "stage"),
    [
        ([("INFEASIBLE", 1)], "INFEASIBLE", "min_cost"),
        ([("OPTIMAL", 1), ("INFEASIBLE", 1)], "SOLVER_ERROR", "tie_break_min_co2e"),
        ([("TIMEOUT", 45)], "TIMEOUT", "min_cost"),
        ([("RAISE", 1)], "SOLVER_ERROR", "min_cost"),
        ([("OPTIMAL", 1), ("RAISE", 1)], "SOLVER_ERROR", "tie_break_min_co2e"),
    ],
)
def test_infeasible_timeout_and_system_error_are_distinct(
    monkeypatch, steps, status, stage
):
    p, e, loading = base()
    scripted(monkeypatch, steps)
    result = mo.solve_mode(p, mode="balanced", epsilon_kgco2e=3000, **kw(e, loading))
    assert (result["status"], result["failed_stage"]) == (status, stage)
    assert result["plan"] is None and result["summary"] is None
    if steps[-1][0] == "RAISE":
        assert result["stages"][-1]["error"] == "MIP backend failed"


def test_input_errors_from_the_core_still_raise(monkeypatch):
    p, e, loading = base()
    scripted(monkeypatch, [("VALUE_ERROR", 1)])
    with pytest.raises(ValueError, match="bad input"):
        mo.solve_mode(p, mode="cheapest", **kw(e, loading))


def test_overrun_is_reported_without_hiding_the_optimal_result(monkeypatch):
    p, e, loading = base()
    _, calls = scripted(monkeypatch, [("OPTIMAL", 30), ("OPTIMAL", 30)], real=True)
    result = mo.solve_mode(p, mode="cheapest", time_budget_s=45, **kw(e, loading))
    assert budgets(calls) == [45, 15]
    assert result["status"] == "OPTIMAL"
    assert result["budget"]["status"] == "EXCEEDED"
    assert result["budget"]["elapsed_s"] == 60


def test_within_budget_is_reported(monkeypatch):
    p, e, loading = base()
    scripted(monkeypatch, [("OPTIMAL", 5), ("OPTIMAL", 5)], real=True)
    result = mo.solve_mode(p, mode="cheapest", time_budget_s=45, **kw(e, loading))
    budget = result["budget"]
    assert {k: budget[k] for k in ("total_s", "elapsed_s", "status")} == {
        "total_s": 45,
        "elapsed_s": 10,
        "status": "WITHIN_BUDGET",
    }
    # the time split added by TV1-08G: validation, solver stages, tie-break stage
    assert budget["validation_s"] == 0.0  # the fake clock only moves inside a stage
    assert 0 <= budget["tie_break_s"] <= budget["solver_stages_s"] < 10


def test_pareto_shares_one_total_budget_and_stops_starting_solves(monkeypatch):
    p, e, loading = base()
    # cheapest 2 stages + green 3 stages = 5 x 20 s = 100 s = the whole budget.
    _, calls = scripted(monkeypatch, [("OPTIMAL", 20)] * 5, real=True)
    out = mo.pareto_front(p, points=4, time_budget_s=100, **kw(e, loading))
    assert len(calls) == 5
    assert budgets(calls) == [60, 40, 60, 40, 20]
    assert out["anchors"]["cheapest"] == out["anchors"]["min_co2e"] == "OPTIMAL"
    assert [r["status"] for r in out["rows"]] == ["TIMEOUT"] * 4
    assert out["status"] == "NO_POINT_SOLVED"
    assert out["budget"]["status"] == "WITHIN_BUDGET"


def test_pareto_partial_when_budget_ends_mid_sweep(monkeypatch):
    p, e, loading = base()
    _, calls = scripted(monkeypatch, [("OPTIMAL", 10)] * 9, real=True)
    out = mo.pareto_front(p, points=4, time_budget_s=90, **kw(e, loading))
    assert len(calls) == 9  # 5 anchor stages + 2 balanced points x 2 stages
    assert [r["status"] for r in out["rows"]] == [
        "OPTIMAL",
        "OPTIMAL",
        "TIMEOUT",
        "TIMEOUT",
    ]
    assert out["status"] == "PARTIAL"


@pytest.mark.parametrize("budget", [0, 3601, 1.5, True])
def test_pareto_budget_is_bounded(budget):
    p, e, loading = base()
    with pytest.raises(ValueError, match="time_budget_s"):
        mo.pareto_front(p, time_budget_s=budget, **kw(e, loading))


# ---------------------------------------------------------------- BASE evidence
def test_locked_base_evidence_bytes_are_unchanged():
    data = (ROOT / BASE_EVIDENCE_PATH).read_bytes()
    assert hashlib.sha256(data).hexdigest() == EVIDENCE_SHA256


def test_base_result_equivalent_but_implementation_hash_changed():
    report = compare(ROOT)
    assert report["input"]["status"] == "INPUT_EQUIVALENT"
    assert report["result"]["status"] == "RESULT_EQUIVALENT"
    assert report["result"]["recorded_sha256"] == report["result"]["current_sha256"]
    assert report["implementation"]["status"] == "IMPLEMENTATION_HASH_CHANGED"
    # f5_input.py changed in TV1-06J (becbfce); milp.py and validator.py in TV1-08.
    assert report["implementation"]["changed_files"] == [
        "f5_input.py",
        "milp.py",
        "validator.py",
    ]


def test_regression_evidence_file_matches_the_current_code():
    path = (
        Path(__file__).resolve().parents[1]
        / "evidence/base-control-regression-tv1-08.json"
    )
    recorded = json.loads(path.read_text("utf-8"))
    live = compare(ROOT)
    for key in ["base_evidence", "input", "result", "implementation"]:
        assert recorded[key] == live[key], (
            f"regenerate: scripts/check_base_regression.py ({key})"
        )


def test_regression_check_refuses_a_rewritten_base_evidence(tmp_path):
    target = tmp_path / BASE_EVIDENCE_PATH
    target.parent.mkdir(parents=True)
    target.write_bytes((ROOT / BASE_EVIDENCE_PATH).read_bytes() + b" ")
    with pytest.raises(ValueError, match="modified"):
        compare(tmp_path)
