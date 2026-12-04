"""Reproduce a real solve of the pinned approved BASE; never rewrite TV2 artifacts."""

import argparse
import hashlib
import json
import platform
from datetime import UTC, datetime
from pathlib import Path

from .f5_input import require
from .milp import solve_plan

RUN = (
    "data/research/research-dataset-v1-2026-11-24/runs/"
    "base-control-approved-v1-2026-11-24"
)
MANIFEST_SHA256 = "fc3e23a7981204816446db86a5fdba9edbfab9cc157a3c24616e2ccaa5a8f15a"
SCENARIO = "TV1_BASE_CONTROL_APPROVED_20261124"


def sha256(content):
    return hashlib.sha256(content).hexdigest()


def load_base(root: Path):
    directory = root / RUN
    manifest_bytes = (directory / "manifest.json").read_bytes()
    require(sha256(manifest_bytes) == MANIFEST_SHA256, "BASE manifest hash mismatch")
    manifest = json.loads(manifest_bytes)
    require(
        manifest["scenario_id"] == SCENARIO
        and manifest["research_approved"] is True
        and manifest["logistics_ready"] is False,
        "BASE manifest scope mismatch",
    )
    artifacts, hashes = {}, {"manifest.json": MANIFEST_SHA256}
    for name in [
        "decision.json",
        "f5_input.json",
        "tv1_input.approved.json",
        "validation.json",
        "verification.json",
        "run_manifest.json",
        "preparation.json",
    ]:
        content = (directory / name).read_bytes()
        hashes[name] = sha256(content)
        require(
            hashes[name] == manifest["sha256"][f"{RUN}/{name}"],
            f"BASE artifact hash mismatch: {name}",
        )
        artifacts[name] = json.loads(content)
    decision = artifacts["decision.json"]
    require(
        decision["status"] == "APPROVED_RESEARCH_ONLY"
        and decision["scenario_id"] == SCENARIO
        and decision["logistics_ready"] is False,
        "BASE decision scope mismatch",
    )
    payload = artifacts["f5_input.json"]
    wrapper = artifacts["tv1_input.approved.json"]
    require(
        payload["scenario_id"] == SCENARIO
        and payload
        == wrapper["f5_input"]
        == artifacts["preparation.json"]["f5_payload"],
        "BASE payload mismatch",
    )
    require(
        all(
            artifacts[name]["status"] == "PASS_RESEARCH_ONLY"
            for name in [
                "validation.json",
                "verification.json",
                "run_manifest.json",
                "preparation.json",
            ]
        ),
        "BASE precheck status mismatch",
    )
    return (
        payload,
        wrapper["external_checks"],
        artifacts["validation.json"]["icd_loading_checks"],
        hashes,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", type=Path, required=True)
    parser.add_argument("--solver-log", action="store_true")
    args = parser.parse_args()
    payload, external, loading, hashes = load_base(args.repo_root)
    result = solve_plan(
        payload,
        external_checks=external,
        icd_loading_checks=loading,
        allow_synthetic=True,
        solver_log=args.solver_log,
    )
    result["evidence"] = {
        "recorded_at_utc": datetime.now(UTC).isoformat(),
        "python_version": platform.python_version(),
        "platform": platform.platform(),
        "approval_scope": "APPROVED_RESEARCH_ONLY",
        "milp_executed": result["execution"]["solver_invoked"],
        "source_artifact_sha256": hashes,
        "implementation_sha256": {
            name: sha256(Path(__file__).with_name(name).read_bytes())
            for name in [
                "milp.py",
                "f5_input.py",
                "validator.py",
                "research_base.py",
                "f5-input.schema.json",
            ]
        },
    }
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
