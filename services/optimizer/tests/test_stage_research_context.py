"""Packaging: the staged BASE tree is exactly what the service needs, nothing more."""

import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

SERVICE = Path(__file__).resolve().parents[1]
ROOT = SERVICE.parents[1]
SPEC = importlib.util.spec_from_file_location(
    "stage_research_context", SERVICE / "scripts" / "stage_research_context.py"
)
assert SPEC and SPEC.loader
stager = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(stager)


def test_staged_tree_contains_only_the_eight_pinned_files(tmp_path):
    written = stager.stage(ROOT, tmp_path)
    assert sorted(p.name for p in written) == sorted(stager.FILES)
    files = [p for p in tmp_path.rglob("*") if p.is_file()]
    assert len(files) == 8
    # No candidate/data-08/secret material can ride along.
    assert not any(
        "candidate" in str(p).lower() or p.name.startswith(".env") for p in files
    )


def test_staging_refuses_a_non_empty_directory(tmp_path):
    (tmp_path / "x").write_text("keep")
    with pytest.raises(SystemExit):
        stager.stage(ROOT, tmp_path)
    assert (tmp_path / "x").read_text() == "keep"


def test_service_started_with_only_the_staged_tree_solves_base(tmp_path):
    """What a container with F5_RESEARCH_ROOT=/srv/research sees (no Docker needed)."""
    stager.stage(ROOT, tmp_path)
    code = (
        "import hashlib, json, os;"
        "from bargelink_optimizer import app;"
        "assert app.BASE_INPUT is not None, 'BASE not loaded';"
        "print(json.dumps({'digest': app.BASE_DIGEST, 'root': str(app.RESEARCH_ROOT)}))"
    )
    env = {**os.environ, "F5_RESEARCH_ROOT": str(tmp_path)}
    out = subprocess.run(
        [sys.executable, "-c", code],
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert out.returncode == 0, out.stderr
    got = json.loads(out.stdout.strip().splitlines()[-1])
    assert got["digest"] == (
        "090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036"
    )
    assert Path(got["root"]) == tmp_path.resolve()


def test_without_the_package_the_service_fails_closed(tmp_path):
    code = (
        "from fastapi.testclient import TestClient;"
        "from bargelink_optimizer import app;"
        "assert app.BASE_INPUT is None;"
        "r = TestClient(app.app).post('/internal/v1/f5/solve', content=b'{}');"
        "print(r.status_code)"
    )
    env = {**os.environ, "F5_RESEARCH_ROOT": str(tmp_path)}
    out = subprocess.run(
        [sys.executable, "-c", code],
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert out.returncode == 0, out.stderr
    assert out.stdout.strip().splitlines()[-1] == "400"  # envelope rejected first
