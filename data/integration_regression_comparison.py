"""Reproduce the original three assertions across existing Git worktrees.

The original DATA-18P code is loaded from its immutable source commit. Main
does not contain that suite, so main's checks explicitly project the original
assertions with the review package as read-only metadata, not a native suite.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import platform
import shutil
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
NODE = (
    "data/research/node-coordinate-review-v1-2026-12-10/test_node_coordinate_review.py"
)
EMISSION = "data/research/emission-factors-v1-2026-12-08/test_emission_parameters.py"


def git(root: Path, *args: str) -> str:
    return subprocess.check_output(
        ["git", "--no-optional-locks", "-C", str(root), *args],
        text=True,
        encoding="utf-8",
    ).strip()


def compare(baseline: Path, review: Path) -> dict:
    raw = subprocess.check_output(["git", "-C", str(ROOT), "show", f"eeab7c3:{NODE}"])
    scope = {
        "__file__": str(ROOT / NODE),
        "__name__": "original_node_review_comparison",
    }
    exec(compile(raw, str(ROOT / NODE), "exec"), scope)  # noqa: S102 -- immutable repository test source
    # Exact original docs-clean method, extracted without importing the builder.
    import ast

    emission_raw = subprocess.check_output(
        ["git", "-C", str(ROOT), "show", f"98435a6:{EMISSION}"]
    )
    tree = ast.parse(emission_raw)
    cls = next(
        item
        for item in tree.body
        if isinstance(item, ast.ClassDef) and item.name == "BoundariesAndF5"
    )
    method = next(
        item
        for item in cls.body
        if isinstance(item, ast.FunctionDef)
        and item.name == "test_protected_paths_are_unchanged"
    )
    method_scope = {"shutil": shutil, "subprocess": subprocess}
    exec(  # noqa: S102 -- original immutable repository assertion
        compile(ast.Module(body=[method], type_ignores=[]), EMISSION, "exec"),
        method_scope,
    )
    results = {}
    for label, checkout in (
        ("main", baseline),
        ("DATA-18P", review),
        ("integration_before", ROOT),
    ):
        scope["ROOT"] = checkout
        method_scope["ROOT"] = checkout
        checks = {}
        for name in (
            "test_10_routes_and_protected_files",
            "test_16_integration_plan_only",
        ):
            try:
                scope[name]()
            except AssertionError as exc:
                checks[name] = {"status": "FAIL", "error": str(exc)}
            else:
                checks[name] = {"status": "PASS"}
        try:
            method_scope["test_protected_paths_are_unchanged"](unittest.TestCase())
        except AssertionError as exc:
            checks["docs_clean"] = {"status": "FAIL", "error": str(exc)}
        else:
            checks["docs_clean"] = {"status": "PASS"}
        changed = git(checkout, "diff", "--name-only", "8b319a4", "--").splitlines()
        untracked = git(
            checkout, "ls-files", "--others", "--exclude-standard"
        ).splitlines()
        protected = sorted(
            {
                path
                for path in changed + untracked
                if any(path.startswith(prefix) for prefix in scope["PROTECTED"])
            }
        )
        results[label] = {
            "head": git(checkout, "rev-parse", "HEAD"),
            "native_node_suite_present": (checkout / NODE).is_file(),
            "execution": "original assertions; review metadata from integration package; checkout ROOT varied",
            "checks": checks,
            "protected_drift": protected,
            "app_drift": [
                path for path in protected if path.startswith(("apps/", "services/"))
            ],
            "data_drift": [path for path in protected if path.startswith("data/")],
        }
    original_files = git(
        ROOT, "ls-files", "--others", "--exclude-standard"
    ).splitlines()
    return {
        "python": platform.python_version(),
        "original_source": {
            "commit": git(ROOT, "rev-parse", "eeab7c3"),
            "path": NODE,
            "git_blob_sha256": hashlib.sha256(raw).hexdigest(),
            "node_assertion_lines": [202, 307],
            "docs_method_line": method.lineno,
            "docs_assertion_line": 369,
        },
        "snapshot": "8b319a4",
        "comparisons": results,
        "app_difference_main_to_integration": git(
            ROOT, "diff", "--name-only", "b35907d", "HEAD", "--", "apps", "services"
        ).splitlines(),
        "uncommitted_inventory": [
            {
                "path": name,
                "sha256": hashlib.sha256((ROOT / name).read_bytes()).hexdigest(),
            }
            for name in original_files
        ],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--main-root", required=True, type=Path)
    parser.add_argument("--review-root", required=True, type=Path)
    parser.add_argument("--json", type=Path)
    args = parser.parse_args()
    report = compare(args.main_root, args.review_root)
    text = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if args.json:
        args.json.write_text(text, encoding="utf-8", newline="\n")
    print(text, end="")


if __name__ == "__main__":
    main()
