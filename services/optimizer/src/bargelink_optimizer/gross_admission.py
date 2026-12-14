"""Test-only TLC admission, preserving conservative defaults and the solver."""

import hashlib
import os
from contextlib import contextmanager
from contextvars import ContextVar
from functools import wraps
from pathlib import Path

CONSERVATIVE = "gross-candidates.v1"
PROPOSED = "gross-allocation.v1"
_effective = ContextVar("gross_admission_policy", default=CONSERVATIVE)
EXPECTED = {
    "milp.py": "7fac2725919fac7821193ce9baf13e51a8ea79ffa90afdb1fadc68086e9467cb",
    "validator.py": "685ae512a2bf5b57f087fd351968bbb45b1df6a6f61a7b19336a335e78ae2107",
}


def implementation_hashes():
    return {
        name: hashlib.sha256(Path(__file__).with_name(name).read_bytes()).hexdigest()
        for name in EXPECTED
    }


def effective_policy():
    return _effective.get()


@contextmanager
def policy_context(version):
    if version not in (CONSERVATIVE, PROPOSED):
        raise ValueError("Unknown gross admission policy")
    if version == PROPOSED:
        if os.environ.get("GROSS_POLICY_TEST_ENABLED") != "true":
            raise ValueError("Proposed gross policy requires explicit test opt-in")
        if implementation_hashes() != EXPECTED:
            raise ValueError("Unverified gross solver/validator implementation")
    token = _effective.set(version)
    try:
        yield
    finally:
        _effective.reset(token)


def research_policy(function):
    """Only research solves can opt in. BASE HTTP v1/v2 keep default policy."""

    @wraps(function)
    def invoke(*args, **kwargs):
        request = args[1] if len(args) > 1 else kwargs.get("request")
        configured = os.environ.get("GROSS_ADMISSION_TEST_POLICY", CONSERVATIVE)
        if configured not in (CONSERVATIVE, PROPOSED):
            raise ValueError("Unknown gross admission policy")
        tlc = (
            getattr(request, "cost_model_id", None)
            == "tlc-alignment-experimental-v1-2026-12-14"
        )
        version = configured if tlc else CONSERVATIVE
        with policy_context(version):
            return function(*args, **kwargs)

    return invoke


def gross_report(problem):
    warnings = []
    oversized_pairs = []
    pairs = {(p["shipment"], p["trip"]): p for p in problem.model["pairs"]}
    for trip in problem.model["trips"]:
        budget = problem.external["trip_weight_budgets"][trip["id"]][
            "available_container_gross_kg"
        ]
        eligible = [
            s
            for s in problem.model["shipments"]
            if problem.eligible(s, trip, pairs[s["id"], trip["id"]])
        ]
        total = sum(
            problem.external["shipment_gross"][s["id"]]["kg_per_lot"] for s in eligible
        )
        if total > budget:
            warnings.append(
                dict(
                    code="CANDIDATE_GROSS_EXCEEDS_BUDGET",
                    trip_id=trip["id"],
                    candidate_gross_kg=total if total <= 2**53 - 1 else str(total),
                    budget_kg=budget,
                    meaning="Candidate sum is not an assigned vessel load",
                )
            )
        for shipment in eligible:
            weight = problem.external["shipment_gross"][shipment["id"]]["kg_per_lot"]
            if weight > budget:
                oversized_pairs.append(
                    dict(
                        shipment_id=shipment["id"],
                        trip_id=trip["id"],
                        gross_kg=weight,
                        budget_kg=budget,
                    )
                )
    version = effective_policy()
    return dict(
        policy_version=version,
        policy_status="PENDING_TV1_TEST_ONLY"
        if version == PROPOSED
        else "UNCHANGED_EXISTING_POLICY",
        decision="ACCEPTED_WITH_WARNINGS" if warnings else "ACCEPTED",
        decision_scope="INPUT_ADMISSION_NOT_PLAN_FEASIBILITY",
        warning_scope="selected_input_candidates",
        warnings=warnings,
        individually_overweight_pairs=oversized_pairs,
        enforcement="UNCHANGED_MILP_GROSS_ROW_AND_INDEPENDENT_VALIDATOR",
        implementation_sha256=implementation_hashes(),
    )


def enforce(problem):
    if effective_policy() == PROPOSED:
        for shipment in problem.model["shipments"]:
            if (
                shipment["n20"] + shipment["n40"] > 0
                and problem.external["shipment_gross"][shipment["id"]]["kg_per_lot"]
                == 0
            ):
                raise ValueError(
                    "TLC nonempty shipment requires strictly positive gross"
                )
    report = gross_report(problem)
    if report["policy_version"] == CONSERVATIVE and report["warnings"]:
        raise ValueError("conservative gross precheck failed")
    # PROPOSED does not disable any data check or change eligibility/capacity.
    # Overweight pairs get x=0 from the unchanged binary MILP gross constraint;
    # conflicting locks are infeasible, never silently rerouted.
    return report
