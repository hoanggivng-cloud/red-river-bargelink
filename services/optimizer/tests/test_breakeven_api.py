"""POST /v1/breakeven against the contract f4.1 examples (SYNTHETIC TEST DATA)."""

import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from bargelink_optimizer.app import app
from bargelink_optimizer.breakeven_api import ENV_ALLOW_SYNTHETIC

EXAMPLES = Path(__file__).resolve().parents[3] / "docs/api/examples/f4"
CASES = sorted(
    p.name.removesuffix(".request.json") for p in EXAMPLES.glob("*.request.json")
)
client = TestClient(app)


def load(name: str) -> Any:
    return json.loads((EXAMPLES / name).read_text(encoding="utf-8"))


def post(body: bytes) -> Any:
    return client.post(
        "/v1/breakeven", content=body, headers={"content-type": "application/json"}
    )


def test_every_example_has_a_response() -> None:
    assert len(CASES) == 10
    for case in CASES:
        assert (EXAMPLES / f"{case}.response.json").is_file(), case


@pytest.mark.parametrize("case", CASES)
def test_example_round_trip(case: str, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(ENV_ALLOW_SYNTHETIC, "true")
    expected = load(f"{case}.response.json")
    response = post((EXAMPLES / f"{case}.request.json").read_bytes())
    assert response.status_code == (422 if expected["status"] == "ERROR" else 200)
    assert response.json() == expected


@pytest.mark.parametrize("env", [None, "false", "1", "TRUE"])
def test_synthetic_blocked_without_server_env(
    env: str | None, monkeypatch: pytest.MonkeyPatch
) -> None:
    if env is None:
        monkeypatch.delenv(ENV_ALLOW_SYNTHETIC, raising=False)
    else:
        monkeypatch.setenv(ENV_ALLOW_SYNTHETIC, env)
    response = post((EXAMPLES / "multimodal.request.json").read_bytes())
    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "SYNTHETIC_NOT_ALLOWED"
    assert body["request_id"] == load("multimodal.request.json")["request_id"]
    assert body["details"] == {"allow_synthetic": True, "data_status": "synthetic"}


def test_body_over_256_kb_is_rejected() -> None:
    raw = load("multimodal.request.json")
    raw["lot_id"] = "X" * (256 * 1024)
    response = post(json.dumps(raw).encode())
    assert response.status_code == 422
    assert response.json()["code"] == "INVALID_INPUT"
    assert response.json()["request_id"] is None  # body is not parsed


@pytest.mark.parametrize("body", [b"{", b"[]", b"\xff", b'{"x": NaN}'])
def test_malformed_body(body: bytes) -> None:
    response = post(body)
    assert response.status_code == 422
    payload = response.json()
    assert payload["code"] in {"INVALID_INPUT", "UNSUPPORTED_VERSION"}
    assert payload["contract_version"] == "f4.1"
    assert payload["status"] == "ERROR"
    assert payload["missing_inputs"] == []


def test_error_body_keeps_request_id(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(ENV_ALLOW_SYNTHETIC, "true")
    raw = load("multimodal.request.json")
    raw["containers"] = {"40FT": 0}
    response = post(json.dumps(raw).encode())
    assert response.status_code == 422
    assert response.json()["request_id"] == raw["request_id"]
    assert response.json()["details"]["field"] == "containers"
