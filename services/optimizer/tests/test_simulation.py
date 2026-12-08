"""Monte Carlo risk: unit, risk-calculation and reproducibility tests.

All inputs are the SYNTHETIC fixture in tests/fixtures/mc (hand-authored, with a known
analytic answer) or constants built in-test; no operating data, no mocked results.
"""

import math
from copy import deepcopy
from fractions import Fraction

import numpy as np
import pytest
from mc_support import PRE_N, SEED, constant_time_model, dist, load_fixture

from bargelink_optimizer import simulation as sim
from bargelink_optimizer.milp import solve_plan
from bargelink_optimizer.simulation import (
    InsufficientDataError,
    apply_pair_risk,
    estimate_pair_risk,
    evaluate_plan,
    validate_time_model,
)

# Analytic P(late) in bps for the fixture's "dry" season (see time_model.json):
# wait ~ U(0,12h), transit 12h, delay 0, PARK_A road 3h, PARK_B road ~ U(2,14h),
# PARK_C road 30h, ICD 1h, ICD gate closes 2h before departure.
ORACLE = {
    ("LOT_ONTIME", "TRIP_1"): 0,
    ("LOT_ONTIME", "TRIP_2"): 0,
    ("LOT_RISKY", "TRIP_1"): 5000,  # P(wait > 6h) = 1/2
    ("LOT_RISKY", "TRIP_2"): 10000,  # ETA already after the cut-off
    ("LOT_MODERATE", "TRIP_1"): 500,  # P(wait > 11.4h) = 0.6/12
    ("LOT_MODERATE", "TRIP_2"): 10000,
    ("LOT_GATE", "TRIP_1"): 2500,  # P(road > 11h) = 3/12
    ("LOT_GATE", "TRIP_2"): 0,
    ("LOT_LATE", "TRIP_1"): 10000,  # 30h + 1h road/ICD misses the gate
    ("LOT_LATE", "TRIP_2"): 0,
}


@pytest.fixture
def fx():
    return load_fixture()


def run_pre(fx, **kwargs):
    payload, _, loading, model = fx
    options = {
        "season": "dry",
        "seed": SEED,
        "icd_loading_checks": loading,
        "allow_synthetic": True,
    } | kwargs
    return estimate_pair_risk(payload, model, **options)


def by_pair(result):
    return {(r["shipment"], r["trip"]): r for r in result["pairs"]}


def same_inputs(fx, season="dry", model=None):
    """The inputs a PRE estimate was made from, as apply_pair_risk must receive them."""
    return {
        "time_model": fx[3] if model is None else model,
        "season": season,
        "icd_loading_checks": fx[2],
        "allow_synthetic": True,
    }


# ---------------------------------------------------------------- fixture labels


def test_fixture_is_labelled_synthetic_with_assumed_origin_and_seed(fx):
    payload, _, _, model = fx
    assert model["label"] == "SYNTHETIC" and model["data_status"] == "synthetic"
    assert model["origin"].startswith("ASSUMED")
    assert model["run"]["recommended_seed"] == SEED == payload["seed"]
    assert payload["data_status"] == "synthetic" == payload["model"]["status"]
    assert "SYNTHETIC" in payload["generation_method"]
    for groups in model["seasons"].values():
        for by_key in groups.values():
            for spec in by_key.values():
                assert spec["status"] == "synthetic" and spec["source_ref"]


# ------------------------------------------------------------- model validation


def mutate(model, path, value):
    spec = model["seasons"]["dry"]
    for key in path[:-1]:
        spec = spec[key]
    spec[path[-1]] = value
    return model


@pytest.mark.parametrize(
    "path,value,message",
    [
        (("terminal_wait_h", "*", "family"), "weibull", "unsupported family"),
        (("terminal_wait_h", "*", "low_h"), -1, "below its lower bound"),
        (("terminal_wait_h", "*", "high_h"), float("nan"), "finite"),
        (("terminal_wait_h", "*", "high_h"), 0, "low_h < high_h"),
        (("terminal_wait_h", "*", "high_h"), True, "finite number"),
        (("terminal_wait_h", "*", "extra"), 1, "unknown keys"),
        (("terminal_wait_h", "*", "source_ref"), " ", "source_ref required"),
        (("terminal_wait_h", "*", "status"), "guess", "status must be"),
        (("terminal_wait_h", "*", "high_h"), 10**6, "above"),
        (("surprise_h",), {"*": {}}, "unknown components"),
    ],
)
def test_time_model_rejects_bad_distributions(fx, path, value, message):
    model = mutate(fx[3], path, value)
    with pytest.raises(ValueError, match=message):
        validate_time_model(model, allow_synthetic=True)


def test_time_model_requires_explicit_synthetic_opt_in_and_honest_status(fx):
    model = fx[3]
    with pytest.raises(ValueError, match="synthetic opt-in"):
        validate_time_model(model, allow_synthetic=False)
    model["data_status"] = "real"
    with pytest.raises(ValueError, match="worst distribution status"):
        validate_time_model(model, allow_synthetic=True)


def test_empirical_needs_enough_samples_and_triangular_order(fx):
    model = fx[3]
    mutate(model, ("terminal_wait_h", "*"), dist("empirical", samples_h=[1.0] * 5))
    with pytest.raises(ValueError, match="empirical needs"):
        validate_time_model(model, allow_synthetic=True)
    mutate(
        model,
        ("terminal_wait_h", "*"),
        dist("triangular", low_h=1, mode_h=0, high_h=2),
    )
    with pytest.raises(ValueError, match="low<=mode<=high"):
        validate_time_model(model, allow_synthetic=True)


def test_every_family_samples_in_seconds_inside_its_support():
    rng = np.random.default_rng(1)
    n = 20000
    cases = {
        "constant": (dist("constant", value_h=2.5), 2.5, 2.5),
        "uniform": (dist("uniform", low_h=1, high_h=3), 1, 3),
        "triangular": (dist("triangular", low_h=1, mode_h=2, high_h=5), 1, 5),
        "lognormal": (dist("lognormal", median_h=2, sigma=0.4, shift_h=1), 1, 1e9),
        "empirical": (dist("empirical", samples_h=[1.0 + i for i in range(40)]), 1, 40),
    }
    for name, (spec, lo, hi) in cases.items():
        draws = sim._draw(spec, rng, n)
        assert draws.shape == (n,) and draws.dtype == np.float64
        assert draws.min() >= lo * 3600 - 1e-9, name
        assert draws.max() <= hi * 3600 + 1e-9, name
    mean = sim._draw(cases["uniform"][0], rng, n).mean() / 3600
    assert mean == pytest.approx(2.0, abs=0.03)  # hours -> seconds, not minutes
    median = np.median(sim._draw(cases["lognormal"][0], rng, n)) / 3600
    assert median == pytest.approx(1 + 2, abs=0.05)  # shift + median


# ---------------------------------------------------------- risk calculation


def test_pre_risk_matches_the_analytic_oracle(fx):
    pairs = by_pair(run_pre(fx))
    assert set(pairs) == set(ORACLE)
    for key, truth_bps in ORACLE.items():
        p = truth_bps / 10000
        tolerance = 4.5 * math.sqrt(p * (1 - p) / PRE_N) * 10000 + 1
        row = pairs[key]
        assert abs(row["p_bps"] - truth_bps) <= tolerance, (key, row["p_bps"])
        assert row["p_bps"] == math.ceil(row["late_count"] * 10000 / PRE_N)
        lo, hi = row["p_bps_ci95"]
        assert lo <= row["p_bps"] <= hi
        assert row["late_count"] <= (
            row["missed_barge_count"] + row["missed_vessel_cutoff_count"]
        )


def test_on_time_and_certainly_late_cases_are_exact(fx):
    pairs = by_pair(run_pre(fx))
    for key in [("LOT_ONTIME", "TRIP_1"), ("LOT_GATE", "TRIP_2")]:
        assert pairs[key]["p_bps"] == 0 and pairs[key]["late_count"] == 0
    for key in [("LOT_LATE", "TRIP_1"), ("LOT_RISKY", "TRIP_2")]:
        assert pairs[key]["p_bps"] == 10000 and pairs[key]["late_count"] == PRE_N
    # The two failure modes are attributed correctly.
    assert pairs["LOT_LATE", "TRIP_1"]["missed_barge_count"] == PRE_N
    assert pairs["LOT_RISKY", "TRIP_1"]["missed_barge_count"] == 0
    assert pairs["LOT_RISKY", "TRIP_1"]["missed_vessel_cutoff_count"] > 0


def test_equality_at_the_icd_gate_is_not_late_but_one_second_is(fx):
    payload, _, loading, _ = fx
    # LOT_ONTIME ready 03-01T00:00Z; ICD gate for TRIP_1 closes 03-02T00:00Z.
    model = constant_time_model(road_a=23, icd=1)
    kwargs = {"season": "dry", "seed": 1, "allow_synthetic": True, "n_samples": 50}
    risk = estimate_pair_risk(payload, model, icd_loading_checks=loading, **kwargs)
    assert by_pair(risk)["LOT_ONTIME", "TRIP_1"]["p_bps"] == 0
    for row in loading:
        if (row["shipment"], row["trip"]) == ("LOT_ONTIME", "TRIP_1"):
            row["icd_cutoff_utc"] = "2026-03-01T23:59:59Z"
    risk = estimate_pair_risk(payload, model, icd_loading_checks=loading, **kwargs)
    assert by_pair(risk)["LOT_ONTIME", "TRIP_1"]["p_bps"] == 10000


def test_equality_at_the_vessel_cutoff_is_not_late_but_one_second_is(fx):
    payload, _, loading, _ = fx
    # LOT_RISKY cut-off = TRIP_1 ETA + 6h; delay 0, transit 12h, wait exactly 6h.
    model = constant_time_model(wait=6)
    kwargs = {"season": "dry", "seed": 1, "allow_synthetic": True, "n_samples": 50}
    risk = estimate_pair_risk(payload, model, icd_loading_checks=loading, **kwargs)
    assert by_pair(risk)["LOT_RISKY", "TRIP_1"]["p_bps"] == 0
    for s in payload["model"]["shipments"]:
        if s["id"] == "LOT_RISKY":
            s["cutoff_at"] = "2026-03-02T19:59:59Z"
    risk = estimate_pair_risk(payload, model, icd_loading_checks=loading, **kwargs)
    assert by_pair(risk)["LOT_RISKY", "TRIP_1"]["p_bps"] == 10000


def test_departure_delay_and_transit_both_push_the_vessel_leg(fx):
    payload, _, loading, _ = fx
    kwargs = {"season": "dry", "seed": 1, "allow_synthetic": True, "n_samples": 50}
    base = estimate_pair_risk(
        payload, constant_time_model(wait=5), icd_loading_checks=loading, **kwargs
    )
    assert by_pair(base)["LOT_RISKY", "TRIP_1"]["p_bps"] == 0  # 5h <= 6h slack
    for change in ({"delay": 2}, {"transit": 14}):
        risk = estimate_pair_risk(
            payload,
            constant_time_model(wait=5, **change),
            icd_loading_checks=loading,
            **kwargs,
        )
        assert by_pair(risk)["LOT_RISKY", "TRIP_1"]["p_bps"] == 10000, change


def test_gate_defaults_to_departure_without_loading_evidence(fx):
    payload, _, _, _ = fx
    # Road+ICD = 25h after 03-01T00:00 = 03-02T01:00: before departure (02:00), after
    # the evidence cut-off (00:00). Without evidence the gate is the departure time.
    model = constant_time_model(road_a=24, icd=1)
    kwargs = {"season": "dry", "seed": 1, "allow_synthetic": True, "n_samples": 20}
    without = estimate_pair_risk(payload, model, **kwargs)
    assert by_pair(without)["LOT_ONTIME", "TRIP_1"]["p_bps"] == 0
    with_evidence = estimate_pair_risk(
        payload, model, icd_loading_checks=fx[2], **kwargs
    )
    assert by_pair(with_evidence)["LOT_ONTIME", "TRIP_1"]["p_bps"] == 10000


def test_wet_season_is_riskier_than_dry_and_season_is_recorded(fx):
    dry = by_pair(run_pre(fx, season="dry"))
    flood_result = run_pre(fx, season="wet")
    flood = by_pair(flood_result)
    assert flood_result["season"] == "wet"
    # Same seeded uniforms, every wet component stochastically larger: pathwise >=.
    assert all(flood[k]["late_count"] >= dry[k]["late_count"] for k in dry)
    assert (
        flood["LOT_MODERATE", "TRIP_1"]["p_bps"]
        > 2 * dry["LOT_MODERATE", "TRIP_1"]["p_bps"]
    )
    assert flood_result["time_model_sha256"] == run_pre(fx)["time_model_sha256"]


def test_sample_count_is_validated(fx):
    for bad in (0, -1, 10**7, 1000.0, True):
        with pytest.raises(ValueError, match="n_samples"):
            run_pre(fx, n_samples=bad)
    assert run_pre(fx)["n_samples"] == 1000  # the proposal's default
    assert sim.PRE_SAMPLES == 1000 and sim.POST_SAMPLES == 10000


def test_p95_index_is_the_exact_discrete_quantile():
    assert [sim._p95_index(n) for n in (1, 20, 100, 1000, 10000)] == [
        0,
        18,
        94,
        949,
        9499,
    ]
    for n in (7, 33, 1000, 10000):
        i = sim._p95_index(n)  # F(x_i) = (i + 1) / n for sorted samples
        assert (i + 1) / n >= 0.95 and (i == 0 or i / n < 0.95), n


def test_p_bps_rounds_up_and_never_understates():
    assert sim._p_bps(0, 1000) == 0 and sim._p_bps(1000, 1000) == 10000
    assert sim._p_bps(1, 3) == 3334 and sim._p_bps(1, 10000) == 1
    for k in range(0, 2001, 37):
        assert Fraction(sim._p_bps(k, 2000), 10000) >= Fraction(k, 2000)
        assert sim._p_bps(k, 2000) - k * 10000 / 2000 < 1


# ---------------------------------------------------------------- reproducibility


def test_same_seed_gives_identical_results_and_other_seed_differs(fx):
    first, second = run_pre(fx), run_pre(fx)
    assert first == second
    assert run_pre(fx, seed=SEED + 1)["pairs"] != first["pairs"]
    assert first["seed"] == SEED and first["rng"]["bit_generator"] == "PCG64"


def test_golden_counts_for_the_recorded_seed(fx):
    """Pins the stream; fails loudly if numpy changes PCG64/Generator draws."""
    counts = {k: v["late_count"] for k, v in by_pair(run_pre(fx)).items()}
    assert np.__version__.startswith("2."), "re-record golden values knowingly"
    assert counts == {
        ("LOT_GATE", "TRIP_1"): 244,
        ("LOT_GATE", "TRIP_2"): 0,
        ("LOT_LATE", "TRIP_1"): 1000,
        ("LOT_LATE", "TRIP_2"): 0,
        ("LOT_MODERATE", "TRIP_1"): 50,
        ("LOT_MODERATE", "TRIP_2"): 1000,
        ("LOT_ONTIME", "TRIP_1"): 0,
        ("LOT_ONTIME", "TRIP_2"): 0,
        ("LOT_RISKY", "TRIP_1"): 503,
        ("LOT_RISKY", "TRIP_2"): 1000,
    }


def test_result_does_not_depend_on_input_ordering(fx):
    payload, _, loading, model = fx
    expected = run_pre(fx)
    shuffled = deepcopy(payload)
    m = shuffled["model"]
    for key in ("shipments", "trips", "pairs"):
        m[key].reverse()
    for key in ("road_costs", "multimodal_costs", "trip_costs"):
        shuffled[key].reverse()
    risk = estimate_pair_risk(
        shuffled,
        model,
        season="dry",
        seed=SEED,
        icd_loading_checks=list(reversed(loading)),
        allow_synthetic=True,
    )
    assert risk["pairs"] == expected["pairs"]
    assert risk["schedule_sha256"] == expected["schedule_sha256"]


def test_adding_an_entity_does_not_change_other_entities_draws(fx):
    ctx = sim._Context(*[fx[0], fx[3], "dry", fx[2], True, SEED])
    lot_a, trip_a = ctx.draws(sim.PRE, 100, ["LOT_GATE"], ["TRIP_1"])
    lot_b, trip_b = ctx.draws(
        sim.PRE, 100, ["LOT_GATE", "LOT_LATE"], ["TRIP_2", "TRIP_1"]
    )
    assert np.array_equal(lot_a["LOT_GATE"], lot_b["LOT_GATE"])
    assert np.array_equal(trip_a["TRIP_1"], trip_b["TRIP_1"])


def test_pre_and_post_samples_are_independent_streams(fx):
    ctx = sim._Context(*[fx[0], fx[3], "dry", fx[2], True, SEED])
    pre_lot, pre_trip = ctx.draws(sim.PRE, 1000, ["LOT_GATE"], ["TRIP_1"])
    post_lot, post_trip = ctx.draws(sim.POST, 10000, ["LOT_GATE"], ["TRIP_1"])
    assert not np.array_equal(pre_lot["LOT_GATE"], post_lot["LOT_GATE"][:1000])
    assert not np.array_equal(pre_trip["TRIP_1"], post_trip["TRIP_1"][:1000])
    r = np.corrcoef(pre_lot["LOT_GATE"], post_lot["LOT_GATE"][:1000])[0, 1]
    assert abs(r) < 0.15  # ~4.7 sigma for n=1000; they are not the same sample
    # Different entities and components are also uncorrelated.
    a = sim._draw(
        ctx.spec["wait", "TRIP_1"],
        sim._stream(SEED, 1, "terminal_wait_h", "TRIP_1"),
        1000,
    )
    b = sim._draw(
        ctx.spec["wait", "TRIP_2"],
        sim._stream(SEED, 1, "terminal_wait_h", "TRIP_2"),
        1000,
    )
    assert abs(np.corrcoef(a, b)[0, 1]) < 0.15


def test_trip_draws_are_shared_by_lots_on_the_same_trip(fx):
    """Two lots on one trip are late together when the trip is (common cause)."""
    payload, _, loading, model = fx
    ctx = sim._Context(payload, model, "dry", loading, True, SEED)
    lot, trip = ctx.draws(sim.PRE, 2000, ["LOT_RISKY", "LOT_MODERATE"], ["TRIP_1"])
    risky = ctx.late("LOT_RISKY", "TRIP_1", lot, trip)[0]
    moderate = ctx.late("LOT_MODERATE", "TRIP_1", lot, trip)[0]
    assert moderate.sum() > 0 and not (moderate & ~risky).any()  # nested events


# --------------------------------------------------------- missing / bad data


def test_missing_distributions_raise_insufficient_data_and_list_every_gap(fx):
    payload, _, loading, model = fx
    del model["seasons"]["dry"]["road_transit_h"]["PARK_B"]
    del model["seasons"]["dry"]["terminal_wait_h"]
    with pytest.raises(InsufficientDataError) as error:
        estimate_pair_risk(
            payload,
            model,
            season="dry",
            seed=SEED,
            icd_loading_checks=loading,
            allow_synthetic=True,
        )
    assert error.value.missing_items == [
        "dry/road_transit_h/PARK_B",
        "dry/terminal_wait_h/PORT_SYN",
    ]
    assert isinstance(error.value, ValueError)


def test_valid_season_absent_from_the_model_is_insufficient_data(fx):
    with pytest.raises(InsufficientDataError) as error:
        run_pre(fx, season="all_year")
    assert error.value.missing_items == ["season all_year"]


@pytest.mark.parametrize("label", ["monsoon", "flood", "Dry", "", None])
def test_season_must_be_a_prisma_label_without_aliases(fx, label):
    with pytest.raises(ValueError, match="season must be one of"):
        run_pre(fx, season=label)


def test_time_model_season_keys_must_be_prisma_labels(fx):
    model = fx[3]
    model["seasons"]["flood"] = model["seasons"].pop("wet")
    with pytest.raises(ValueError, match="no aliases are mapped"):
        validate_time_model(model, allow_synthetic=True)


def test_missing_loading_evidence_for_a_pair_is_reported(fx):
    payload, _, loading, model = fx
    loading = [
        r for r in loading if (r["shipment"], r["trip"]) != ("LOT_GATE", "TRIP_2")
    ]
    with pytest.raises(InsufficientDataError) as error:
        estimate_pair_risk(
            payload,
            model,
            season="dry",
            seed=SEED,
            icd_loading_checks=loading,
            allow_synthetic=True,
        )
    assert error.value.missing_items == [
        "icd_loading_checks/LOT_GATE/TRIP_2.icd_cutoff_utc"
    ]


def test_missing_data_never_becomes_zero_probability(fx):
    payload, _, loading, model = fx
    model["seasons"]["dry"]["barge_transit_h"] = {
        "OTHER_TRIP": dist("constant", value_h=1)
    }
    with pytest.raises(InsufficientDataError):
        estimate_pair_risk(
            payload,
            model,
            season="dry",
            seed=SEED,
            icd_loading_checks=loading,
            allow_synthetic=True,
        )


def test_synthetic_opt_in_and_seed_are_required(fx):
    with pytest.raises(ValueError, match="synthetic opt-in"):
        run_pre(fx, allow_synthetic=False)
    for bad in (-1, 1.5, True, None, "1"):
        with pytest.raises(ValueError, match="seed"):
            run_pre(fx, seed=bad)


def test_invalid_f5_payload_is_rejected_by_the_canonical_validator(fx):
    payload = fx[0]
    payload["model"]["pairs"].pop()
    with pytest.raises(ValueError, match="incomplete pair matrix"):
        run_pre(fx, season="dry")
    del fx[0]["scenario_id"]
    with pytest.raises(ValueError, match="invalid f5-offline.1 input"):
        run_pre(fx)


# ---------------------------------------------------------- apply to the F5 input


def test_apply_pair_risk_changes_only_p_bps_and_never_mutates_input(fx):
    payload, _, _, _ = fx
    before = deepcopy(payload)
    risk = run_pre(fx)
    out = apply_pair_risk(payload, risk, **same_inputs(fx))
    assert payload == before and out is not payload
    for pair in out["model"]["pairs"]:
        assert pair["p_bps"] == by_pair(risk)[pair["shipment"], pair["trip"]]["p_bps"]
    for pair in out["model"]["pairs"]:
        pair["p_bps"] = 500
    assert out == before  # everything except p_bps is byte-for-byte unchanged


def test_apply_pair_risk_refuses_mismatched_or_partial_results(fx):
    payload = fx[0]
    risk = run_pre(fx)
    other = deepcopy(payload)
    other["scenario_id"] = "OTHER"
    with pytest.raises(ValueError, match="scenario mismatch"):
        apply_pair_risk(other, risk, **same_inputs(fx))
    edited = deepcopy(risk)
    edited["pairs"][0]["p_bps"] = 0  # hand-edited row, digest not updated
    with pytest.raises(ValueError, match="risk rows were modified"):
        apply_pair_risk(payload, edited, **same_inputs(fx))
    partial = deepcopy(risk)
    partial["pairs"].pop()
    partial["pairs_sha256"] = sim._pairs_sha256(partial["pairs"])
    with pytest.raises(ValueError, match="cover the pair matrix"):
        apply_pair_risk(payload, partial, **same_inputs(fx))
    out_of_range = deepcopy(risk)
    out_of_range["pairs"][0]["p_bps"] = 10001
    out_of_range["pairs_sha256"] = sim._pairs_sha256(out_of_range["pairs"])
    with pytest.raises(ValueError, match="out of range"):
        apply_pair_risk(payload, out_of_range, **same_inputs(fx))
    with pytest.raises(ValueError, match="not an mc-risk"):
        apply_pair_risk(payload, {"contract_version": "x"}, **same_inputs(fx))
    post = deepcopy(risk)
    post["phase"] = "POST_OPTIMIZATION"
    with pytest.raises(ValueError, match="PRE_OPTIMIZATION"):
        apply_pair_risk(payload, post, **same_inputs(fx))


# ------------------------------------------------------------ post-optimisation


@pytest.fixture
def planned(fx):
    payload, external, loading, model = fx
    risky = apply_pair_risk(payload, run_pre(fx), **same_inputs(fx))
    result = solve_plan(
        risky,
        external_checks=external,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    return risky, result, loading, model


def post(planned, **kwargs):
    risky, result, loading, model = planned
    options = {
        "season": "dry",
        "seed": SEED,
        "icd_loading_checks": loading,
        "allow_synthetic": True,
    } | kwargs
    return evaluate_plan(risky, result, model, **options)


def test_post_evaluation_uses_10000_new_samples_and_the_f5_plan(planned):
    _, result, _, _ = planned
    evaluation = post(planned)
    assert evaluation["phase"] == "POST_OPTIMIZATION"
    assert evaluation["n_samples"] == 10000 == sim.POST_SAMPLES
    assert evaluation["rng"]["stream"] == "post"
    lots = {r["shipment_id"]: r for r in evaluation["lots"]}
    for a in result["assignments"]:
        assert lots[a["shipment_id"]]["option"] == a["option"]
        assert lots[a["shipment_id"]]["trip_id"] == a["trip_id"]
    assert lots["LOT_RISKY"]["risk_modelled"] is False  # ROAD, as in the F5 objective
    moderate = lots["LOT_MODERATE"]
    assert moderate["pre_p_bps"] == 500
    assert abs(moderate["post_p_bps"] - 500) < 100  # ~4.5 sigma at N=10000
    assert evaluation["r4_post_check"]["lots_exceeding_beta"] == []


def test_expected_cost_and_p95_are_exact_and_consistent(planned):
    evaluation = post(planned)
    plan, n = evaluation["plan"], evaluation["n_samples"]
    penalty = sum(
        Fraction(r["late_count"], n) * r["containers"] * r["penalty_vnd_per_container"]
        for r in evaluation["lots"]
        if r["option"] == "MULTIMODAL"
    )
    base = Fraction(plan["base_cost_vnd"])
    assert Fraction(plan["expected_penalty_vnd"]) == penalty  # linearity, exactly
    assert Fraction(plan["expected_cost_vnd"]) == base + penalty
    # The plan's realised cost is base + penalty of whichever lots are late (1 lot).
    p95, expected = Fraction(plan["p95_cost_vnd"]), Fraction(plan["expected_cost_vnd"])
    assert base <= p95 <= Fraction(plan["max_sampled_cost_vnd"])
    assert base <= expected <= Fraction(plan["max_sampled_cost_vnd"])
    # Only LOT_MODERATE (p~5%) can be late: P95 is the base or base + its penalty.
    moderate_penalty = 1 * 5_000_000
    assert p95 in (base, base + moderate_penalty)
    f5 = Fraction(plan["f5_objective_cost_vnd"])
    assert f5 == Fraction("28450000")  # = F5's own total_cost_vnd
    assert abs(expected - f5) < 0.1 * moderate_penalty  # MC ~ F5 expectation
    assert plan["quantile_definition"].startswith("smallest sampled x")


def test_p95_is_the_penalised_cost_when_more_than_5_percent_are_late(fx):
    payload, external, loading, model = fx
    # Wet season: barge lots are late > 5% of the time, so P95 includes penalties.
    risk = estimate_pair_risk(
        payload,
        model,
        season="wet",
        seed=SEED,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    risky = apply_pair_risk(payload, risk, **same_inputs(fx, "wet"))
    result = solve_plan(
        risky,
        external_checks=external,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    evaluation = evaluate_plan(
        risky,
        result,
        model,
        season="wet",
        seed=SEED,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    plan = evaluation["plan"]
    assert Fraction(plan["p95_cost_vnd"]) > Fraction(plan["base_cost_vnd"])


def test_deterministic_world_makes_expected_equal_p95_equal_f5_objective(fx):
    payload, external, loading, _ = fx
    model = constant_time_model(road_a=3, road_b=3, road_c=3, wait=2)
    risk = estimate_pair_risk(
        payload,
        model,
        season="dry",
        seed=SEED,
        n_samples=50,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    assert {r["p_bps"] for r in risk["pairs"]} <= {0, 10000}
    risky = apply_pair_risk(payload, risk, **same_inputs(fx, model=model))
    result = solve_plan(
        risky,
        external_checks=external,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    evaluation = evaluate_plan(
        risky,
        result,
        model,
        season="dry",
        seed=SEED,
        n_samples=200,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    plan = evaluation["plan"]
    objective = result["metrics"]["total_cost_vnd"]
    assert plan["expected_cost_vnd"] == plan["p95_cost_vnd"] == objective
    assert plan["p_any_lot_late_bps"] == 0


def test_post_reports_beta_exceedance_without_changing_the_plan(planned):
    risky, result, loading, model = planned
    tight = deepcopy(risky)
    tight["model"]["beta_bps"] = 400  # post estimate (~500) now exceeds beta
    evaluation = evaluate_plan(
        tight,
        result,
        model,
        season="dry",
        seed=SEED,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    assert evaluation["r4_post_check"]["lots_exceeding_beta"] == ["LOT_MODERATE"]
    assert evaluation["f5_solve_status"] == result["solve_status"]


def test_post_evaluation_rejects_results_that_do_not_match_the_payload(planned):
    risky, result, loading, model = planned
    run = {"season": "dry", "seed": SEED, "icd_loading_checks": loading}

    def check(res, message, payload=risky):
        with pytest.raises(ValueError, match=message):
            evaluate_plan(payload, res, model, allow_synthetic=True, **run)

    stale = deepcopy(risky)  # a payload whose p_bps differ from what F5 solved
    for pair in stale["model"]["pairs"]:
        pair["p_bps"] = 100
    check(result, "does not match the payload", stale)
    tampered = deepcopy(result)
    tampered["assignments"][0]["assignment_cost_vnd"] = "1"
    check(tampered, "does not match the payload")
    short = deepcopy(result)
    short["assignments"].pop()
    check(short, "exactly once")
    wrong = deepcopy(result)
    wrong["scenario_id"] = "OTHER"
    check(wrong, "scenario mismatch")
    for status in ("INFEASIBLE", "TIMEOUT"):
        bad = deepcopy(result)
        bad["solve_status"] = status
        check(bad, "no plan to evaluate")
    totals = deepcopy(result)
    totals["metrics"]["total_cost_vnd"] = "1"
    check(totals, "total cost")
    unopened = deepcopy(result)
    unopened["opened_trip_costs"] = []
    check(unopened, "opened trips")


def test_post_result_is_deterministic_for_a_seed(planned):
    assert post(planned) == post(planned)
    assert post(planned, seed=SEED + 1) != post(planned)


def test_timestamps_with_zero_offset_forms_are_equivalent(fx):
    payload, _, loading, model = fx
    alt = deepcopy(payload)
    for s in alt["model"]["shipments"]:
        s["ready_at"] = s["ready_at"].replace("Z", "+00:00")
    a = estimate_pair_risk(
        alt,
        model,
        season="dry",
        seed=SEED,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    b = run_pre(fx)
    assert a["pairs"] == b["pairs"]


# -------------------------------------------------- TV1-FIX-01 stale risk detection


def _shipment(payload, sid):
    return next(s for s in payload["model"]["shipments"] if s["id"] == sid)


def _trip(payload, tid):
    return next(t for t in payload["model"]["trips"] if t["id"] == tid)


def _set_trip_departure(fx, tid, value):
    _trip(fx[0], tid)["departure_at"] = value
    for row in fx[2]:
        if row["trip"] == tid:
            row["departure_utc"] = value


STALE_CHANGES = {
    "shipment cut-off": lambda fx: _shipment(fx[0], "LOT_RISKY").update(
        cutoff_at="2026-03-02T21:00:00Z"
    ),
    "shipment ready time": lambda fx: _shipment(fx[0], "LOT_GATE").update(
        ready_at="2026-03-01T13:00:00Z"
    ),
    "shipment park": lambda fx: _shipment(fx[0], "LOT_GATE").update(park="PARK_A"),
    "trip departure": lambda fx: _set_trip_departure(
        fx, "TRIP_2", "2026-03-03T03:00:00Z"
    ),
    "ICD cut-off": lambda fx: fx[2][0].update(icd_cutoff_utc="2026-03-01T23:00:00Z"),
}


@pytest.mark.parametrize("change", sorted(STALE_CHANGES))
def test_stale_risk_is_refused_when_schedule_or_cutoffs_change(fx, change):
    risk = run_pre(fx)
    STALE_CHANGES[change](fx)
    with pytest.raises(ValueError, match="stale risk: schedule"):
        apply_pair_risk(fx[0], risk, **same_inputs(fx))


def test_stale_risk_is_refused_for_another_season_or_time_model(fx):
    risk = run_pre(fx)
    with pytest.raises(ValueError, match="stale risk: season"):
        apply_pair_risk(fx[0], risk, **same_inputs(fx, "wet"))
    model = deepcopy(fx[3])
    model["seasons"]["dry"]["terminal_wait_h"]["*"]["high_h"] = 13
    with pytest.raises(ValueError, match="stale risk: time model"):
        apply_pair_risk(fx[0], risk, **same_inputs(fx, model=model))
    without_evidence = same_inputs(fx) | {"icd_loading_checks": None}
    with pytest.raises(ValueError, match="stale risk: schedule"):
        apply_pair_risk(fx[0], risk, **without_evidence)


def test_risk_is_reusable_when_only_costs_or_p_bps_change(fx):
    """The late events do not depend on prices or the old p_bps: reuse is safe."""
    risk = run_pre(fx)
    for pair in fx[0]["model"]["pairs"]:
        pair["p_bps"] = 9999
    out = apply_pair_risk(fx[0], risk, **same_inputs(fx))
    assert {p["p_bps"] for p in out["model"]["pairs"]} == {
        r["p_bps"] for r in risk["pairs"]
    }


def test_apply_pair_risk_never_switches_synthetic_on(fx):
    risk = run_pre(fx)
    with pytest.raises(ValueError, match="synthetic opt-in"):
        apply_pair_risk(fx[0], risk, **(same_inputs(fx) | {"allow_synthetic": False}))


# ------------------------------------------- TV1-FIX-02 ICD evidence validation


def test_duplicate_icd_loading_rows_are_rejected_not_last_wins(fx):
    payload, _, loading, model = fx
    duplicate = deepcopy(loading[0])
    duplicate["icd_cutoff_utc"] = "2026-03-09T00:00:00Z"
    with pytest.raises(ValueError, match="duplicate icd_loading_checks row"):
        run_pre((payload, None, [*loading, duplicate], model))


@pytest.mark.parametrize(
    "mutate,message",
    [
        (lambda rows: rows.append({**rows[0], "trip": "TRIP_9"}), "unknown pair"),
        (lambda rows: rows[0].update(icd_cutoff_utc=5), "must be a string"),
        (
            lambda rows: rows[0].update(icd_cutoff_utc="2026-03-02T07:00:00+07:00"),
            "not a UTC time",
        ),
        (lambda rows: rows[0].update(icd_cutoff_utc="soon"), "not a UTC time"),
        (lambda rows: rows[0].update(shipment=None), "shipment and trip IDs"),
        (lambda rows: rows.append("x"), "rows must be objects"),
    ],
)
def test_invalid_icd_loading_rows_are_rejected(fx, mutate, message):
    mutate(fx[2])
    with pytest.raises(ValueError, match=message):
        run_pre(fx)


def test_icd_loading_checks_must_be_a_list(fx):
    with pytest.raises(ValueError, match="must be a list"):
        run_pre(fx, icd_loading_checks={"a": 1})


def test_missing_cutoff_key_is_insufficient_data(fx):
    del fx[2][0]["icd_cutoff_utc"]
    with pytest.raises(InsufficientDataError) as error:
        run_pre(fx)
    assert error.value.missing_items == [
        f"icd_loading_checks/{fx[2][0]['shipment']}/{fx[2][0]['trip']}.icd_cutoff_utc"
    ]


def test_sub_second_timestamps_are_not_truncated(fx):
    """ready 00:00:00.9 + 24 h is AFTER a cut-off at 00:00:00.5 (truncation hid it)."""
    payload, _, loading, _ = fx
    _shipment(payload, "LOT_ONTIME")["ready_at"] = "2026-03-01T00:00:00.900Z"
    for row in loading:
        if (row["shipment"], row["trip"]) == ("LOT_ONTIME", "TRIP_1"):
            row["icd_cutoff_utc"] = "2026-03-02T00:00:00.500Z"
    risk = estimate_pair_risk(
        payload,
        constant_time_model(road_a=23, icd=1),
        season="dry",
        seed=1,
        n_samples=10,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    assert by_pair(risk)["LOT_ONTIME", "TRIP_1"]["p_bps"] == 10000


# --------------------------------------------------- TV1-FIX-03 seed domain


def test_seed_domain_matches_the_backend_contract(fx):
    assert sim.SEED_MAX == 2_147_483_647
    assert run_pre(fx, seed=sim.SEED_MAX, n_samples=10)["seed"] == sim.SEED_MAX
    assert run_pre(fx, seed=0, n_samples=10)["seed"] == 0
    with pytest.raises(ValueError, match="0..2147483647"):
        run_pre(fx, seed=sim.SEED_MAX + 1)


# ------------------------------------------------ TV1-FIX-05 zero-observed risk


def test_zero_late_samples_give_p_bps_zero_with_a_positive_upper_bound(fx):
    """Current policy (unchanged, PENDING_APPROVAL): R4 uses the point estimate."""
    risk = run_pre(fx)
    row = by_pair(risk)["LOT_ONTIME", "TRIP_1"]
    assert row["late_count"] == 0 and row["p_point"] == "0"
    assert row["p_bps"] == 0  # this is what F5/R4 receives
    assert row["p_bps_ci95"] == [0, 39]  # Wilson upper bound at 0/1000 is 38.3 bps
    assert sim._wilson_bps(0, 10000) == [0, 4]
    assert "PENDING_APPROVAL" in risk["risk_policy"]["zero_observed"]
    assert "NOT used by R4" in risk["risk_policy"]["ci95"]
    moderate = by_pair(risk)["LOT_MODERATE", "TRIP_1"]
    assert moderate["p_point"] == "1/20" and moderate["p_bps"] == 500
