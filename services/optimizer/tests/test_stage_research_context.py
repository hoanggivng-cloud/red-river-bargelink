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


def test_tree_id_is_content_bound_and_verify_demands_exactly_the_pinned_files(tmp_path):
    stager.stage(ROOT, tmp_path)
    ident = stager.tree_id(tmp_path)
    assert stager.verify(tmp_path, ident) == ident
    with pytest.raises(SystemExit, match="mismatch"):
        stager.verify(tmp_path, "0" * 64)
    extra = tmp_path / "data" / "extra.csv"
    extra.write_text("not allowed")
    with pytest.raises(SystemExit, match="exactly the pinned files"):
        stager.verify(tmp_path, stager.tree_id(tmp_path))


def test_verify_rejects_an_empty_or_altered_tree(tmp_path):
    with pytest.raises(SystemExit, match="exactly the pinned files"):
        stager.verify(tmp_path, stager.tree_id(tmp_path))
    stager.stage(ROOT, tmp_path / "t")
    target = tmp_path / "t" / stager.RUN / "decision.json"
    target.write_bytes(target.read_bytes() + b" ")
    with pytest.raises(ValueError, match="hash mismatch"):
        stager.verify(tmp_path / "t", stager.tree_id(tmp_path / "t"))


def test_dockerfile_keeps_default_and_research_modes_separate():
    text = (SERVICE / "Dockerfile").read_text(encoding="utf-8")
    stages = [
        line.split()
        for line in text.splitlines()
        if line.startswith("FROM ") and " AS " in line
    ]
    names = [parts[-1] for parts in stages]
    assert names == ["runtime", "with-research", "default"]  # default is the last stage
    assert "research" not in names  # a stage must never share the named context's name
    default_block = text[text.index("FROM runtime AS default") :]
    assert "COPY" not in default_block and "research" not in default_block.lower()
    runtime_block = text[text.index("FROM python") : text.index("FROM runtime AS with")]
    assert "COPY --from" not in runtime_block
