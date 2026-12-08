"""HTTP v2 hash conformance and a cross-language client against the real service.

The Backend has no v2 adapter yet (contract section 14, B1/B10), so the real
``F5HttpAdapter`` cannot be driven for v2 (the v1 interop suite keeps covering the real
adapter against v1). What can be proven today is the part v2 adds that crosses a
language boundary. The Backend's own JCS library (``canonicalize``) and Node's
``crypto`` build the v2 request (``input_sha256``, ``request_sha256``). The live
service, served by uvicorn on loopback, must accept it and echo the same digests.
``tests/interop/f5_v2_client.cjs`` does that without modifying ``apps/backend``.

Prerequisites (otherwise SKIP with the reason; ``F5_INTEROP_REQUIRED=1`` turns a missing
prerequisite into a FAILURE): Node.js >= 20 and ``cd apps/backend && npm ci
--ignore-scripts`` (provides ``canonicalize``).
"""

import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest
import v2_support as sup
from test_f5_backend_interop import Server

from bargelink_optimizer import app as service
from bargelink_optimizer.research_base import load_base

pytestmark = pytest.mark.interop

SERVICE = Path(__file__).resolve().parents[1]
ROOT = SERVICE.parents[1]
CLIENT = SERVICE / "tests" / "interop" / "f5_v2_client.cjs"
BASE, _, _, _ = load_base(service.RESEARCH_ROOT)
TIMEOUT_S = 120


def _missing_prerequisite():
    if shutil.which("node") is None:
        return "node is not on PATH (install Node.js >= 20)"
    if not (ROOT / "apps/backend/node_modules/canonicalize").exists():
        return (
            "apps/backend dependencies missing: "
            "run `cd apps/backend && npm ci --ignore-scripts`"
        )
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


@pytest.fixture(scope="module")
def server():
    with Server() as running:
        yield running


def client(url, scenario, mode="cheapest", param=None):
    command = ["node", str(CLIENT), url, scenario, mode] + (
        [] if param is None else [str(param)]
    )
    done = subprocess.run(
        command, capture_output=True, text=True, timeout=TIMEOUT_S, cwd=ROOT
    )
    lines = [line for line in done.stdout.splitlines() if line.startswith("{")]
    assert lines, (
        f"client printed no JSON (rc={done.returncode})\n{done.stdout}\n{done.stderr}"
    )
    return json.loads(lines[-1])


def test_node_and_python_compute_the_same_hashes_for_the_fixed_request():
    node = client("-", "fixed")
    python = sup.fixed_request(BASE)
    assert node["input_sha256"] == python["input_sha256"] == sup.BASE_INPUT_SHA256
    assert node["request_sha256"] == python["request_sha256"]
    assert node["request_sha256"] == sup.KNOWN_REQUEST_SHA256


@pytest.mark.parametrize(
    ("mode", "param", "expected"),
    [
        ("cheapest", None, sup.CHEAPEST),
        ("balanced", 3024, sup.BALANCED_3024),
        ("green", 500000, sup.GREEN_500000),
    ],
)
def test_a_node_built_request_is_accepted_and_the_digests_agree(
    server, mode, param, expected
):
    result = client(server.url, "solve", mode, param)
    assert result["status"] == 200, result
    body = result["response"]
    assert body["solve_status"] == "OPTIMAL"
    assert (int(body["total_cost_vnd"]), int(body["total_kgco2e"])) == expected
    # the service recomputed what Node's canonicalize produced
    assert body["input_sha256"] == result["input_sha256"] == sup.BASE_INPUT_SHA256
    assert body["request_sha256"] == result["request_sha256"]
    assert body["effective_input_sha256"] == sup.BASE_INPUT_SHA256
    assert len(body["assignments"]) == 16


def test_a_retry_with_a_new_request_id_keeps_the_request_sha256(server):
    result = client(server.url, "retry", "balanced", 3024)
    assert result["statuses"] == [200, 200]
    sent, echoed = result["sent_request_sha256"], result["echoed_request_sha256"]
    assert sent[0] == sent[1] == echoed[0] == echoed[1]
    assert result["sent_request_id"] == result["echoed_request_id"]
    assert result["sent_request_id"][0] != result["sent_request_id"][1]


def test_a_field_changed_after_hashing_is_rejected(server):
    result = client(server.url, "tamper")
    assert result["status"] == 400
    assert result["response"]["error"]["code"] == "INVALID_ENVELOPE"
    assert result["response"]["contract_version"] == sup.CONTRACT
