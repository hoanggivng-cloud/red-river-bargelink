"""Read-only TV2 integration probe against a specified optimizer checkout.

Run each checkout in a fresh process; never copy TV1 code or approve a time model.
Only --json writes a report. Dataset and optimizer files are never written.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import subprocess
import sys
from copy import deepcopy
from pathlib import Path


def probe(root: Path, optimizer_root: Path) -> dict:
    src = optimizer_root / "services/optimizer/src"
    sys.path.insert(0, str(src))
    from bargelink_optimizer.f5_input import prepare_problem
    from bargelink_optimizer.milp import solve_plan
    from bargelink_optimizer.research_base import load_base

    payload, external, loading, hashes = load_base(root)
    options = {
        "external_checks": external,
        "icd_loading_checks": loading,
        "allow_synthetic": True,
    }
    result = solve_plan(payload, **options)
    assert result["solve_status"] == "OPTIMAL", result["solve_status"]
    assert result["metrics"] == {
        "total_cost_vnd": "152556800",
        "total_co2e_kg": "3000",
    }, result["metrics"]
    assert result["verification"]["violations"] == []
    rejected = []
    for case in (
        "missing_emission",
        "unknown_trip",
        "mode_b_trip_emission",
        "not_synthetic",
        "local_timestamp",
    ):
        bad = deepcopy(payload)
        if case == "missing_emission":
            del bad["model"]["shipments"][0]["truck_kgco2e"]
        elif case == "unknown_trip":
            bad["model"]["pairs"][0]["trip"] = "UNKNOWN_TRIP"
        elif case == "mode_b_trip_emission":
            bad["model"]["trips"][0]["kgco2e"] = 1
        elif case == "not_synthetic":
            bad["data_status"] = "real"
        else:
            bad["model"]["trips"][0]["departure_at"] = "2026-11-24T10:00:00"
        try:
            prepare_problem(bad, **options)
        except ValueError:
            rejected.append(case)
        else:
            raise AssertionError(f"Invalid input accepted: {case}")
    report = {
        "optimizer_head": subprocess.check_output(
            ["git", "-C", str(optimizer_root), "rev-parse", "HEAD"], text=True
        ).strip(),
        "implementation_sha256": {
            name: hashlib.sha256(
                (src / "bargelink_optimizer" / name).read_bytes()
            ).hexdigest()
            for name in ("milp.py", "f5_input.py", "simulation.py")
        },
        "base_input_sha256": hashes,
        "legacy_base": {
            "status": "PASS",
            "metrics": result["metrics"],
            "violations": result["verification"]["violations"],
            "solver_version": result["solver_version"],
        },
        "invalid_inputs_rejected": rejected,
        "multiobjective": {
            "status": "BLOCKED_BY_DEPENDENCY",
            "reason": "TV1 multiobjective implementation absent in this checkout",
        },
    }
    if (src / "bargelink_optimizer/multiobjective.py").is_file():
        from bargelink_optimizer.multiobjective import solve_mode

        modes = {}
        cases = (
            ("cheapest", {}, "151915200", "3360"),
            ("balanced", {"epsilon_kgco2e": 3024}, "152556800", "3000"),
            ("green", {"delta_vnd": 500000}, "152236000", "3180"),
        )
        for mode, policy, cost, emissions in cases:
            solved = solve_mode(payload, mode=mode, **policy, **options)
            assert solved["status"] == "OPTIMAL", solved["status"]
            summary = solved["summary"]
            assert summary["total_cost_vnd"] == cost, summary
            assert summary["total_co2e_kg"] == emissions, summary
            modes[mode] = {
                "status": "PASS",
                "policy": policy,
                "total_cost_vnd": cost,
                "total_co2e_kg": emissions,
            }
        report["multiobjective"] = {
            "status": "PASS",
            "modes": modes,
            "scope": "offline library, not Backend HTTP v2 E2E",
        }
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--repo-root", type=Path, default=Path(__file__).resolve().parents[1]
    )
    parser.add_argument("--optimizer-root", type=Path)
    parser.add_argument("--json", type=Path)
    args = parser.parse_args()
    result = probe(
        args.repo_root.resolve(), (args.optimizer_root or args.repo_root).resolve()
    )
    content = json.dumps(result, ensure_ascii=False, indent=2) + "\n"
    if args.json:
        args.json.write_text(content, encoding="utf-8", newline="\n")
    print(content, end="")


if __name__ == "__main__":
    main()
