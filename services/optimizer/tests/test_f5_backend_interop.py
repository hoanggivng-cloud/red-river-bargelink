"""Python F5 HTTP service <-> the REAL Backend F5HttpAdapter (apps/backend, unmodified).

Reproducible from the repository alone: this module starts the real FastAPI app on a
loopback port and runs ``tests/interop/f5_backend_client.ts`` (which imports the
Backend adapter by repo-relative path) with the Backend's own ``tsx``.

Prerequisites (otherwise the tests SKIP with the reason; set F5_INTEROP_REQUIRED=1
to make a missing prerequisite a FAILURE instead of a skip, e.g. in CI):
  * Node.js >= 20 on PATH
  * ``cd apps/backend && npm ci --ignore-scripts``   (provides node_modules/.bin/tsx)
See tests/interop/README.md. Only the solver callable is replaced where an overload
must be forced (fault injection); BASE / INFEASIBLE use the real SCIP solver.
"""

from __future__ import annotations

import json
import os
import shutil
import socket
import subprocess
import threading
import time
from pathlib import Path
from typing import Any

import httpx
import pytest
import uvicorn

from bargelink_optimizer.app import app
from bargelink_optimizer.f5_http_adapter import HTTP_CONTRACT, AdapterPolicy, jcs_sha256
from bargelink_optimizer.f5_http_api import ROUTE, F5Runtime, SolveGate
from bargelink_optimizer.f5_models import F5Input
from bargelink_optimizer.milp import solve_plan

pytestmark = pytest.mark.interop

SERVICE = Path(__file__).resolve().parents[1]
ROOT = SERVICE.parents[1]
BACKEND = ROOT / "apps" / "backend"
CLIENT = SERVICE / "tests" / "interop" / "f5_backend_client.ts"
BASE_PATH = (
    ROOT / "data/research/research-dataset-v1-2026-11-24/runs/"
    "base-control-approved-v1-2026-11-24/f5_input.json"
)
EXPECTED_BASE_TOTAL_VND = "152556800"
CLIENT_TIMEOUT_S = 150


def _tsx() -> Path:
    name = "tsx.cmd" if os.name == "nt" else "tsx"
    return BACKEND / "node_modules" / ".bin" / name


def _missing_prerequisite() -> str | None:
    if shutil.which("node") is None:
        return "node is not on PATH (install Node.js >= 20)"
    if not _tsx().exists():
        return (
            "apps/backend dependencies missing: "
            "run `cd apps/backend && npm ci --ignore-scripts`"
        )
    if not CLIENT.exists():
        return f"{CLIENT} is missing"
    return None


@pytest.fixture(scope="module", autouse=True)
def _toolchain() -> None:
    reason = _missing_prerequisite()
    if reason is None:
        return
    if os.environ.get("F5_INTEROP_REQUIRED") == "1":
        pytest.fail(f"interop prerequisite missing: {reason}")
    pytest.skip(f"interop prerequisite missing: {reason}")


class Server:
    """Real uvicorn on 127.0.0.1:<free port> serving the real app."""

    def __init__(self, runtime: F5Runtime) -> None:
        self.runtime = runtime
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        self.port = int(sock.getsockname()[1])
        sock.close()
        app.state.f5_runtime = runtime
        self._server = uvicorn.Server(
            uvicorn.Config(app, host="127.0.0.1", port=self.port, log_level="warning")
        )
        self._thread = threading.Thread(target=self._server.run, daemon=True)

    @property
    def url(self) -> str:
        return f"http://127.0.0.1:{self.port}"

    def __enter__(self) -> Server:
        self._thread.start()
        for _ in range(200):
            if self._server.started:
                return self
            time.sleep(0.05)
        raise RuntimeError("uvicorn did not start")

    def __exit__(self, *exc: object) -> None:
        self._server.should_exit = True
        self._thread.join(timeout=10)
        app.state.f5_runtime = None


def _runtime(**kwargs: Any) -> F5Runtime:
    return F5Runtime(policy=AdapterPolicy(allow_synthetic=True), **kwargs)


def start_client(url: str, scenario: str) -> subprocess.Popen[str]:
    return subprocess.Popen(
        [str(_tsx()), "--tsconfig", "tsconfig.json", str(CLIENT), url, scenario],
        cwd=BACKEND,  # Backend tsconfig + node_modules
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        shell=os.name == "nt",  # tsx is a .cmd shim on Windows
    )


def finish_client(proc: subprocess.Popen[str]) -> dict[str, Any]:
    out, err = proc.communicate(timeout=CLIENT_TIMEOUT_S)
    lines = [ln for ln in out.splitlines() if ln.startswith("{")]
    assert lines, f"client printed no JSON (rc={proc.returncode})\n{out}\n{err}"
    result: dict[str, Any] = json.loads(lines[-1])
    return result


def run_client(url: str, scenario: str) -> dict[str, Any]:
    return finish_client(start_client(url, scenario))


class HoldFirstSolver:
    """fault-injection: the FIRST solve holds its slot until released, then fails
    (500, we do not care about it); every later solve is the real SCIP solve."""

    def __init__(self) -> None:
        self.calls = 0
        self.first_started = threading.Event()
        self.release = threading.Event()
        self._lock = threading.Lock()

    def __call__(self, inp: F5Input, *, time_limit_ms: int) -> dict[str, Any]:
        with self._lock:
            self.calls += 1
            first = self.calls == 1
        if first:
            self.first_started.set()
            assert self.release.wait(timeout=120)
            raise RuntimeError("held slot released")
        return solve_plan(inp, time_limit_ms=time_limit_ms)


def base_envelope() -> dict[str, Any]:
    f5_input = json.loads(BASE_PATH.read_text(encoding="utf-8"))
    return {
        "contract_version": HTTP_CONTRACT,
        "input_schema_version": "f5-offline.1",
        "request_id": "99999999-9999-4999-8999-999999999999",
        "plan_id": "22222222-2222-4222-8222-222222222222",
        "idempotency_key": "slot-holder",
        "input_sha256": jcs_sha256(f5_input),
        "objective_mode": "cheapest",
        "time_budget_s": 45,
        "provenance": {
            "data_status": "synthetic",
            "approval_status": "APPROVED_RESEARCH_ONLY",
            "scenario_id": f5_input["scenario_id"],
            "decision_id": "INTEROP_SLOT_HOLDER",
            "input_snapshot_sha256": "a" * 64,
            "source_lock_sha256": "b" * 64,
            "precheck_evidence_sha256": "c" * 64,
        },
        "f5_input": f5_input,
    }


def _occupy_slot(server: Server, solver: HoldFirstSolver) -> threading.Thread:
    """Send one real request that parks in the solver, taking the only slot."""

    def go() -> None:
        httpx.post(
            server.url + ROUTE,
            content=json.dumps(base_envelope()),
            headers={"Content-Type": "application/json", "Accept": "application/json"},
            timeout=180,
        )

    thread = threading.Thread(target=go, daemon=True)
    thread.start()
    assert solver.first_started.wait(timeout=30), "slot-holder never reached solver"
    return thread


# --------------------------------------------------------------------- tests


def test_base_optimal_with_correlation_echo() -> None:
    with Server(_runtime()) as server:
        result = run_client(server.url, "base")
    assert result["outcome"] == "RESULT", result
    assert (result["solveStatus"], result["planStatus"]) == ("OPTIMAL", "succeeded")
    assert result["metrics"]["totalCostVnd"] == EXPECTED_BASE_TOTAL_VND
    assert result["assignments"] == result["expectedAssignments"] == 16
    assert result["echo"] == {
        "requestId": True,
        "planId": True,
        "idempotencyKey": True,
    }
    assert [a["status"] for a in result["attempts"]] == [200]


def test_infeasible_is_a_valid_infeasible_result_not_an_error() -> None:
    with Server(_runtime()) as server:
        result = run_client(server.url, "infeasible")
    assert result["outcome"] == "RESULT", result
    assert (result["solveStatus"], result["planStatus"]) == ("INFEASIBLE", "infeasible")
    assert result["assignments"] == 0
    assert result["metrics"] is None or result["metrics"] == {}


@pytest.mark.parametrize(
    "busy_parse_gate",
    [
        pytest.param(None, id="default-parse-gate"),
        # TV1-06E regression: before the prefix scan this was a null echo, which
        # the Backend rejects (F5InvalidResponseError) instead of retrying.
        pytest.param(SolveGate(0), id="busy-parse-gate-exhausted"),
    ],
)
def test_overload_429_then_backend_retry_succeeds(
    busy_parse_gate: SolveGate | None,
) -> None:
    solver = HoldFirstSolver()
    kwargs: dict[str, Any] = {"solver": solver, "gate": SolveGate(1)}
    if busy_parse_gate is not None:
        kwargs["busy_parse_gate"] = busy_parse_gate
    with Server(_runtime(**kwargs)) as server:
        holder = _occupy_slot(server, solver)
        proc = start_client(server.url, "base")
        time.sleep(2.0)  # 1st attempt is rejected 429 within milliseconds
        solver.release.set()  # slot frees well before Backend's Retry-After (5 s)
        result = finish_client(proc)
        holder.join(timeout=30)
        assert server.runtime.gate.active == 0
    assert result["outcome"] == "RESULT", result
    assert result["solveStatus"] == "OPTIMAL"
    assert result["metrics"]["totalCostVnd"] == EXPECTED_BASE_TOTAL_VND
    statuses = [a["status"] for a in result["attempts"]]
    assert statuses == [429, 200], result["attempts"]
    first, second = result["attempts"]
    assert first["retry_after"] == "5"
    assert first["request_id"] != second["request_id"]  # contract: new request_id


def test_overload_retry_exhausted_is_reported_as_not_accepted() -> None:
    solver = HoldFirstSolver()
    with Server(_runtime(solver=solver, gate=SolveGate(1))) as server:
        holder = _occupy_slot(server, solver)
        try:
            result = run_client(server.url, "base")  # slot never freed for it
        finally:
            solver.release.set()
            holder.join(timeout=30)
    assert result["outcome"] == "REJECTED", result
    assert result["error"] == "F5RetryableNotAcceptedError", result
    assert "retry was exhausted" in result["message"]
    assert [a["status"] for a in result["attempts"]] == [429, 429]
    assert solver.calls == 1  # the Python solver never ran for the rejected client


def test_residual_null_echo_429_is_misclassified_by_backend_but_fails_closed() -> None:
    """Documented residual, driven by the REAL Backend adapter: its request carries
    a 5 KB member before the correlation ids (scenario "padded", not something the
    Backend itself does) and the strict parse is unavailable (busy_parse_gate full)
    => Python can only answer 429 with null echo. Observed Backend behaviour: its
    parseErrorResponse checks input_schema_version BEFORE the correlation ids, so the
    null is reported as F5UnsupportedContractVersionError ("Unsupported error input
    schema version") — a misleading class, but fail-closed: no retry, no result
    stored. Needs TV5 confirmation (see report); not something Python can fix."""
    solver = HoldFirstSolver()
    runtime = _runtime(solver=solver, gate=SolveGate(1), busy_parse_gate=SolveGate(0))
    with Server(runtime) as server:
        holder = _occupy_slot(server, solver)
        try:
            result = run_client(server.url, "padded")
        finally:
            solver.release.set()
            holder.join(timeout=30)
    assert result["outcome"] == "REJECTED", result
    assert result["error"] == "F5UnsupportedContractVersionError", result
    assert "input schema version" in result["message"]
    assert [a["status"] for a in result["attempts"]] == [429]  # not retried
    assert solver.calls == 1
