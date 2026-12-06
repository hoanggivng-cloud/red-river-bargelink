"""Main's Python F5 HTTP service <-> the REAL Backend F5HttpAdapter (unmodified).

This module starts the real FastAPI app on a loopback port and runs
``tests/interop/f5_backend_client.ts`` (which imports the Backend adapter by
repo-relative path) with the Backend's own ``tsx``. Only the transport (Node fetch,
loopback) is supplied by the client; request building, JCS hash, error-envelope
validation and the retry policy are the Backend's code.

Prerequisites (otherwise the tests SKIP with the reason; set F5_INTEROP_REQUIRED=1
to turn a missing prerequisite into a FAILURE -- the dedicated workflow does):
  * Node.js >= 20 on PATH
  * ``cd apps/backend && npm ci --ignore-scripts``   (provides node_modules/.bin/tsx)
See tests/interop/README.md. The solver is replaced only where a fault must be
forced (overload, timeout, crash, infeasible mapping); BASE uses real SCIP.
"""

import json
import os
import shutil
import socket
import subprocess
import threading
import time
from pathlib import Path

import pytest
import uvicorn

from bargelink_optimizer import app as service

pytestmark = pytest.mark.interop

SERVICE = Path(__file__).resolve().parents[1]
ROOT = SERVICE.parents[1]
BACKEND = ROOT / "apps" / "backend"
CLIENT = SERVICE / "tests" / "interop" / "f5_backend_client.ts"
EXPECTED_BASE_TOTAL_VND = "152556800"
BASE_DIGEST = "090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036"
CLIENT_TIMEOUT_S = 150


def _tsx() -> Path:
    name = "tsx.cmd" if os.name == "nt" else "tsx"
    return BACKEND / "node_modules" / ".bin" / name


def _missing_prerequisite():
    if shutil.which("node") is None:
        return "node is not on PATH (install Node.js >= 20)"
    if not _tsx().exists():
        return (
            "apps/backend dependencies missing: "
            "run `cd apps/backend && npm ci --ignore-scripts`"
        )
    if not CLIENT.exists():
        return f"{CLIENT} is missing"
    if service.BASE_INPUT is None:
        return "pinned BASE research package is not loadable by the service"
    return None


@pytest.fixture(scope="module", autouse=True)
def _toolchain():
    reason = _missing_prerequisite()
    if reason is None:
        return
    if os.environ.get("F5_INTEROP_REQUIRED") == "1":
        pytest.fail(f"interop prerequisite missing: {reason}")
    pytest.skip(f"interop prerequisite missing: {reason}")


class Server:
    """Real uvicorn on 127.0.0.1:<free port> serving the real app."""

    def __init__(self):
        sock = socket.socket()
        sock.bind(("127.0.0.1", 0))
        self.port = int(sock.getsockname()[1])
        sock.close()
        self._server = uvicorn.Server(
            uvicorn.Config(
                service.app, host="127.0.0.1", port=self.port, log_level="warning"
            )
        )
        self._thread = threading.Thread(target=self._server.run, daemon=True)

    @property
    def url(self):
        return f"http://127.0.0.1:{self.port}"

    def __enter__(self):
        self._thread.start()
        for _ in range(200):
            if self._server.started:
                return self
            time.sleep(0.05)
        raise RuntimeError("uvicorn did not start")

    def __exit__(self, *exc):
        self._server.should_exit = True
        self._thread.join(timeout=10)


def start_client(url, scenario):
    return subprocess.Popen(
        [str(_tsx()), "--tsconfig", "tsconfig.json", str(CLIENT), url, scenario],
        cwd=BACKEND,  # Backend tsconfig + node_modules
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        shell=os.name == "nt",  # tsx is a .cmd shim on Windows
    )


def finish_client(proc):
    out, err = proc.communicate(timeout=CLIENT_TIMEOUT_S)
    lines = [ln for ln in out.splitlines() if ln.startswith("{")]
    assert lines, f"client printed no JSON (rc={proc.returncode})\n{out}\n{err}"
    return json.loads(lines[-1])


def run_client(url, scenario):
    return finish_client(start_client(url, scenario))


def counting_solver(monkeypatch, replacement=None):
    """Count solver invocations; delegate to ``replacement`` or the real solver."""
    real = service.solve_plan
    calls = []

    def wrapper(*args, **kwargs):
        calls.append(1)
        return (replacement or real)(*args, **kwargs)

    monkeypatch.setattr(service, "solve_plan", wrapper)
    return calls


def status_only(status):
    def solve(*args, **kwargs):
        return {
            "solve_status": status,
            "solver_version": "TEST_ONLY_STATUS_MAPPING",
            "assignments": [],
            "opened_trip_costs": [],
            "metrics": None,
            "diagnostics": [],
        }

    return solve


class HeldGate:
    """Stand-in for the service's admission semaphore with its only slot occupied.

    ``rejected`` is set the moment the service turns a request away, so a test can
    free the slot deterministically *after* the first 503 instead of sleeping.
    """

    def __init__(self):
        self._inner = threading.BoundedSemaphore(1)
        assert self._inner.acquire(blocking=False)
        self._held = True
        self.rejected = threading.Event()
        self.rejections = 0

    def acquire(self, blocking=True):
        ok = self._inner.acquire(blocking)
        if not ok:
            self.rejections += 1
            self.rejected.set()
        return ok

    def release(self):  # the service releases a slot it acquired itself
        self._inner.release()

    def free(self):  # the simulated holder gives its slot back (idempotent)
        if self._held:
            self._held = False
            self._inner.release()


# --------------------------------------------------------------------- tests


def test_01_base_optimal_with_correlation_echo():
    with Server() as server:
        result = run_client(server.url, "base")
    assert result["outcome"] == "RESULT", result
    assert (result["solveStatus"], result["planStatus"]) == ("OPTIMAL", "succeeded")
    assert result["metrics"]["totalCostVnd"] == EXPECTED_BASE_TOTAL_VND
    assert result["metrics"]["totalCo2eKg"] == "3000"
    assert result["assignments"] == result["expectedAssignments"] == 16
    assert result["echo"] == {"requestId": True, "planId": True, "idempotencyKey": True}


def test_02_backend_digest_equals_the_pinned_service_digest():
    with Server() as server:
        result = run_client(server.url, "base")
    # The Backend's JCS hash and the service's RFC 8785 hash agree on BASE.
    assert result["inputSha256"] == BASE_DIGEST
    assert [a["status"] for a in result["attempts"]] == [200]


def test_03_non_base_input_is_refused_by_the_pin_not_reported_infeasible():
    """Main's service is pinned to BASE: a different digest is 422, never INFEASIBLE.

    A real INFEASIBLE over HTTP therefore cannot be produced here; the Backend sees a
    non-retryable rejection. Whether the pin is lifted is TV1/TV5 decision D2.
    """
    with Server() as server:
        result = run_client(server.url, "nonbase")
    assert result["outcome"] == "REJECTED", result
    assert result["error"] == "F5HttpNonRetryableError", result
    assert "422" in result["message"]
    assert [a["status"] for a in result["attempts"]] == [422]


def test_04_infeasible_status_maps_to_a_valid_result_not_an_error(monkeypatch):
    calls = counting_solver(monkeypatch, status_only("INFEASIBLE"))
    with Server() as server:
        result = run_client(server.url, "base")
    assert result["outcome"] == "RESULT", result
    assert (result["solveStatus"], result["planStatus"]) == ("INFEASIBLE", "infeasible")
    assert result["assignments"] == 0
    assert calls == [1]


def test_05_time_limit_status_is_a_valid_timed_out_result_and_not_retried(monkeypatch):
    calls = counting_solver(monkeypatch, status_only("TIMEOUT"))
    with Server() as server:
        result = run_client(server.url, "base")
    assert result["outcome"] == "RESULT", result
    assert (result["solveStatus"], result["planStatus"]) == ("TIMEOUT", "timed_out")
    assert result["assignments"] == 0 and result["metrics"] is None
    assert [a["status"] for a in result["attempts"]] == [200]
    assert calls == [1]


def test_06_solver_crash_is_500_not_retried(monkeypatch):
    def boom(*args, **kwargs):
        raise RuntimeError("TEST-ONLY crash")

    calls = counting_solver(monkeypatch, boom)
    with Server() as server:
        result = run_client(server.url, "base")
    assert result["outcome"] == "REJECTED", result
    assert [a["status"] for a in result["attempts"]] == [500]  # after admission
    assert calls == [1]  # exactly one attempt: a started solve is never replayed


def test_07_overload_503_then_backend_retry_succeeds(monkeypatch):
    gate = HeldGate()
    monkeypatch.setattr(service, "_admission", gate)
    try:
        with Server() as server:
            proc = start_client(server.url, "base")
            assert gate.rejected.wait(timeout=60), "first attempt never rejected"
            gate.free()  # frees well before Retry-After (1 s) elapses
            result = finish_client(proc)
    finally:
        gate.free()
    assert result["outcome"] == "RESULT", result
    assert result["solveStatus"] == "OPTIMAL"
    assert result["metrics"]["totalCostVnd"] == EXPECTED_BASE_TOTAL_VND
    statuses = [a["status"] for a in result["attempts"]]
    assert statuses == [503, 200], result["attempts"]
    first, second = result["attempts"]
    assert first["retry_after"] == "1"
    assert first["request_id"] != second["request_id"]  # contract: new request_id
    assert gate.rejections == 1


def test_08_overload_retry_exhausted_is_reported_as_not_accepted(monkeypatch):
    calls = counting_solver(monkeypatch)
    gate = HeldGate()  # never freed during the client's two attempts
    monkeypatch.setattr(service, "_admission", gate)
    try:
        with Server() as server:
            result = run_client(server.url, "base")
    finally:
        gate.free()
    assert result["outcome"] == "REJECTED", result
    assert result["error"] == "F5RetryableNotAcceptedError", result
    assert [a["status"] for a in result["attempts"]] == [503, 503]
    assert gate.rejections == 2
    assert calls == []  # the solver never ran for the rejected client


def test_09_backend_refuses_unapproved_provenance_before_any_http_call():
    with Server() as server:
        result = run_client(server.url, "provenance")
    assert result["outcome"] == "REJECTED", result
    assert result["error"] == "F5RequestValidationError", result
    assert result["attempts"] == []  # nothing reached the service


def test_10_service_without_base_package_fails_closed_and_never_solves(monkeypatch):
    """Missing research package (e.g. a wrong Docker image): 503 OPTIMIZER_UNAVAILABLE,
    non-retryable by the service's own flag, and the solver is never invoked."""
    monkeypatch.setattr(service, "BASE_INPUT", None)
    calls = counting_solver(monkeypatch)
    with Server() as server:
        result = run_client(server.url, "base")
    assert result["outcome"] == "REJECTED", result
    assert [a["status"] for a in result["attempts"]] == [503]
    assert calls == []
