"""F5 route POST /internal/v1/f5/solve through the real FastAPI app.

Real SCIP is used wherever the outcome is reproducible. Tests marked
"fault-injection" replace only the solver callable (via F5Runtime.solver) to
force states SCIP will not produce on demand: TIMEOUT, ERROR, bad validator,
and blocked solves for overload/concurrency.
"""

import asyncio
import copy
import json
import threading
import time
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

from bargelink_optimizer.app import app
from bargelink_optimizer.f5_http_adapter import (
    HTTP_CONTRACT,
    RESPONSE_KEYS,
    AdapterLimits,
    AdapterPolicy,
    jcs_sha256,
)
from bargelink_optimizer.f5_http_api import (
    MAX_ECHO_LEN,
    PREFIX_SCAN_BYTES,
    ROUTE,
    F5Runtime,
    SolveGate,
    _prefix_correlation,
    get_runtime,
    runtime_from_env,
)
from bargelink_optimizer.f5_models import F5Input
from bargelink_optimizer.milp import solve_plan

SERVICE = Path(__file__).resolve().parents[1]
ROOT = SERVICE.parents[1]
BASE_PATH = (
    ROOT / "data/research/research-dataset-v1-2026-11-24/runs/"
    "base-control-approved-v1-2026-11-24/f5_input.json"
)
HEADERS = {"Content-Type": "application/json", "Accept": "application/json"}


def load_base() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(BASE_PATH.read_text(encoding="utf-8"))
    return data


def envelope(f5_input: dict[str, Any], **override: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "contract_version": HTTP_CONTRACT,
        "input_schema_version": "f5-offline.1",
        "request_id": "11111111-1111-4111-8111-111111111111",
        "plan_id": "22222222-2222-4222-8222-222222222222",
        "idempotency_key": "plan-22222222-attempt-1",
        "input_sha256": jcs_sha256(f5_input),
        "objective_mode": "cheapest",
        "time_budget_s": 45,
        "provenance": {
            "data_status": "synthetic",
            "approval_status": "APPROVED_RESEARCH_ONLY",
            "scenario_id": f5_input["scenario_id"],
            "decision_id": "TEST_DECISION",
            "input_snapshot_sha256": "a" * 64,
            "source_lock_sha256": "b" * 64,
            "precheck_evidence_sha256": "c" * 64,
        },
        "f5_input": f5_input,
    }
    body.update(override)
    return body


def post(client: TestClient, body: Any, **kwargs: Any) -> httpx.Response:
    return client.post(ROUTE, content=json.dumps(body), headers=HEADERS, **kwargs)


def install(**kwargs: Any) -> F5Runtime:
    kwargs.setdefault("policy", AdapterPolicy(allow_synthetic=True))
    runtime = F5Runtime(**kwargs)
    app.dependency_overrides[get_runtime] = lambda: runtime
    return runtime


@pytest.fixture(autouse=True)
def _clean_overrides() -> Iterator[None]:
    app.dependency_overrides.pop(get_runtime, None)
    app.state.f5_runtime = None
    yield
    app.dependency_overrides.pop(get_runtime, None)
    app.state.f5_runtime = None


@pytest.fixture
def client() -> TestClient:
    install()
    return TestClient(app)


def err(response: httpx.Response) -> dict[str, Any]:
    error: dict[str, Any] = response.json()["error"]
    return error


# ------------------------------------------------------------- happy path


def test_base_over_http_is_optimal_with_13_keys_and_approved_numbers(
    client: TestClient,
) -> None:
    response = post(client, envelope(load_base()))
    assert response.status_code == 200
    assert response.headers["content-type"] == "application/json"
    body = response.json()
    assert tuple(body) == RESPONSE_KEYS and len(body) == 13
    assert body["solve_status"] == "OPTIMAL"
    assert body["termination_reason"] == "OPTIMALITY_PROVEN"
    assert body["metrics"]["total_cost_vnd"] == "152556800"
    assert body["metrics"]["total_co2e_kg"] == "3000"
    assert len(body["assignments"]) == 16
    for key in ("request_id", "plan_id", "idempotency_key", "input_sha256"):
        assert body[key] == envelope(load_base())[key]


def test_http_body_equals_direct_adapter_result(client: TestClient) -> None:
    from bargelink_optimizer.f5_http_adapter import AdapterPolicy, handle_solve

    direct = handle_solve(
        envelope(load_base()), policy=AdapterPolicy(allow_synthetic=True)
    )
    over_http = post(client, envelope(load_base())).json()
    for key in ("solver_version", "diagnostics"):
        assert over_http[key] == direct.body[key]
    assert over_http["assignments"] == direct.body["assignments"]
    assert over_http["metrics"] == direct.body["metrics"]


def test_accept_wildcard_and_charset_are_allowed(client: TestClient) -> None:
    headers = {
        "Content-Type": "application/json; charset=utf-8",
        "Accept": "*/*",
    }
    body = envelope(load_base())
    body["objective_mode"] = "balanced"
    response = client.post(ROUTE, content=json.dumps(body), headers=headers)
    assert response.status_code == 422  # reached the adapter


# --------------------------------------------------------- request checks


def test_wrong_content_type(client: TestClient) -> None:
    response = client.post(
        ROUTE,
        content=json.dumps(envelope(load_base())),
        headers={"Content-Type": "text/plain", "Accept": "application/json"},
    )
    assert response.status_code == 400
    assert err(response)["code"] == "INVALID_ENVELOPE"
    assert err(response)["retryable"] is False


def test_missing_content_type_and_accept(client: TestClient) -> None:
    raw = json.dumps(envelope(load_base()))
    no_ct = client.post(ROUTE, content=raw, headers={"Accept": "application/json"})
    assert no_ct.status_code == 400
    no_accept = client.post(
        ROUTE,
        content=raw,
        headers={"Content-Type": "application/json", "Accept": "text/html"},
    )
    assert no_accept.status_code == 400


def test_malformed_json(client: TestClient) -> None:
    response = client.post(ROUTE, content=b'{"contract_version": ', headers=HEADERS)
    assert response.status_code == 400
    assert err(response)["code"] == "INVALID_ENVELOPE"
    assert response.json()["request_id"] is None
    assert set(response.json()) == {
        "contract_version",
        "request_id",
        "plan_id",
        "idempotency_key",
        "input_schema_version",
        "input_sha256",
        "error",
    }


def test_invalid_utf8_and_duplicate_keys(client: TestClient) -> None:
    assert client.post(ROUTE, content=b"\xff\xfe{}", headers=HEADERS).status_code == 400
    dup = b'{"a": 1, "a": 2}'
    assert client.post(ROUTE, content=dup, headers=HEADERS).status_code == 400


def test_non_object_body(client: TestClient) -> None:
    assert client.post(ROUTE, content=b"[]", headers=HEADERS).status_code == 400


def test_wrong_contract_version(client: TestClient) -> None:
    response = post(client, envelope(load_base(), contract_version="other.v9"))
    assert response.status_code == 400
    assert err(response)["code"] == "UNSUPPORTED_SCHEMA_VERSION"


def test_wrong_input_schema_version(client: TestClient) -> None:
    response = post(client, envelope(load_base(), input_schema_version="f5-offline.9"))
    assert response.status_code == 400
    assert err(response)["code"] == "UNSUPPORTED_SCHEMA_VERSION"


def test_invalid_f5_schema(client: TestClient) -> None:
    raw = load_base()
    raw["seed"] = 1.5
    response = post(client, envelope(raw))
    assert response.status_code == 400
    assert err(response)["code"] == "INVALID_F5_INPUT"


def test_wrong_jcs_hash(client: TestClient) -> None:
    response = post(client, envelope(load_base(), input_sha256="0" * 64))
    assert response.status_code == 400
    assert err(response)["code"] == "INVALID_ENVELOPE"
    assert response.json()["input_sha256"] == "0" * 64


def test_missing_required_field(client: TestClient) -> None:
    body = envelope(load_base())
    del body["idempotency_key"]
    response = post(client, body)
    assert response.status_code == 400
    assert err(response)["code"] == "INVALID_ENVELOPE"


def test_unknown_envelope_field(client: TestClient) -> None:
    response = post(client, envelope(load_base(), extra=1))
    assert response.status_code == 400


@pytest.mark.parametrize("mode", ["balanced", "greenest"])
def test_unsupported_objective(client: TestClient, mode: str) -> None:
    response = post(client, envelope(load_base(), objective_mode=mode))
    assert response.status_code == 422
    assert err(response)["code"] == "UNSUPPORTED_OBJECTIVE"


def test_capacity_47_is_d12_unsupported(client: TestClient) -> None:
    raw = load_base()
    raw["model"]["trips"][0]["capacity_teu"] = 47
    response = post(client, envelope(raw))
    assert response.status_code == 422
    assert err(response)["code"] == "UNSUPPORTED_F5_FEATURE"
    assert "D12" in json.dumps(response.json())


def test_input_over_shipment_limit() -> None:
    install(policy=AdapterPolicy(allow_synthetic=True, limits=AdapterLimits(2, 50)))
    response = post(TestClient(app), envelope(load_base()))
    assert response.status_code == 422
    assert err(response)["code"] == "UNSUPPORTED_F5_FEATURE"


def test_input_over_trip_limit() -> None:
    install(policy=AdapterPolicy(allow_synthetic=True, limits=AdapterLimits(120, 1)))
    assert post(TestClient(app), envelope(load_base())).status_code == 422


# -------------------------------------------------------- synthetic guard


def test_synthetic_blocked_without_server_switch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("OPTIMIZER_ALLOW_SYNTHETIC", raising=False)
    install(policy=AdapterPolicy())  # allow_synthetic=None -> reads the env
    response = post(TestClient(app), envelope(load_base()))
    assert response.status_code == 422
    assert err(response)["code"] == "PROVENANCE_NOT_ALLOWED"


def test_synthetic_allowed_by_env_switch(monkeypatch: pytest.MonkeyPatch) -> None:
    install(policy=AdapterPolicy())
    monkeypatch.setenv("OPTIMIZER_ALLOW_SYNTHETIC", "true")
    assert post(TestClient(app), envelope(load_base())).status_code == 200
    monkeypatch.setenv("OPTIMIZER_ALLOW_SYNTHETIC", "TRUE")
    blocked = post(TestClient(app), envelope(load_base()))
    assert blocked.status_code == 422


def test_provenance_mismatch_blocked_even_when_enabled(client: TestClient) -> None:
    body = envelope(load_base())
    body["provenance"]["approval_status"] = "DRAFT"
    response = post(client, body)
    assert response.status_code == 422
    assert err(response)["code"] == "PROVENANCE_NOT_ALLOWED"


# ------------------------------------------------ solver outcome mapping


def test_infeasible_over_http_with_real_solver(client: TestClient) -> None:
    raw = load_base()
    raw["model"]["emission_cap_kgco2e"] = 0
    response = post(client, envelope(raw))
    assert response.status_code == 200
    body = response.json()
    assert body["solve_status"] == "INFEASIBLE"
    assert body["termination_reason"] == "NO_FEASIBLE_SOLUTION"
    assert body["assignments"] == [] and body["metrics"] is None


def real_then(patch: Callable[[dict[str, Any]], None]) -> Callable[..., Any]:
    def solver(inp: F5Input, *, time_limit_ms: int) -> dict[str, Any]:
        result = copy.deepcopy(solve_plan(inp, time_limit_ms=time_limit_ms))
        patch(result)
        return result

    return solver


def test_timeout_fault_injection() -> None:
    """fault-injection: SCIP is forced to report TIMEOUT without incumbent."""
    install(
        solver=real_then(
            lambda r: r.update(solve_status="TIMEOUT", plan=None, cost_breakdown=[])
        )
    )
    response = post(TestClient(app), envelope(load_base()))
    assert response.status_code == 200
    body = response.json()
    assert (body["solve_status"], body["termination_reason"]) == (
        "TIMEOUT",
        "TIME_LIMIT",
    )
    assert body["assignments"] == [] and body["metrics"] is None


def test_solver_exception_fault_injection() -> None:
    """fault-injection: solver raises; no stack trace or message leaks."""

    def boom(inp: F5Input, *, time_limit_ms: int) -> dict[str, Any]:
        raise RuntimeError("SECRET C:\\private\\path")

    install(solver=boom)
    response = post(TestClient(app), envelope(load_base()))
    assert response.status_code == 500
    assert err(response)["code"] == "SOLVER_INTERNAL_ERROR"
    assert err(response)["retryable"] is False
    assert "SECRET" not in response.text and "Traceback" not in response.text


def test_solver_error_status_fault_injection() -> None:
    install(solver=real_then(lambda r: r.update(solve_status="ERROR", plan=None)))
    assert post(TestClient(app), envelope(load_base())).status_code == 500


def test_validator_failure_fault_injection() -> None:
    def patch(result: dict[str, Any]) -> None:
        result["validator"]["valid"] = False
        result["validator"]["violations"] = ["R2"]

    install(solver=real_then(patch))
    response = post(TestClient(app), envelope(load_base()))
    assert response.status_code == 500
    assert "assignments" not in response.json()


def test_tampered_total_fault_injection() -> None:
    def patch(result: dict[str, Any]) -> None:
        result["plan"]["expected_cost_vnd"] = "152556801"

    install(solver=real_then(patch))
    assert post(TestClient(app), envelope(load_base())).status_code == 500


# --------------------------------------------------------- body size limit


def test_body_over_limit_by_content_length_is_rejected_before_parsing() -> None:
    called: list[int] = []

    def spy(inp: F5Input, *, time_limit_ms: int) -> dict[str, Any]:
        called.append(1)
        raise AssertionError("solver must not run")

    install(max_body_bytes=1000, solver=spy)
    response = post(TestClient(app), envelope(load_base()))
    assert response.status_code == 400
    assert err(response)["code"] == "INVALID_ENVELOPE"
    assert "too large" in json.dumps(err(response)["details"])
    assert called == []


def test_chunked_body_over_limit_is_rejected_without_content_length() -> None:
    install(max_body_bytes=1000)
    raw = json.dumps(envelope(load_base())).encode()

    def chunks() -> Iterator[bytes]:
        for i in range(0, len(raw), 500):
            yield raw[i : i + 500]

    response = TestClient(app).post(ROUTE, content=chunks(), headers=HEADERS)
    assert response.status_code == 400
    assert "too large" in json.dumps(err(response)["details"])


def test_body_at_limit_is_accepted() -> None:
    raw = json.dumps(envelope(load_base())).encode()
    install(max_body_bytes=len(raw))
    response = TestClient(app).post(ROUTE, content=raw, headers=HEADERS)
    assert response.status_code == 200


# ------------------------------------------ concurrency and overload (async)


class BlockingSolver:
    """fault-injection: holds the worker thread until released."""

    def __init__(self) -> None:
        self.started = threading.Semaphore(0)
        self.release = threading.Event()

    def __call__(self, inp: F5Input, *, time_limit_ms: int) -> dict[str, Any]:
        self.started.release()
        assert self.release.wait(timeout=30)
        return solve_plan(inp, time_limit_ms=time_limit_ms)


async def _async_post(client: httpx.AsyncClient, body: Any) -> httpx.Response:
    return await client.post(ROUTE, content=json.dumps(body), headers=HEADERS)


def _async_client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    )


def test_concurrent_real_solves_all_succeed_and_agree() -> None:
    runtime = install(gate=SolveGate(3))

    async def main() -> list[httpx.Response]:
        async with _async_client() as http:
            return list(
                await asyncio.gather(
                    *(_async_post(http, envelope(load_base())) for _ in range(3))
                )
            )

    responses = asyncio.run(main())
    assert [r.status_code for r in responses] == [200, 200, 200]
    totals = {r.json()["metrics"]["total_cost_vnd"] for r in responses}
    assert totals == {"152556800"}
    assert runtime.gate.active == 0


def test_overload_rejects_extra_request_with_retryable_429() -> None:
    solver = BlockingSolver()
    runtime = install(solver=solver, gate=SolveGate(1))

    async def main() -> tuple[httpx.Response, httpx.Response]:
        async with _async_client() as http:
            first = asyncio.create_task(_async_post(http, envelope(load_base())))
            while not solver.started.acquire(blocking=False):
                await asyncio.sleep(0.01)
            busy = await _async_post(http, envelope(load_base()))
            solver.release.set()
            return await first, busy

    first, busy = asyncio.run(main())
    assert busy.status_code == 429
    assert err(busy)["code"] == "OPTIMIZER_BUSY"
    assert err(busy)["retryable"] is True
    assert busy.headers["retry-after"] == "5"
    assert first.status_code == 200
    assert runtime.gate.active == 0  # slot released after completion


def test_slot_is_released_after_failure_and_next_request_is_served() -> None:
    def boom(inp: F5Input, *, time_limit_ms: int) -> dict[str, Any]:
        raise RuntimeError("x")

    runtime = install(solver=boom, gate=SolveGate(1))
    client = TestClient(app)
    assert post(client, envelope(load_base())).status_code == 500
    assert runtime.gate.active == 0
    runtime.solver = None
    assert post(client, envelope(load_base())).status_code == 200


def test_solve_does_not_block_the_event_loop() -> None:
    def slow(inp: F5Input, *, time_limit_ms: int) -> dict[str, Any]:
        time.sleep(1.0)
        return solve_plan(inp, time_limit_ms=time_limit_ms)

    install(solver=slow)

    async def main() -> float:
        async with _async_client() as http:
            task = asyncio.create_task(_async_post(http, envelope(load_base())))
            await asyncio.sleep(0.2)
            started = time.perf_counter()
            health = await http.get("/health")
            elapsed = time.perf_counter() - started
            assert health.status_code == 200
            assert (await task).status_code == 200
            return elapsed

    assert asyncio.run(main()) < 0.5


# --------------------------------------------------------------- config


def test_runtime_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPTIMIZER_F5_MAX_BODY_BYTES", "2048")
    monkeypatch.setenv("OPTIMIZER_F5_MAX_CONCURRENT_SOLVES", "4")
    monkeypatch.setenv("OPTIMIZER_F5_MAX_SHIPMENTS", "10")
    monkeypatch.setenv("OPTIMIZER_F5_MAX_TRIPS", "5")
    runtime = runtime_from_env()
    assert runtime.max_body_bytes == 2048
    assert runtime.gate.max_concurrent == 4
    assert runtime.policy.limits == AdapterLimits(10, 5)


@pytest.mark.parametrize("value", ["0", "-1", "abc", ""])
def test_invalid_runtime_env_is_rejected(
    monkeypatch: pytest.MonkeyPatch, value: str
) -> None:
    monkeypatch.setenv("OPTIMIZER_F5_MAX_CONCURRENT_SOLVES", value)
    with pytest.raises(ValueError):
        runtime_from_env()


# ------------------------------------------------------------ regression


def test_health_and_f4_untouched(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok"}
    routes = set(app.openapi()["paths"])
    assert {"/health", "/v1/breakeven", ROUTE} <= routes
    bad = client.post("/v1/breakeven", content=b"{}", headers=HEADERS)
    assert bad.status_code == 422 and bad.json()["status"] == "ERROR"


# ------------------------------- TV1-06D: 429 echoes correlation (Backend check)

CORRELATION = (
    "request_id",
    "plan_id",
    "idempotency_key",
    "input_sha256",
    "input_schema_version",
)


def _saturate_then(
    third: Any, *, runtime_kwargs: dict[str, Any] | None = None
) -> tuple[httpx.Response, httpx.Response, httpx.Response, F5Runtime]:
    """Two blocked real solves fill both slots; `third` is sent while saturated.

    fault-injection: only the blocking wrapper around the real solver.
    """
    solver = BlockingSolver()
    runtime = install(solver=solver, gate=SolveGate(2), **(runtime_kwargs or {}))

    async def main() -> tuple[httpx.Response, httpx.Response, httpx.Response]:
        async with _async_client() as http:
            a = asyncio.create_task(_async_post(http, envelope(load_base())))
            b = asyncio.create_task(_async_post(http, envelope(load_base())))
            for _ in range(2):
                while not solver.started.acquire(blocking=False):
                    await asyncio.sleep(0.01)
            busy = await third(http)
            solver.release.set()
            return await a, await b, busy

    a, b, busy = asyncio.run(main())
    return a, b, busy, runtime


def test_429_echoes_request_correlation_fields() -> None:
    body = envelope(
        load_base(),
        request_id="33333333-3333-4333-8333-333333333333",
        idempotency_key="plan-retry-attempt-2",
    )
    a, b, busy, runtime = _saturate_then(lambda http: _async_post(http, body))
    assert (a.status_code, b.status_code) == (200, 200)
    assert busy.status_code == 429
    data = busy.json()
    assert err(busy)["code"] == "OPTIMIZER_BUSY"
    assert err(busy)["retryable"] is True and busy.headers["retry-after"] == "5"
    for key in CORRELATION:
        assert data[key] == body[key], key  # what the Backend adapter compares
    assert data["input_schema_version"] == "f5-offline.1"
    assert "f5_input" not in json.dumps(data)  # request content is not reflected
    assert runtime.gate.active == 0 and runtime.busy_parse_gate.active == 0


def test_429_does_not_run_solver_or_take_a_slot() -> None:
    started: list[int] = []
    solver = BlockingSolver()
    orig = solver.__call__

    def counting(inp: F5Input, *, time_limit_ms: int) -> dict[str, Any]:
        started.append(1)
        return orig(inp, time_limit_ms=time_limit_ms)

    runtime = install(solver=counting, gate=SolveGate(1))

    async def main() -> list[httpx.Response]:
        async with _async_client() as http:
            first = asyncio.create_task(_async_post(http, envelope(load_base())))
            while not started:
                await asyncio.sleep(0.01)
            busy = [await _async_post(http, envelope(load_base())) for _ in range(5)]
            assert runtime.gate.active == 1  # rejections took no slot
            solver.release.set()
            await first
            return busy

    busy = asyncio.run(main())
    assert [r.status_code for r in busy] == [429] * 5
    assert len(started) == 1  # solver ran only for the accepted request
    assert runtime.gate.active == 0


def test_server_recovers_after_overload() -> None:
    a, b, busy, runtime = _saturate_then(
        lambda http: _async_post(http, envelope(load_base()))
    )
    assert busy.status_code == 429
    runtime.solver = None
    again = post(TestClient(app), envelope(load_base()))
    assert again.status_code == 200 and again.json()["solve_status"] == "OPTIMAL"


@pytest.mark.parametrize(
    "raw",
    [b'{"request_id": ', b"[]", b"\xff\xfe", b'{"a":1,"a":2}', b'{"request_id": 5}'],
)
def test_429_with_malformed_body_is_still_429_with_null_echo(raw: bytes) -> None:
    async def third(http: httpx.AsyncClient) -> httpx.Response:
        return await http.post(ROUTE, content=raw, headers=HEADERS)

    _, _, busy, runtime = _saturate_then(third)
    assert busy.status_code == 429  # never a 500
    assert err(busy)["code"] == "OPTIMIZER_BUSY"
    assert all(busy.json()[k] is None for k in CORRELATION)
    assert runtime.busy_parse_gate.active == 0


def test_429_echo_ignores_overlong_or_non_string_fields() -> None:
    body = envelope(load_base(), idempotency_key="k" * 300, plan_id=7)
    _, _, busy, _ = _saturate_then(lambda http: _async_post(http, body))
    data = busy.json()
    assert busy.status_code == 429
    assert data["idempotency_key"] is None and data["plan_id"] is None
    assert data["request_id"] == body["request_id"]


# ----------------------------- TV1-06E: echo must not depend on spare parse capacity


def test_429_echo_survives_a_full_busy_parse_gate_for_backend_shaped_requests() -> None:
    """TV1-06D left this as null echo; the bounded prefix scan now covers it."""
    body = envelope(load_base(), request_id="44444444-4444-4444-8444-444444444444")
    _, _, busy, runtime = _saturate_then(
        lambda http: _async_post(http, body),
        runtime_kwargs={"busy_parse_gate": SolveGate(0)},  # no full parse possible
    )
    assert busy.status_code == 429 and err(busy)["retryable"] is True
    for key in CORRELATION:
        assert busy.json()[key] == body[key], key
    assert runtime.gate.active == 0 and runtime.busy_parse_gate.active == 0


def test_429_residual_null_echo_when_ids_beyond_prefix_and_gate_full() -> None:
    """Known residual (documented): correlation not within the first
    PREFIX_SCAN_BYTES and no spare full-parse capacity => still 429, null echo.
    The real Backend never produces this layout (ids precede f5_input)."""
    body = envelope(load_base())
    padded = {"pad": "x" * (PREFIX_SCAN_BYTES + 10), **body}

    async def third(http: httpx.AsyncClient) -> httpx.Response:
        return await http.post(ROUTE, content=json.dumps(padded), headers=HEADERS)

    _, _, busy, _ = _saturate_then(
        third, runtime_kwargs={"busy_parse_gate": SolveGate(0)}
    )
    assert busy.status_code == 429 and err(busy)["retryable"] is True
    assert all(busy.json()[k] is None for k in CORRELATION)


def test_429_reordered_keys_fall_back_to_the_strict_parse_when_gate_allows() -> None:
    body = envelope(load_base())
    padded = {"pad": "x" * (PREFIX_SCAN_BYTES + 10), **body}

    async def third(http: httpx.AsyncClient) -> httpx.Response:
        return await http.post(ROUTE, content=json.dumps(padded), headers=HEADERS)

    _, _, busy, _ = _saturate_then(third)  # default busy_parse_gate has capacity
    for key in CORRELATION:
        assert busy.json()[key] == body[key], key


def test_flood_of_valid_429s_all_echo_correlation() -> None:
    """TV1-06E repro: 60 concurrent valid requests while both slots are busy.
    Before the fix 52/60 came back with null echo (busy_parse_gate=4)."""
    bodies = [
        envelope(load_base(), request_id=f"55555555-5555-4555-8555-{i:012d}")
        for i in range(60)
    ]

    async def flood(http: httpx.AsyncClient) -> list[httpx.Response]:
        return list(await asyncio.gather(*(_async_post(http, b) for b in bodies)))

    solver = BlockingSolver()
    runtime = install(solver=solver, gate=SolveGate(2))

    async def main() -> tuple[list[httpx.Response], list[httpx.Response]]:
        async with _async_client() as http:
            a = asyncio.create_task(_async_post(http, envelope(load_base())))
            b = asyncio.create_task(_async_post(http, envelope(load_base())))
            for _ in range(2):
                while not solver.started.acquire(blocking=False):
                    await asyncio.sleep(0.01)
            busy = await flood(http)
            solver.release.set()
            return busy, [await a, await b]

    busy, accepted = asyncio.run(main())
    assert [r.status_code for r in accepted] == [200, 200]
    assert {r.status_code for r in busy} == {429}
    for response, body in zip(busy, bodies, strict=True):
        for key in CORRELATION:
            assert response.json()[key] == body[key], key
    assert runtime.gate.active == 0 and runtime.busy_parse_gate.active == 0


def test_client_disconnect_during_upload_is_quiet_and_takes_no_slot(
    caplog: pytest.LogCaptureFixture,
) -> None:
    runtime = install(gate=SolveGate(1))
    sent: list[dict[str, Any]] = []

    async def receive() -> dict[str, Any]:
        return {"type": "http.disconnect"}

    async def send(message: dict[str, Any]) -> None:
        sent.append(message)

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": ROUTE,
        "raw_path": ROUTE.encode(),
        "query_string": b"",
        "headers": [(b"content-type", b"application/json"), (b"accept", b"*/*")],
        "client": ("127.0.0.1", 1),
        "server": ("test", 80),
    }
    with caplog.at_level("ERROR"):
        asyncio.run(app(scope, receive, send))  # type: ignore[arg-type]
    assert runtime.gate.active == 0 and runtime.busy_parse_gate.active == 0
    assert not [r for r in caplog.records if r.levelname == "ERROR"]
    assert sent[0]["status"] == 400


# ----- _prefix_correlation: bounded, strict about duplicates, never crashes


def _ids(**kw: str) -> bytes:
    return json.dumps(kw).encode()


def test_prefix_reads_whitelisted_top_level_strings_only() -> None:
    raw = (
        b'  {"x": 1, "request_id": "r\\u00e9", "plan_id": "p", "flag": true, '
        b'"idempotency_key": "k", "input_sha256": "h", '
        b'"input_schema_version": "f5-offline.1", "f5_input": {"request_id": "no"}}'
    )
    assert _prefix_correlation(raw) == {
        "request_id": "ré",
        "plan_id": "p",
        "idempotency_key": "k",
        "input_sha256": "h",
        "input_schema_version": "f5-offline.1",
    }


@pytest.mark.parametrize(
    "raw",
    [
        b"",
        b"[]",
        b"123",
        b"\xff\xfe",
        b"{",
        b'{"request_id"',
        b'{"request_id":',
        b'{"request_id": "abc',  # unterminated string
        b'{"request_id": "a\nb"}',  # raw control char is not strict JSON
        b'{"a":1,"a":2,"request_id":"x"}',  # duplicate key => untrusted
        b'{"request_id":"x","request_id":"y"}',
        b'{"request_id": 5}',
        b'{"request_id": null}',
    ],
)
def test_prefix_never_echoes_untrustworthy_or_non_string_values(raw: bytes) -> None:
    assert not _prefix_correlation(raw)


def test_prefix_stops_at_nested_value_and_ignores_overlong_values() -> None:
    nested = b'{"provenance": {"a": 1}, "request_id": "late"}'
    assert _prefix_correlation(nested) == {}  # nested is not skipped
    long_value = _ids(request_id="r" * (MAX_ECHO_LEN + 1), plan_id="p")
    assert _prefix_correlation(long_value) == {"plan_id": "p"}


def test_prefix_work_is_bounded_by_the_window_not_the_body() -> None:
    huge = b'{"request_id": "ok", "pad": "' + b"a" * 5_000_000 + b'"}'
    started = time.perf_counter()
    assert _prefix_correlation(huge) == {"request_id": "ok"}
    assert time.perf_counter() - started < 0.05  # ~4 KiB window, not 5 MB
    flood = b"{" + b" " * 5_000_000 + b'"request_id": "late"}'
    started = time.perf_counter()
    assert _prefix_correlation(flood) == {}  # nothing inside the window
    assert time.perf_counter() - started < 0.05
    digits = b'{"a": ' + b"1" * 5_000_000 + b', "request_id": "late"}'
    started = time.perf_counter()
    assert _prefix_correlation(digits) == {}  # unterminated within window
    assert time.perf_counter() - started < 0.05


def test_prefix_forgives_only_a_multibyte_char_cut_by_the_window() -> None:
    head = b'{"request_id": "x", "pad": "'
    filler = b"a" * (1 if (PREFIX_SCAN_BYTES - len(head)) % 2 == 0 else 0)
    cut = head + filler + "é".encode() * 3000  # boundary lands inside one "é"
    assert PREFIX_SCAN_BYTES - len(head + filler) & 1  # odd => split character
    assert _prefix_correlation(cut) == {"request_id": "x"}
    assert not _prefix_correlation(b'{"request_id": "x", "pad": "\xff"}')


def test_oversize_body_still_400_while_saturated() -> None:
    limit = len(json.dumps(envelope(load_base())).encode()) + 100
    big = b'{"pad":"' + b"a" * (limit + 1) + b'"}'

    async def third(http: httpx.AsyncClient) -> httpx.Response:
        return await http.post(ROUTE, content=big, headers=HEADERS)

    _, _, busy, _ = _saturate_then(third, runtime_kwargs={"max_body_bytes": limit})
    assert busy.status_code == 400
    assert "too large" in json.dumps(err(busy)["details"])
