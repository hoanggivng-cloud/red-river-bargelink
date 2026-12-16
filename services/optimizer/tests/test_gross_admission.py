from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier

import pytest

from bargelink_optimizer import hybrid_research, multiobjective
from bargelink_optimizer.f5_input import prepare_problem
from bargelink_optimizer.gross_admission import (
    CONSERVATIVE,
    PROPOSED,
    effective_policy,
    gross_report,
    policy_context,
)
from bargelink_optimizer.validator import validate_plan

ROOT = Path(__file__).resolve().parents[3]


@pytest.fixture(autouse=True)
def test_environment(monkeypatch):
    monkeypatch.setenv("GROSS_POLICY_TEST_ENABLED", "true")


def source(sid="HYB_HIGH_DRY_R5"):
    f = hybrid_research.load_scenario(ROOT, sid)
    return f["f5_input.json"], f["tv1_prechecks.json"]


def prepare(p, c):
    return prepare_problem(
        p, c["external_checks"], c["icd_loading_checks"], allow_synthetic=True
    )


def test_default_is_old_and_conservative_rejection_remains():
    assert effective_policy() == CONSERVATIVE
    p, c = source()
    with pytest.raises(ValueError, match="conservative gross"):
        prepare(p, c)


def test_zero_mass_rejected_only_by_proposed_tlc_policy():
    p, c = source("HYB_MEDIUM_WET_R3")
    sid = p["model"]["shipments"][0]["id"]
    c["external_checks"]["shipment_gross"][sid]["kg_per_lot"] = 0
    # The frozen nonnegative contract still accepts zero under conservative scope.
    prepare(p, c)
    with policy_context(PROPOSED), pytest.raises(ValueError, match="positive gross"):
        prepare(p, c)


@pytest.mark.parametrize("locked", [False, True])
def test_zero_budget_keeps_contract_but_never_carries_positive_mass(locked):
    p, c = source("HYB_MEDIUM_WET_R3")
    sid = "HYB_MEDIUM_WET_R3_L002"
    p["model"]["shipments"] = [s for s in p["model"]["shipments"] if s["id"] == sid]
    p["model"]["pairs"] = [r for r in p["model"]["pairs"] if r["shipment"] == sid]
    p["model"]["locks"] = (
        [{"shipment": sid, "option": "HYB_MEDIUM_WET_R3_J1"}] if locked else []
    )
    for key in ("road_costs", "multimodal_costs"):
        p[key] = [r for r in p[key] if r["shipment"] == sid]
    for key in ("road_times", "shipment_gross"):
        c["external_checks"][key] = {sid: c["external_checks"][key][sid]}
    c["icd_loading_checks"] = [
        r for r in c["icd_loading_checks"] if r["shipment"] == sid
    ]
    for row in c["external_checks"]["trip_weight_budgets"].values():
        row["available_container_gross_kg"] = 0  # synthetic boundary fixture only
    with policy_context(PROPOSED):
        prepare(p, c)
        result = multiobjective.solve_mode(
            p,
            external_checks=c["external_checks"],
            icd_loading_checks=c["icd_loading_checks"],
            mode="cheapest",
            allow_synthetic=True,
            time_budget_s=45,
        )
    if locked:
        assert result["status"] == "INFEASIBLE" and result["plan"] is None
    else:
        assert result["plan"]["assignments"][0]["option"] == "ROAD"


def test_candidate_overflow_is_versioned_warning_only_in_test_context():
    p, c = source()
    with policy_context(PROPOSED):
        report = gross_report(prepare(p, c))
    assert report["policy_version"] == PROPOSED
    assert report["policy_status"] == "PENDING_TV1_TEST_ONLY"
    assert report["decision"] == "ACCEPTED_WITH_WARNINGS"
    assert report["decision_scope"] == "INPUT_ADMISSION_NOT_PLAN_FEASIBILITY"
    assert len(report["warnings"]) == 3
    assert {w["code"] for w in report["warnings"]} == {"CANDIDATE_GROSS_EXCEEDS_BUDGET"}
    assert effective_policy() == CONSERVATIVE


def test_no_silent_enable_or_unknown_policy(monkeypatch):
    monkeypatch.delenv("GROSS_POLICY_TEST_ENABLED")
    with pytest.raises(ValueError, match="test opt-in"):
        with policy_context(PROPOSED):
            pass
    with pytest.raises(ValueError, match="Unknown"):
        with policy_context("unapproved-value"):
            pass


def test_unknown_solver_validator_implementation_is_blocked(monkeypatch):
    from bargelink_optimizer import gross_admission

    monkeypatch.setattr(gross_admission, "implementation_hashes", lambda: {})
    with pytest.raises(ValueError, match="Unverified"):
        with policy_context(PROPOSED):
            pass


def test_policy_context_does_not_leak_to_legacy_or_other_requests():
    barrier = Barrier(2)

    def changed():
        with policy_context(PROPOSED):
            barrier.wait()
            return effective_policy()

    def legacy():
        barrier.wait()
        return effective_policy()

    with ThreadPoolExecutor(2) as pool:
        a = pool.submit(changed)
        b = pool.submit(legacy)
        assert a.result() == PROPOSED and b.result() == CONSERVATIVE
    assert effective_policy() == CONSERVATIVE


@pytest.mark.parametrize(
    "failure",
    [
        "missing_mass",
        "missing_budget",
        "fractional",
        "negative",
        "missing_lineage",
        "missing_icd",
    ],
)
def test_bad_evidence_still_rejected(failure):
    p, c = source()
    sid = p["model"]["shipments"][0]["id"]
    tid = p["model"]["trips"][0]["id"]
    if failure == "missing_mass":
        c["external_checks"]["shipment_gross"].pop(sid)
    if failure == "missing_budget":
        c["external_checks"]["trip_weight_budgets"].pop(tid)
    if failure == "fractional":
        c["external_checks"]["shipment_gross"][sid]["kg_per_lot"] = 1.5
    if failure == "negative":
        c["external_checks"]["shipment_gross"][sid]["kg_per_lot"] = -1
    if failure == "missing_lineage":
        c["external_checks"]["shipment_gross"][sid].pop("source_ref")
    if failure == "missing_icd":
        c["icd_loading_checks"] = []
    with policy_context(PROPOSED), pytest.raises(ValueError):
        prepare(p, c)


def test_aggregate_overweight_not_accepted_even_when_both_lots_fit():
    p, c = source("HYB_MEDIUM_WET_R3")
    ids = {"HYB_MEDIUM_WET_R3_L002", "HYB_MEDIUM_WET_R3_L011"}
    tid = "HYB_MEDIUM_WET_R3_J1"
    p["model"]["shipments"] = [s for s in p["model"]["shipments"] if s["id"] in ids]
    p["model"]["pairs"] = [p for p in p["model"]["pairs"] if p["shipment"] in ids]
    for key in ("road_costs", "multimodal_costs"):
        p[key] = [r for r in p[key] if r["shipment"] in ids]
    for key in ("road_times", "shipment_gross"):
        c["external_checks"][key] = {s: c["external_checks"][key][s] for s in ids}
    c["icd_loading_checks"] = [
        r for r in c["icd_loading_checks"] if r["shipment"] in ids
    ]
    p["model"]["locks"] = [dict(shipment=s, option=tid) for s in ids]
    G = sum(r["kg_per_lot"] for r in c["external_checks"]["shipment_gross"].values())
    # Synthetic boundary fixture only; original Hybrid budgets remain untouched.
    c["external_checks"]["trip_weight_budgets"][tid].update(
        available_container_gross_kg=G,
        reason="SYNTHETIC_TEST_BOUNDARY_NOT_VESSEL_CAPACITY",
    )

    def solve():
        return multiobjective.solve_mode(
            p,
            external_checks=c["external_checks"],
            icd_loading_checks=c["icd_loading_checks"],
            mode="cheapest",
            allow_synthetic=True,
            time_budget_s=45,
        )

    with policy_context(PROPOSED):
        good = solve()
        assert good["status"] == "OPTIMAL"
        c["external_checks"]["trip_weight_budgets"][tid][
            "available_container_gross_kg"
        ] = G - 1
        assert all(
            r["kg_per_lot"] <= G - 1
            for r in c["external_checks"]["shipment_gross"].values()
        )
        assert solve()["status"] == "INFEASIBLE"
        assert (
            "external gross budget exceeded"
            in validate_plan(prepare(p, c), good["plan"], emission_cap_kgco2e=None)[
                "violations"
            ]
        )
