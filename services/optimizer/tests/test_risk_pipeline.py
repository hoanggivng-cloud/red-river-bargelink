"""Monte Carlo <-> F5 integration, regression and performance tests.

Every solve is the real F5 core (OR-Tools/SCIP via ``milp.solve_plan``). Inputs are the
SYNTHETIC fixture, the pinned BASE CONTROL (read-only, never modified) and F7's seeded
synthetic generator. Wall-clock assertions live under the ``perf`` marker (deselected by
default, run with ``pytest -m perf``) so CI speed cannot fail correctness runs.
"""

import hashlib
import json
from copy import deepcopy
from fractions import Fraction
from time import perf_counter
from uuid import uuid4

import pytest
import rfc8785
from fastapi.testclient import TestClient
from mc_support import SEED, load_fixture, uniform_time_model_for

from bargelink_optimizer import app as service
from bargelink_optimizer import risk_pipeline
from bargelink_optimizer.f5_input import prepare_problem
from bargelink_optimizer.f7_benchmark import generate_instance
from bargelink_optimizer.milp import solve_plan
from bargelink_optimizer.research_base import load_base
from bargelink_optimizer.risk_pipeline import WEEKLY_PLANNING_TARGET_S, plan_with_risk
from bargelink_optimizer.simulation import (
    apply_pair_risk,
    estimate_pair_risk,
    evaluate_plan,
)
from bargelink_optimizer.validator import validate_plan

BASE_OBJECTIVE = "152556800"
BASE_JCS_SHA256 = "090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036"
CLIENT = TestClient(service.app)


def http_request(f5_input):
    """planning-optimizer-http.v1 envelope for the given F5 input (test-only IDs)."""
    return {
        "contract_version": "planning-optimizer-http.v1",
        "input_schema_version": "f5-offline.1",
        "request_id": str(uuid4()),
        "plan_id": str(uuid4()),
        "idempotency_key": "test-only-" + str(uuid4()),
        "input_sha256": hashlib.sha256(rfc8785.dumps(f5_input)).hexdigest(),
        "objective_mode": "cheapest",
        "time_budget_s": 45,
        "provenance": {
            "data_status": "synthetic",
            "approval_status": "APPROVED_RESEARCH_ONLY",
            "scenario_id": service.SCENARIO,
            "decision_id": service.DECISION,
            "input_snapshot_sha256": "a" * 64,
            "source_lock_sha256": "b" * 64,
            "precheck_evidence_sha256": "c" * 64,
        },
        "f5_input": f5_input,
    }


def base_apply(payload, risk, loading, model):
    return apply_pair_risk(
        payload,
        risk,
        time_model=model,
        season="dry",
        icd_loading_checks=loading,
        allow_synthetic=True,
    )


def pipeline(fx, **kwargs):
    payload, external, loading, model = fx
    options = {
        "season": "dry",
        "seed": SEED,
        "allow_synthetic": True,
    } | kwargs
    return plan_with_risk(
        payload,
        external_checks=external,
        icd_loading_checks=loading,
        time_model=model,
        **options,
    )


def assignment_map(result):
    return {a["shipment_id"]: a for a in result["assignments"]}


# ---------------------------------------------------------------- F5 integration


def test_pipeline_runs_mc_f5_mc_on_the_single_core():
    out = pipeline(load_fixture())
    assert out["pre_risk"]["n_samples"] == 1000
    assert out["post_evaluation"]["n_samples"] == 10000
    result = out["f5_result"]
    assert result["solve_status"] == "OPTIMAL"
    assert result["verification"]["violations"] == []  # F5's own independent validator
    assert result["execution"]["solver_invoked"] is True
    assert result["solver_version"].startswith("ortools 9.15.6755")
    rows = assignment_map(result)
    # R4: the 50%-late pair is excluded -> ROAD; pairs the plan thinks fine but that
    # the MC shows late (LOT_LATE/TRIP_1, LOT_GATE/TRIP_1) are not used.
    assert rows["LOT_RISKY"]["option"] == "ROAD"
    assert rows["LOT_LATE"]["trip_id"] == "TRIP_2"
    assert rows["LOT_GATE"]["trip_id"] == "TRIP_2"
    assert rows["LOT_MODERATE"]["trip_id"] == "TRIP_1"
    assert rows["LOT_ONTIME"]["trip_id"] == "TRIP_1"


def test_probability_and_units_reach_f5_unchanged():
    out = pipeline(load_fixture())
    pre = {(r["shipment"], r["trip"]): r["p_bps"] for r in out["pre_risk"]["pairs"]}
    sent = {
        (p["shipment"], p["trip"]): p["p_bps"]
        for p in out["f5_input_with_risk"]["model"]["pairs"]
    }
    assert sent == pre  # nothing lost or rescaled between MC and the F5 input
    for a in out["f5_result"]["assignments"]:
        if a["trip_id"] is None:
            assert a["miss_probability"] is None
            continue
        bps = pre[a["shipment_id"], a["trip_id"]]
        assert a["miss_probability"] == f"{bps // 10000}.{bps % 10000:04d}"
    payload = out["f5_input_with_risk"]
    shipments = {s["id"]: s for s in payload["model"]["shipments"]}
    pairs = {(p["shipment"], p["trip"]): p for p in payload["model"]["pairs"]}
    for a in out["f5_result"]["assignments"]:
        if a["trip_id"] is None:
            continue
        s, p = shipments[a["shipment_id"]], pairs[a["shipment_id"], a["trip_id"]]
        containers = s["n20"] + s["n40"]
        expected = containers * (
            Fraction(p["multimodal_vnd_per_container"])
            + Fraction(s["penalty_vnd_per_container"] * p["p_bps"], 10000)
        )  # VND/container x containers; penalty x p (bps / 10000)
        assert Fraction(a["assignment_cost_vnd"]) == expected


def test_r4_threshold_is_inclusive_at_the_mc_estimate():
    """LOT_MODERATE/TRIP_1 has p_bps = 500 at the recorded seed: ok iff beta >= 500."""
    for beta, option in ((500, "MULTIMODAL"), (499, "ROAD")):
        fx = load_fixture()
        fx[0]["model"]["beta_bps"] = beta
        out = pipeline(fx)
        pre = {(r["shipment"], r["trip"]): r["p_bps"] for r in out["pre_risk"]["pairs"]}
        assert pre["LOT_MODERATE", "TRIP_1"] == 500
        assert assignment_map(out["f5_result"])["LOT_MODERATE"]["option"] == option


def test_ineligible_risky_pairs_never_reach_a_plan_even_if_cheapest():
    fx = load_fixture()
    for pair in fx[0]["model"]["pairs"]:  # make every barge pair look very attractive
        pair["multimodal_vnd_per_container"] = 1_000_000
    for row in fx[0]["multimodal_costs"]:
        row["components"] = [{"code": "MULTIMODAL_ALL_IN", "amount_vnd": 1_000_000}]
    out = pipeline(fx)
    for a in out["f5_result"]["assignments"]:
        if a["trip_id"] is not None:
            assert int(Fraction(a["miss_probability"]) * 10000) <= 1000
    assert out["post_evaluation"]["r4_post_check"]["lots_exceeding_beta"] == []


def test_post_evaluation_matches_the_plan_f5_returned():
    out = pipeline(load_fixture())
    plan = out["post_evaluation"]["plan"]
    f5 = out["f5_result"]
    assert plan["f5_objective_cost_vnd"] == f5["metrics"]["total_cost_vnd"]
    barge = [r for r in out["post_evaluation"]["lots"] if r["option"] == "MULTIMODAL"]
    assert {r["shipment_id"] for r in barge} == {
        a["shipment_id"] for a in f5["assignments"] if a["option"] == "MULTIMODAL"
    }
    assert out["post_evaluation"]["f5_solve_status"] == "OPTIMAL"
    # post sample independent of the pre sample, same model/schedule identity
    assert (
        out["post_evaluation"]["schedule_sha256"] == out["pre_risk"]["schedule_sha256"]
    )
    assert out["post_evaluation"]["rng"]["stream"] != out["pre_risk"]["rng"]["stream"]


def test_pipeline_is_reproducible_apart_from_wall_clock():
    def stable(out):
        out = deepcopy(out)
        out.pop("timing_s")
        out["budget"].pop("post_reserve_estimate_s")
        out["f5_result"]["execution"].pop("elapsed_s")
        return out

    assert stable(pipeline(load_fixture())) == stable(pipeline(load_fixture()))


def test_no_plan_means_no_evaluation():
    fx = load_fixture()
    # A lock on a pair that R4 excludes (p = 100%) must give INFEASIBLE, not a plan.
    fx[0]["model"]["locks"] = [{"shipment": "LOT_LATE", "option": "TRIP_1"}]
    out = pipeline(fx)
    assert out["f5_result"]["solve_status"] == "INFEASIBLE"
    assert out["post_evaluation"] is None


# ------------------------------------------------------------------- regression


def test_base_control_is_untouched_by_the_risk_machinery():
    payload, external, loading, _ = load_base(service.RESEARCH_ROOT)
    before = deepcopy(payload)
    model = uniform_time_model_for(payload)
    risk = estimate_pair_risk(
        payload,
        model,
        season="dry",
        seed=SEED,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    risky = base_apply(payload, risk, loading, model)
    assert payload == before  # the locked BASE object was not mutated
    assert service.BASE_DIGEST == BASE_JCS_SHA256
    assert risky != payload  # the MC input is a separate copy with other p_bps
    changed = {
        k
        for k in payload["model"]["pairs"][0]
        if payload["model"]["pairs"][0][k] != risky["model"]["pairs"][0][k]
    }
    assert changed <= {"p_bps"}
    # The BASE plan itself is unchanged: same objective, same status, same input.
    base = solve_plan(
        payload,
        external_checks=external,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    assert base["solve_status"] == "OPTIMAL"
    assert base["metrics"]["total_cost_vnd"] == BASE_OBJECTIVE
    # And a risk-informed solve on BASE is a valid F5 plan on its own (separate) input.
    mc = solve_plan(
        risky,
        external_checks=external,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    assert mc["solve_status"] == "OPTIMAL" and mc["verification"]["violations"] == []
    problem = prepare_problem(risky, external, loading, allow_synthetic=True)
    assert validate_plan(problem, mc)["violations"] == []
    evaluation = evaluate_plan(
        risky,
        mc,
        model,
        season="dry",
        seed=SEED,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    assert evaluation["n_samples"] == 10000
    plan = evaluation["plan"]
    base_cost, top = (
        Fraction(plan["base_cost_vnd"]),
        Fraction(plan["max_sampled_cost_vnd"]),
    )
    # NOT p95 >= mean: with rare late lots P95 can equal the base cost, below the mean.
    assert base_cost <= Fraction(plan["p95_cost_vnd"]) <= top
    assert base_cost <= Fraction(plan["expected_cost_vnd"]) <= top


def test_locked_base_evidence_file_still_states_the_base_result():
    path = service.RESEARCH_ROOT / "services/optimizer/evidence"
    evidence = json.loads((path / "base-control-milp-v1.json").read_text("utf-8"))
    assert evidence["solve_status"] == "OPTIMAL"
    assert evidence["metrics"]["total_cost_vnd"] == BASE_OBJECTIVE


def test_http_service_still_admits_only_the_pinned_base_input():
    """MC-modified p_bps change the input digest; the service keeps refusing them."""
    payload, _, loading, _ = load_base(service.RESEARCH_ROOT)
    model = uniform_time_model_for(payload)
    risk = estimate_pair_risk(
        payload,
        model,
        season="dry",
        seed=SEED,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    request = http_request(base_apply(payload, risk, loading, model))
    assert request["input_sha256"] != BASE_JCS_SHA256
    response = CLIENT.post("/internal/v1/f5/solve", json=request)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "UNSUPPORTED_F5_FEATURE"
    base_request = http_request(deepcopy(payload))
    assert base_request["input_sha256"] == BASE_JCS_SHA256
    assert CLIENT.post("/internal/v1/f5/solve", json=base_request).status_code == 200


# ------------------------------------------------------------------ performance


def timed_pipeline(n_lots, seed):
    inst = generate_instance(n_lots, seed)
    model = uniform_time_model_for(inst.payload)
    started = perf_counter()
    out = plan_with_risk(
        inst.payload,
        external_checks=inst.external,
        icd_loading_checks=inst.loading,
        time_model=model,
        season="dry",
        seed=seed,
        allow_synthetic=True,
    )
    return out, perf_counter() - started


def test_pipeline_on_a_generated_instance_is_correct_regardless_of_speed():
    """Default-suite functional check (no wall-clock assertion)."""
    out, _ = timed_pipeline(10, 20270101)
    assert out["f5_result"]["solve_status"] in ("OPTIMAL", "FEASIBLE")
    assert out["f5_result"]["verification"]["violations"] == []
    assert out["post_evaluation"]["n_samples"] == 10000
    assert set(out["timing_s"]) == {
        "pre_monte_carlo",
        "f5_solve",
        "post_monte_carlo",
        "total",
    }


@pytest.mark.perf
@pytest.mark.parametrize("n_lots", [10, 60, 120])
def test_weekly_pipeline_measured_time_for_up_to_120_lots(n_lots):
    """Measured MC(1k) + F5 + MC(10k) wall time against the 60 s target (local)."""
    out, elapsed = timed_pipeline(n_lots, 20270101)
    assert out["f5_result"]["solve_status"] in ("OPTIMAL", "FEASIBLE")
    assert out["f5_result"]["verification"]["violations"] == []
    assert out["post_evaluation"]["n_samples"] == 10000
    assert out["budget"]["status"] == "WITHIN_BUDGET"
    assert out["timing_s"]["total"] <= elapsed <= WEEKLY_PLANNING_TARGET_S


@pytest.mark.perf
def test_monte_carlo_alone_at_the_http_size_limit_120_lots_50_trips():
    inst = generate_instance(120, 20270102)
    payload = deepcopy(inst.payload)
    m = payload["model"]
    template = m["trips"][0]
    for k in range(len(m["trips"]), 50):  # pad to the PROPOSED 50-trip HTTP limit
        tid = f"J{k:03}"
        m["trips"].append({**template, "id": tid})
        payload["trip_costs"].append({**payload["trip_costs"][0], "trip": tid})
        for s in m["shipments"]:
            pair = next(
                p
                for p in m["pairs"]
                if p["shipment"] == s["id"] and p["trip"] == template["id"]
            )
            m["pairs"].append({**pair, "trip": tid})
            row = next(
                r
                for r in payload["multimodal_costs"]
                if r["shipment"] == s["id"] and r["trip"] == template["id"]
            )
            payload["multimodal_costs"].append({**row, "trip": tid})
    assert len(m["shipments"]) == 120 and len(m["trips"]) == 50
    loading = [
        {**r, "trip": t["id"], "departure_utc": t["departure_at"]}
        for t in m["trips"]
        for r in inst.loading
        if r["trip"] == template["id"]
    ]
    started = perf_counter()
    pre = estimate_pair_risk(
        payload,
        uniform_time_model_for(payload),
        season="dry",
        seed=1,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    elapsed = perf_counter() - started
    assert len(pre["pairs"]) == 6000
    assert elapsed < 20  # 1,000 samples x 6,000 pairs; measured far below this


# -------------------------------------------------- TV1-FIX-04 total time budget


class FakeClock:
    """Deterministic wall clock: stages advance it by configured seconds."""

    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


def staged(monkeypatch, pre_s=0.0, f5_s=0.0, post_s=0.0):
    clock = FakeClock()
    monkeypatch.setattr(risk_pipeline, "perf_counter", clock)
    calls = {"f5_budget": None, "post": 0}

    def wrap(name, seconds, real):
        def run(*args, **kwargs):
            if name == "f5":
                calls["f5_budget"] = kwargs["time_budget_s"]
            if name == "post":
                calls["post"] += 1
            result = real(*args, **kwargs)
            clock.now += seconds
            return result

        monkeypatch.setattr(risk_pipeline, real.__name__, run)

    wrap("pre", pre_s, risk_pipeline.estimate_pair_risk)
    wrap("f5", f5_s, risk_pipeline.solve_plan)
    wrap("post", post_s, risk_pipeline.evaluate_plan)
    return calls


def test_budget_allocates_the_remainder_to_f5_after_pre_mc(monkeypatch):
    calls = staged(monkeypatch, pre_s=2.0, f5_s=3.0, post_s=4.0)
    out = pipeline(load_fixture(), total_budget_s=60, solver_budget_s=60)
    # 60 - 2 (pre) - (2 x 10000/1000 + 1) (post reserve) = 37
    assert calls["f5_budget"] == 37 == out["budget"]["f5_time_budget_s"]
    assert out["budget"]["status"] == "WITHIN_BUDGET"
    assert out["timing_s"] == {
        "pre_monte_carlo": 2.0,
        "f5_solve": 3.0,
        "post_monte_carlo": 4.0,
        "total": 9.0,
    }


def test_solver_cap_still_applies_inside_the_total(monkeypatch):
    calls = staged(monkeypatch, pre_s=0.0)
    pipeline(load_fixture(), total_budget_s=60, solver_budget_s=45)
    assert calls["f5_budget"] == 45


def test_no_solve_when_pre_mc_leaves_less_than_one_second(monkeypatch):
    calls = staged(monkeypatch, pre_s=6.0)
    out = pipeline(load_fixture(), total_budget_s=60)  # 60 - 6 - (60 + 1) < 1
    assert calls["f5_budget"] is None
    assert out["f5_result"] is None and out["post_evaluation"] is None
    assert out["budget"]["status"] == "EXHAUSTED_BEFORE_SOLVE"
    assert out["pre_risk"]["n_samples"] == 1000  # what was computed is still returned


def test_post_mc_skipped_when_budget_is_spent_after_f5(monkeypatch):
    calls = staged(monkeypatch, pre_s=1.0, f5_s=59.0)
    out = pipeline(load_fixture(), total_budget_s=60)
    assert calls["post"] == 0 and out["post_evaluation"] is None
    assert out["f5_result"]["solve_status"] == "OPTIMAL"
    assert out["budget"]["status"] == "EXHAUSTED_BEFORE_POST"


def test_overrun_is_reported_never_hidden(monkeypatch):
    staged(monkeypatch, pre_s=1.0, f5_s=10.0, post_s=60.0)
    out = pipeline(load_fixture(), total_budget_s=60)
    assert out["post_evaluation"] is not None
    assert out["timing_s"]["total"] == 71.0
    assert out["budget"]["status"] == "EXCEEDED"


@pytest.mark.parametrize("bad", [0, 61, 1.5, True, None])
def test_budget_arguments_are_validated(bad):
    with pytest.raises(ValueError, match="total_budget_s"):
        pipeline(load_fixture(), total_budget_s=bad)
    with pytest.raises(ValueError, match="solver_budget_s"):
        pipeline(load_fixture(), solver_budget_s=bad)


# ------------------------------------------- TV1-FIX-05 zero-observed risk & R4


def test_zero_observed_pair_passes_r4_even_at_beta_zero_current_policy():
    """Documents current behaviour: 0/1000 late -> p_bps 0 -> eligible at beta 0."""
    fx = load_fixture()
    fx[0]["model"]["beta_bps"] = 0
    out = pipeline(fx)
    pre = {(r["shipment"], r["trip"]): r for r in out["pre_risk"]["pairs"]}
    assert pre["LOT_ONTIME", "TRIP_1"]["p_bps"] == 0
    assert pre["LOT_ONTIME", "TRIP_1"]["p_bps_ci95"][1] > 0
    rows = assignment_map(out["f5_result"])
    # LOT_ONTIME is 0/1000 late on both trips, so it stays on a barge at beta 0;
    # which trip F5 picks is a cost/consolidation choice, not a risk one.
    assert rows["LOT_ONTIME"]["option"] == "MULTIMODAL"
    assert pre["LOT_ONTIME", rows["LOT_ONTIME"]["trip_id"]]["p_bps"] == 0
    assert rows["LOT_MODERATE"]["option"] == "ROAD"  # 500 bps > beta 0
