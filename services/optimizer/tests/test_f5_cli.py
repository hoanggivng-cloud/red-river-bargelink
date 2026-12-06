"""Offline subprocess integration, including exit codes and input preservation."""

import json
import subprocess
import sys
from pathlib import Path

import pytest

SERVICE = Path(__file__).resolve().parents[1]
SCRIPT = SERVICE / "scripts/run_f5.py"
FIXTURES = SERVICE / "tests/fixtures/f5"
CASES = sorted(p.stem for p in FIXTURES.glob("*.json"))


def cli(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(SCRIPT), *args],
        cwd=SERVICE,
        text=True,
        capture_output=True,
        encoding="utf-8",
        timeout=60,
    )


@pytest.mark.parametrize("name", CASES)
def test_cli_solves_fixture_and_saved_plan_validates(name: str, tmp_path: Path) -> None:
    source = str(FIXTURES / f"{name}.json")
    output = tmp_path / "result.json"
    result = cli("--input", source, "--output", str(output))
    got = json.loads(output.read_text(encoding="utf-8"))
    assert got["data_status"] == "synthetic"
    assert got["solver"]["name"] == "OR-Tools/SCIP"
    if name == "infeasible":
        assert result.returncode == 3
        assert got["solve_status"] == "INFEASIBLE"
        assert got["plan"] is None
    else:
        assert result.returncode == 0, result.stderr
        assert got["validator"]["valid"]
        check = cli("--input", source, "--validate-plan", str(output))
        assert check.returncode == 0, check.stderr
        assert json.loads(check.stdout)["validator"]["valid"]


def test_cli_detects_corrupted_saved_plan(tmp_path: Path) -> None:
    source = str(FIXTURES / "mixed.json")
    good = json.loads(cli("--input", source).stdout)
    good["plan"]["expected_cost_vnd"] = "1"
    saved = tmp_path / "tampered.json"
    saved.write_text(json.dumps(good), encoding="utf-8")
    result = cli("--input", source, "--validate-plan", str(saved))
    assert result.returncode == 4
    assert "COST_TOTAL" in json.loads(result.stdout)["validator"]["violations"]


@pytest.mark.parametrize("raw", ['{"x": 1, "x": 2}', '{"x": NaN}', "[]", "{", "null"])
def test_cli_rejects_invalid_json_without_traceback(raw: str, tmp_path: Path) -> None:
    source = tmp_path / "invalid.json"
    source.write_text(raw, encoding="utf-8")
    result = cli("--input", str(source))
    assert result.returncode == 2
    assert json.loads(result.stdout)["solve_status"] == "INVALID_INPUT"
    assert "Traceback" not in result.stderr


def test_cli_never_overwrites_input(tmp_path: Path) -> None:
    source = tmp_path / "fixture.json"
    content = (FIXTURES / "mixed.json").read_bytes()
    source.write_bytes(content)
    result = cli("--input", str(source), "--output", str(source))
    assert result.returncode == 2
    assert source.read_bytes() == content
    assert json.loads(result.stdout)["plan"] is None


def test_cli_invalid_budget(tmp_path: Path) -> None:
    result = cli("--input", str(FIXTURES / "mixed.json"), "--time-limit-ms", "0")
    assert result.returncode == 2
    assert json.loads(result.stdout)["solve_status"] == "INVALID_INPUT"


def test_cli_seeded_optimum_is_repeatable() -> None:
    outputs = [
        json.loads(cli("--input", str(FIXTURES / "mixed.json")).stdout)
        for _ in range(2)
    ]
    assert outputs[0]["plan"] == outputs[1]["plan"]
    assert outputs[0]["seed"] == outputs[1]["seed"] == 20261117


def test_generator_check_is_read_only() -> None:
    paths = [
        *FIXTURES.glob("*"),
        SERVICE.parents[1] / "data/source_registry.csv",
        SERVICE.parents[1] / "data/param_catalog.csv",
    ]
    before = {p: p.read_bytes() for p in paths if p.is_file()}
    result = subprocess.run(
        [sys.executable, str(SERVICE / "scripts/gen_f5_fixtures.py"), "--check"],
        cwd=SERVICE,
        text=True,
        capture_output=True,
        timeout=60,
    )
    assert result.returncode == 0, result.stderr
    assert before == {p: p.read_bytes() for p in before}
