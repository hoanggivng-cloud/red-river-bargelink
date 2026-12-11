"""Read-only cross-package TV2 audit; --json writes only the requested report.

Technical consistency is distinct from operational readiness. Existing evidence,
network and source-lock validators remain authoritative; no hashes are refreshed.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GUARD = "data/research/pipeline-guard-v1-2026-12-06"
PACKAGES = {
    "DATA-13/18": ("feature/tv2-data13-18-final", "8b319a4"),
    "DATA-18P": ("docs/tv2-data18-clean-coordinate-review", "eeab7c3"),
    "ROAD-FINAL": ("feature/tv2-road-final", "6523906"),
    "ROAD-LEGAL": ("feature/tv2-road-legal", "c99c788"),
    "DATA-19": ("feature/tv2-data19-clean-handoff", "8d3b098"),
    "DATA-20A": ("feature/tv2-data20a-clean-handoff", "98435a6"),
}


def git(*args: str) -> str:
    return subprocess.check_output(
        ["git", "--no-optional-locks", "-C", str(ROOT), *args],
        text=True,
        encoding="utf-8",
    ).strip()


def load(name: str, relative: str):
    spec = importlib.util.spec_from_file_location(name, ROOT / relative)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def file_hash(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def audit(external_roots: list[Path], pbf: Path | None) -> dict:
    guard = load("tv2_integration_guard", GUARD + "/guard.py")
    guard.EXTERNAL_ROOTS.extend(external_roots)
    lock = guard.evaluate()
    evidence = load("tv2_integration_evidence", GUARD + "/evidence_check.py").run(ROOT)
    network = load("tv2_integration_network", GUARD + "/network_check.py").run(ROOT)
    packages = {}
    for name, (branch, ref) in PACKAGES.items():
        commit = git("rev-parse", ref)
        ancestor = subprocess.run(
            ["git", "-C", str(ROOT), "merge-base", "--is-ancestor", commit, "HEAD"],
            check=False,
            capture_output=True,
        )
        if ancestor.returncode not in (0, 1):
            raise RuntimeError(ancestor.stderr.decode(errors="replace"))
        packages[name] = {
            "branch": branch,
            "source_commit": commit,
            "current_branch_head": git("rev-parse", branch),
            "integrated": ancestor.returncode == 0,
        }
    baseline = "b35907d"
    application_diff = git(
        "diff", "--name-only", baseline, "HEAD", "--", "apps", "services"
    ).splitlines()
    # DATA-18P's historical tests require no app changes relative to 8b319a4.
    # Compare those changes to main to identify inherited drift, without relaxing that test.
    historical_app_drift = git(
        "diff", "--name-only", "8b319a4", "HEAD", "--", "apps", "services"
    ).splitlines()
    external = json.loads(
        (
            ROOT / "data/research/source-lock-v2-2026-12-10/external_artifacts.json"
        ).read_text(encoding="utf-8")
    )
    artifact_results = []
    for entry in external["artifacts"]:
        candidates = [
            ROOT / entry["path"],
            *(base / entry["path"] for base in external_roots),
        ]
        if entry["path"].endswith(".pbf") and pbf:
            candidates.append(pbf)
        path = next(
            (candidate for candidate in candidates if candidate.is_file()), None
        )
        actual = file_hash(path) if path else None
        artifact_results.append(
            {
                "path": entry["path"],
                "expected_sha256": entry["sha256"],
                "actual_sha256": actual,
                "status": "NOT_VERIFIED"
                if path is None
                else ("PASS" if actual == entry["sha256"] else "FAIL"),
            }
        )
    backend_adapter = (
        ROOT / "apps/backend/src/integrations/f5-http.adapter.ts"
    ).read_text(encoding="utf-8")
    backend_v2 = (
        "NOT_VERIFIED_REQUIRES_ADAPTER_REVIEW"
        if "planning-optimizer-http.v2" in backend_adapter
        or "/internal/v2/f5/solve" in backend_adapter
        else "BACKEND_V2_ADAPTER_NOT_IMPLEMENTED"
    )
    report = {
        "scope": "Read-only consistency audit; pytest and solver results are separate reports, not implied PASS.",
        "integration_head": git("rev-parse", "HEAD"),
        "main_comparison_commit": git("rev-parse", baseline),
        "origin_main_cached": git("rev-parse", "origin/main"),
        "remote_freshness": "NOT_VERIFIED: audit does not contact remote",
        "packages": packages,
        "source_lock": lock,
        "evidence": {
            key: evidence[key]
            for key in ("result", "counts", "warnings", "failures", "local_only_absent")
        },
        "network": network,
        "external_artifacts": artifact_results,
        "application_changes_from_main": application_diff,
        "historical_node_review_app_drift": historical_app_drift,
        "backend_v2": backend_v2,
        "operational_activation": "BLOCKED_BY_DATA",
    }
    failures = (
        lock["status"] == "FAIL"
        or evidence["result"] == "FAIL"
        or network["result"] == "FAIL"
        or application_diff
        or any(not item["integrated"] for item in packages.values())
        or any(item["status"] == "FAIL" for item in artifact_results)
    )
    report["verdict"] = (
        "BLOCKED_BY_DATA_INTEGRITY"
        if failures
        else "DATA_INTEGRATION_READY_WITH_CONDITIONS"
    )
    return report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--external-root", type=Path, action="append", default=[])
    parser.add_argument("--pbf", type=Path)
    parser.add_argument("--json", type=Path)
    args = parser.parse_args()
    result = audit(args.external_root, args.pbf)
    content = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if args.json:
        args.json.write_text(content, encoding="utf-8", newline="\n")
    print(content, end="")
    return 1 if result["verdict"] == "BLOCKED_BY_DATA_INTEGRITY" else 0


if __name__ == "__main__":
    raise SystemExit(main())
