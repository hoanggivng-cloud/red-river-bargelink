"""Mutation tests of DATA-18P's integration guard in disposable Git repositories."""

import importlib.util
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
SPEC = importlib.util.spec_from_file_location(
    "node_review_guard",
    ROOT
    / "data/research/node-coordinate-review-v1-2026-12-10/test_node_coordinate_review.py",
)
REVIEW = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(REVIEW)


def git(root, *args):
    return subprocess.check_output(
        [
            "git",
            "-c",
            "user.name=Synthetic Test",
            "-c",
            "user.email=synthetic@example.invalid",
            "-c",
            "commit.gpgSign=false",
            "-C",
            str(root),
            *args,
        ],
        text=True,
        stderr=subprocess.PIPE,
    ).strip()


def commit(root):
    git(root, "add", "--", "data", "apps", "services")
    git(root, "commit", "-m", "test fixture")
    return git(root, "rev-parse", "HEAD")


@pytest.fixture
def repository(tmp_path):
    git(tmp_path, "init", "--initial-branch=main")
    for path in (
        "data/processed/routes.csv",
        "apps/backend/main.ts",
        "services/optimizer/milp.py",
    ):
        target = tmp_path / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text("original\n", encoding="utf-8")
    base = commit(tmp_path)
    (tmp_path / "apps/backend/main.ts").write_text("main update\n", encoding="utf-8")
    upstream = commit(tmp_path)
    git(tmp_path, "update-ref", "refs/remotes/origin/main", upstream)
    git(tmp_path, "switch", "-c", "integration")
    return tmp_path, base, upstream


def test_inherits_main_without_repinning_frozen_data(repository):
    root, base, upstream = repository
    drift = REVIEW.protected_drift(root, base, REVIEW.PROTECTED)
    assert drift == {"data": [], "application": [], "application_base": upstream}


@pytest.mark.parametrize(
    "mutation",
    [
        "edited_data",
        "deleted_data",
        "untracked_data",
        "staged_data",
        "committed_data",
        "private_app_change",
    ],
)
def test_rejects_real_drift_even_after_merge_or_commit(repository, mutation):
    root, base, _ = repository
    path = root / "data/processed/routes.csv"
    expected_scope = "data"
    if mutation == "deleted_data":
        path.unlink()
    elif mutation == "untracked_data":
        path = root / "data/processed/untracked.csv"
        path.write_text("unexpected\n", encoding="utf-8")
    elif mutation == "private_app_change":
        path = root / "services/optimizer/milp.py"
        path.write_text("private integration change\n", encoding="utf-8")
        commit(root)
        expected_scope = "application"
    else:
        path.write_text("changed\n", encoding="utf-8")
        if mutation == "staged_data":
            git(root, "add", "--", path.relative_to(root).as_posix())
        elif mutation == "committed_data":
            commit(root)
    drift = REVIEW.protected_drift(root, base, REVIEW.PROTECTED)
    assert path.relative_to(root).as_posix() in drift[expected_scope]


def test_missing_upstream_does_not_skip_or_accept(repository):
    root, base, _ = repository
    with pytest.raises(subprocess.CalledProcessError):
        REVIEW.protected_drift(
            root, base, REVIEW.PROTECTED, upstream_ref="refs/heads/missing"
        )
