"""Provenance of an offline evidence file: which code, which inputs, which solver.

An evidence file written from an uncommitted worktree must not look as if ``HEAD``
produced it. ``provenance`` therefore records, separately:

* ``head_commit`` / ``head_tree``  the commit the worktree sits on (a base only);
* ``source_dirty``                 whether any algorithm source differs from ``HEAD``;
* ``code_commit``                  ``HEAD`` only when no source differs, else ``None``;
* ``source_snapshot_sha256``       digest of the LF-normalised source files themselves,
                                   which identifies the code with or without a commit;
* per-file hashes of the algorithm modules, the BASE input artifacts and the solver.

Read-only: it runs ``git rev-parse`` and ``git status`` and never touches the index.
Paths are repo-relative with ``/``; nothing machine-specific (drive, user name) is kept.
"""

import hashlib
import platform
import subprocess
import sys
from collections.abc import Callable
from pathlib import Path, PurePath
from typing import Any

from .base_regression import EVIDENCE, EVIDENCE_SHA256, repo_relative_posix

PACKAGE = Path(__file__).resolve().parent
SCOPE = "services/optimizer"
# The sources whose behaviour the evidence depends on (package-relative).
ALGORITHM_FILES = (
    "f5-input.schema.json",
    "f5_input.py",
    "milp.py",
    "validator.py",
    "emissions.py",
    "multiobjective.py",
    "research_base.py",
    "base_regression.py",
    "f7_benchmark.py",
    "evidence_provenance.py",
)
Runner = Callable[..., "subprocess.CompletedProcess[str]"]


def sha256_lf(path: Path) -> str:
    """SHA-256 of the file with CRLF read as LF, so it is the same on Windows/Linux."""
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def snapshot_sha256(files: dict[str, str]) -> str:
    """One digest over ``path<TAB>sha256`` lines in sorted path order."""
    text = "".join(f"{path}\t{files[path]}\n" for path in sorted(files))
    return hashlib.sha256(text.encode()).hexdigest()


def _git(root: Path, run: Runner, *args: str) -> str | None:
    try:
        done = run(
            ["git", "-C", str(root), *args],
            capture_output=True,
            text=True,
            check=False,
            timeout=30,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    return done.stdout if done.returncode == 0 else None


def changed_paths(porcelain_z: str) -> list[str]:
    """Paths from ``git status --porcelain=v1 -z`` (a rename lists the old one next)."""
    tokens = porcelain_z.split("\0")
    paths: list[str] = []
    index = 0
    while index < len(tokens):
        entry = tokens[index]
        index += 1
        if len(entry) < 4:
            continue
        paths.append(entry[3:].replace("\\", "/"))
        if entry[0] in "RC" or entry[1] in "RC":
            index += 1  # skip the original path of a rename/copy
    return sorted(paths)


def git_state(root: Path, run: Runner = subprocess.run) -> dict[str, Any]:
    """Commit, tree and changed paths of ``root``'s repository (read-only)."""
    head = _git(root, run, "rev-parse", "HEAD")
    tree = _git(root, run, "rev-parse", "HEAD^{tree}")
    branch = _git(root, run, "rev-parse", "--abbrev-ref", "HEAD")
    status = _git(root, run, "status", "--porcelain=v1", "-z", "--untracked-files=all")
    if head is None or tree is None or status is None:
        return {"available": False}
    return {
        "available": True,
        "head_commit": head.strip(),
        "head_tree": tree.strip(),
        "branch": (branch or "").strip() or None,
        "changed_paths": changed_paths(status),
    }


def provenance(
    root: Path,
    *,
    script: Path,
    solver_version: str,
    base_input_sha256: dict[str, str],
    run: Runner = subprocess.run,
) -> dict[str, Any]:
    """The provenance block of an evidence file written now from ``root``."""
    files = {
        f"{SCOPE}/src/bargelink_optimizer/{name}": sha256_lf(PACKAGE / name)
        for name in ALGORITHM_FILES
    }
    script_path = repo_relative_posix(script.resolve(), root.resolve())
    files[script_path] = sha256_lf(script)
    git = git_state(root, run)
    changed = git.get("changed_paths", [])
    dirty_sources = sorted(p for p in files if p in changed)
    in_scope = [p for p in changed if p.startswith(f"{SCOPE}/")]
    clean = git["available"] and not dirty_sources
    base_evidence = root / EVIDENCE
    return {
        "dataset_status": "SYNTHETIC",
        "note": (
            "head_commit is the base the worktree was created from. It contains the "
            "code that wrote this file only when code_commit is not null; otherwise "
            "the code is identified by source_snapshot_sha256 alone."
        ),
        "git": {
            "available": git["available"],
            "head_commit": git.get("head_commit"),
            "head_tree": git.get("head_tree"),
            "branch": git.get("branch"),
            "working_tree_dirty": bool(changed) if git["available"] else None,
            "source_dirty": bool(dirty_sources) if git["available"] else None,
            "dirty_sources": dirty_sources,
            "changed_paths_in_scope": in_scope,
            "changed_paths_outside_scope": len(changed) - len(in_scope),
            "code_commit": git.get("head_commit") if clean else None,
        },
        "source_snapshot_sha256": snapshot_sha256(files),
        "source_files_sha256": dict(sorted(files.items())),
        "hash_basis": "SHA-256 of file bytes with CRLF read as LF",
        "base_input_sha256": dict(sorted(base_input_sha256.items())),
        "locked_base_evidence": {
            "path": repo_relative_posix(base_evidence.resolve(), root.resolve()),
            "sha256": hashlib.sha256(base_evidence.read_bytes()).hexdigest(),
            "expected_sha256": EVIDENCE_SHA256,
        },
        "solver": {
            "solver_version": solver_version,
            "python": platform.python_version(),
            "python_implementation": platform.python_implementation(),
            "executable_platform": sys.platform,
        },
    }


def is_portable_path(value: str) -> bool:
    """True for a repo-relative path with ``/`` separators and no drive or ``..``."""
    path = PurePath(value)
    return (
        "\\" not in value
        and ":" not in value
        and not value.startswith("/")
        and ".." not in path.parts
    )
