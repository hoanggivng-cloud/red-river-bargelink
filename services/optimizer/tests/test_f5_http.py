"""HTTP contract tests; approved BASE success invokes the real SCIP solver."""

import hashlib
import threading
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from uuid import uuid4

import rfc8785
from fastapi.testclient import TestClient

from bargelink_optimizer import app as service
from bargelink_optimizer.research_base import load_base

ROOT = service.RESEARCH_ROOT
BASE, EXTERNAL, LOADING, _ = load_base(ROOT)
CLIENT = TestClient(service.app)


def request_body():
    f5 = deepcopy(BASE)
    return {
        "contract_version": "planning-optimizer-http.v1",
        "input_schema_version": "f5-offline.1",
        "request_id": str(uuid4()),
        "plan_id": str(uuid4()),
        "idempotency_key": "test-only-" + str(uuid4()),
        "input_sha256": hashlib.sha256(rfc8785.dumps(f5)).hexdigest(),
        "objective_mode": "cheapest",
        "time_budget_s": 45,
        "provenance": {
            "data_status": "synthetic",
            "approval_status": "APPROVED_RESEARCH_ONLY",
            "scenario_id": "TV1_BASE_CONTROL_APPROVED_20261124",
            "decision_id": "USER_TV1_TV2_BASE_RESEARCH_SIGNOFF_20261124",
            "input_snapshot_sha256": "a" * 64,
            "source_lock_sha256": "b" * 64,
            "precheck_evidence_sha256": "c" * 64,
        },
        "f5_input": f5,
    }


def test_health():
    response = CLIENT.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_real_approved_base_http_solve():
    request = request_body()
    assert request["input_sha256"] == (
        "090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036"
    )
    response = CLIENT.post("/internal/v1/f5/solve", json=request)
    assert response.status_code == 200
    result = response.json()
    assert result["contract_version"] == "planning-optimizer-http.v1"
    assert result["input_schema_version"] == "f5-offline.1"
    for field in ("request_id", "plan_id", "idempotency_key", "input_sha256"):
        assert result[field] == request[field]
    assert result["solve_status"] == "OPTIMAL"
    assert result["termination_reason"] == "OPTIMALITY_PROVEN"
    assert result["metrics"] == {"total_cost_vnd": "152556800", "total_co2e_kg": "3000"}
    assert len(result["assignments"]) == 16
    assert result["solver_version"].startswith("ortools 9.15.6755; SCIP 10.0.0")


def test_rejects_malformed_json_with_contract_error():
    response = CLIENT.post("/internal/v1/f5/solve", content=b"{")
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_ENVELOPE"


def test_digest_uses_jcs_and_stale_or_modified_input_is_rejected():
    request = request_body()
    request["f5_input"] = dict(reversed(list(request["f5_input"].items())))
    request["input_sha256"] = hashlib.sha256(
        rfc8785.dumps(request["f5_input"])
    ).hexdigest()
    valid = CLIENT.post("/internal/v1/f5/solve", json=request)
    assert valid.status_code == 200
    request["f5_input"]["seed"] += 1
    stale = CLIENT.post("/internal/v1/f5/solve", json=request)
    assert stale.status_code == 400
    assert stale.json()["error"]["code"] == "INVALID_F5_INPUT"


def test_rejects_versions_objective_provenance_and_invalid_f5():
    cases = [
        ("contract_version", "future.v9", 400, "INVALID_ENVELOPE"),
        ("input_schema_version", "f5-offline.2", 400, "UNSUPPORTED_SCHEMA_VERSION"),
        ("objective_mode", "green", 422, "UNSUPPORTED_OBJECTIVE"),
    ]
    for field, value, status, code in cases:
        body = request_body()
        body[field] = value
        response = CLIENT.post("/internal/v1/f5/solve", json=body)
        assert response.status_code == status
        assert response.json()["error"]["code"] == code
    body = request_body()
    body["provenance"]["scenario_id"] = "TV1_BASE_REVIEW_20261124"
    response = CLIENT.post("/internal/v1/f5/solve", json=body)
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "PROVENANCE_NOT_ALLOWED"
    body = request_body()
    body["f5_input"]["unexpected"] = True
    body["input_sha256"] = hashlib.sha256(rfc8785.dumps(body["f5_input"])).hexdigest()
    response = CLIENT.post("/internal/v1/f5/solve", json=body)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_F5_INPUT"


def test_rejects_correlation_fields_and_bad_numeric_precision():
    body = request_body()
    body["request_id"] = "not-a-uuid"
    response = CLIENT.post("/internal/v1/f5/solve", json=body)
    assert response.status_code == 400
    body = request_body()
    body["f5_input"]["model"]["beta_bps"] = 1000.5
    body["input_sha256"] = hashlib.sha256(rfc8785.dumps(body["f5_input"])).hexdigest()
    response = CLIENT.post("/internal/v1/f5/solve", json=body)
    assert response.status_code == 400
    assert response.json()["error"]["code"] == "INVALID_F5_INPUT"


def test_infeasible_and_timeout_result_mapping_without_fabricated_success(monkeypatch):
    def result(status):
        return {
            "solve_status": status,
            "solver_version": "TEST_ONLY_STATUS_MAPPING",
            "assignments": [],
            "opened_trip_costs": [],
            "metrics": None,
            "diagnostics": [],
        }

    monkeypatch.setattr(
        service, "solve_plan", lambda *args, **kwargs: result("INFEASIBLE")
    )
    infeasible = CLIENT.post("/internal/v1/f5/solve", json=request_body())
    assert infeasible.status_code == 200
    assert infeasible.json()["solve_status"] == "INFEASIBLE"
    assert infeasible.json()["termination_reason"] == "NO_FEASIBLE_SOLUTION"
    assert infeasible.json()["assignments"] == []
    assert infeasible.json()["metrics"] is None
    monkeypatch.setattr(
        service, "solve_plan", lambda *args, **kwargs: result("TIMEOUT")
    )
    timeout = CLIENT.post("/internal/v1/f5/solve", json=request_body())
    assert timeout.status_code == 200
    assert timeout.json()["solve_status"] == "TIMEOUT"
    assert timeout.json()["termination_reason"] == "TIME_LIMIT"
    assert timeout.json()["assignments"] == [] and timeout.json()["metrics"] is None


def test_admission_is_bounded_and_only_not_admitted_requests_are_retryable(monkeypatch):
    entered, release = threading.Event(), threading.Event()
    original = service.solve_plan

    def blocked(*args, **kwargs):
        entered.set()
        release.wait(timeout=5)
        return original(*args, **kwargs)

    monkeypatch.setattr(service, "solve_plan", blocked)
    with ThreadPoolExecutor(max_workers=1) as pool:
        pending = pool.submit(CLIENT.post, "/internal/v1/f5/solve", json=request_body())
        assert entered.wait(timeout=5)
        rejected = CLIENT.post("/internal/v1/f5/solve", json=request_body())
        assert rejected.status_code == 503
        assert rejected.headers["retry-after"] == "1"
        assert rejected.json()["error"]["retryable"] is True
        release.set()
        assert pending.result(timeout=10).status_code == 200
    monkeypatch.setattr(
        service,
        "solve_plan",
        lambda *args, **kwargs: (_ for _ in ()).throw(RuntimeError()),
    )
    failed = CLIENT.post("/internal/v1/f5/solve", json=request_body())
    assert failed.status_code == 500
    assert failed.json()["error"]["retryable"] is False
    assert "Traceback" not in failed.text


def test_repeated_request_is_stateless_and_recomputes():
    request = request_body()
    first = CLIENT.post("/internal/v1/f5/solve", json=request)
    second = CLIENT.post("/internal/v1/f5/solve", json=request)
    assert first.status_code == second.status_code == 200
    assert first.json()["request_id"] == second.json()["request_id"]
    assert first.json()["metrics"] == second.json()["metrics"]
