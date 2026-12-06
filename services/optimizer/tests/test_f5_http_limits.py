"""PROPOSED F5 HTTP resource limits (TV1-06H); NOT yet confirmed by TV5.

Proposal: body > 4 MiB -> 400 INVALID_ENVELOPE; > 120 shipments or > 50 trips ->
422 UNSUPPORTED_F5_FEATURE; concurrent solves default 1 (already main behaviour,
503 OPTIMIZER_UNAVAILABLE + Retry-After). There is no HTTP 413: the Backend adapter's
status/code table does not allow it. If TV5 changes the mapping, only the constants
and these tests change; every pre-existing test_f5_http.py case stays untouched.
"""

import hashlib
import json
from uuid import uuid4

import pytest
import rfc8785
from fastapi.testclient import TestClient

from bargelink_optimizer import app as service

CLIENT = TestClient(service.app)
ROUTE = "/internal/v1/f5/solve"


def envelope(f5_input):
    return {
        "contract_version": "planning-optimizer-http.v1",
        "input_schema_version": "f5-offline.1",
        "request_id": str(uuid4()),
        "plan_id": str(uuid4()),
        "idempotency_key": "limits-" + str(uuid4()),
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


def sized(shipments, trips):
    return envelope({"model": {"shipments": [{}] * shipments, "trips": [{}] * trips}})


def test_proposed_defaults_are_the_values_sent_to_tv5():
    assert service.MAX_BODY_BYTES == 4 * 1024 * 1024
    assert service.MAX_SHIPMENTS == 120
    assert service.MAX_TRIPS == 50
    assert service.MAX_CONCURRENT_SOLVES == 1


def test_body_over_limit_is_400_invalid_envelope_not_413():
    body = json.dumps({"padding": "x" * (service.MAX_BODY_BYTES + 1)}).encode()
    response = CLIENT.post(ROUTE, content=body)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_ENVELOPE"
    assert response.json()["contract_version"] == "planning-optimizer-http.v1"
    assert response.json()["error"]["retryable"] is False


def test_chunked_body_over_limit_is_stopped_without_content_length(monkeypatch):
    monkeypatch.setattr(service, "MAX_BODY_BYTES", 1000)

    def chunks():
        for _ in range(50):
            yield b"x" * 100

    response = CLIENT.post(ROUTE, content=chunks())
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_ENVELOPE"


def test_body_exactly_at_limit_is_not_rejected_by_the_size_guard(monkeypatch):
    raw = json.dumps(sized(1, 1)).encode()
    monkeypatch.setattr(service, "MAX_BODY_BYTES", len(raw))
    response = CLIENT.post(ROUTE, content=raw)
    # Passes the size guard; rejected later (pinned BASE), never as a size error.
    assert "size limit" not in json.dumps(response.json())
    monkeypatch.setattr(service, "MAX_BODY_BYTES", len(raw) - 1)
    assert CLIENT.post(ROUTE, content=raw).status_code == 400


@pytest.mark.parametrize(
    "shipments,trips,key",
    [(121, 2, "shipments"), (16, 51, "trips")],
)
def test_oversized_instance_is_422_unsupported_f5_feature(shipments, trips, key):
    response = CLIENT.post(ROUTE, json=sized(shipments, trips))
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "UNSUPPORTED_F5_FEATURE"
    assert key in error["message"] and error["retryable"] is False


def test_instance_at_the_cap_passes_the_size_guard():
    response = CLIENT.post(ROUTE, json=sized(120, 50))
    assert "exceeds the supported size" not in json.dumps(response.json())


def test_size_check_never_starts_the_solver(monkeypatch):
    def forbidden(*args, **kwargs):
        raise AssertionError("solver must not run for an oversized request")

    monkeypatch.setattr(service, "solve_plan", forbidden)
    assert CLIENT.post(ROUTE, json=sized(500, 2)).status_code == 422


def test_limits_can_be_tuned_by_environment_only_with_positive_integers():
    assert service._positive_env("F5_NOT_SET_ANYWHERE", 7) == 7
    for bad in ("0", "-3", "abc", "1.5", ""):
        import os

        os.environ["F5_LIMIT_TEST"] = bad
        try:
            with pytest.raises(RuntimeError):
                service._positive_env("F5_LIMIT_TEST", 7)
        finally:
            del os.environ["F5_LIMIT_TEST"]
