"""Read-only regression of the current F5 core against the locked BASE CONTROL evidence.

The historical evidence ``evidence/base-control-milp-v1.json`` (recorded 2026-12-04 by
``research_base``) is never rewritten here. This module re-solves the hash-pinned BASE
input with the current ``milp.solve_plan`` and reports two separate facts:

* result:          ``RESULT_EQUIVALENT`` when status, assignments, opened trips,
                   metrics, validator output and the exact scaled objective are
                   identical to the evidence; otherwise ``RESULT_CHANGED``.
* implementation:  ``IMPLEMENTATION_HASH_CHANGED`` when any file the evidence hashed
                   differs from the current file (listed per file), otherwise
                   ``IMPLEMENTATION_HASH_UNCHANGED``.

An equal result does not make a changed implementation hash "match"; both are stated.
"""

import hashlib
import json
from pathlib import Path, PurePath
from typing import Any

from .milp import solve_plan
from .research_base import load_base

EVIDENCE = Path("services/optimizer/evidence/base-control-milp-v1.json")
# sha256 of the committed evidence bytes (commit fa0381d); guards against rewrites.
EVIDENCE_SHA256 = "1a9a54a1385e6964df2bb718cec0fc129b49e7f63cf7c60337fc77aec769d218"
RESULT_FIELDS = (
    "contract_version",
    "scenario_id",
    "data_status",
    "solve_status",
    "assignments",
    "opened_trip_costs",
    "metrics",
    "diagnostics",
    "verification",
)
EXECUTION_FIELDS = ("seed", "time_budget_s", "objective_scale", "objective_scaled")


def _sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def repo_relative_posix(path: PurePath, root: PurePath) -> str:
    """``path`` relative to the repository ``root`` with ``/`` separators.

    Evidence files record this string, so it must be identical on Windows and Linux and
    must not reveal the machine: never absolute, no drive letter, no backslash, no
    ``..``. A path outside ``root`` is an error, not a fallback to the absolute path.
    """
    relative = path.relative_to(root)  # ValueError when outside root
    text = relative.as_posix()
    if "\\" in text or ".." in relative.parts or relative.is_absolute() or ":" in text:
        raise ValueError(f"not a portable repo-relative path: {text!r}")
    return text


def result_projection(result: dict[str, Any]) -> dict[str, Any]:
    """The deterministic part of a solve result (no timing, platform or node counts)."""
    out = {key: result[key] for key in RESULT_FIELDS}
    out["execution"] = {key: result["execution"][key] for key in EXECUTION_FIELDS}
    return out


def result_sha256(result: dict[str, Any]) -> str:
    blob = json.dumps(
        result_projection(result), sort_keys=True, separators=(",", ":")
    ).encode()
    return _sha256(blob)


def compare(root: Path) -> dict[str, Any]:
    evidence_bytes = (root / EVIDENCE).read_bytes()
    evidence_sha = _sha256(evidence_bytes)
    if evidence_sha != EVIDENCE_SHA256:
        raise ValueError("locked BASE evidence file was modified; refusing to compare")
    evidence = json.loads(evidence_bytes)
    payload, external, loading, input_hashes = load_base(root)  # verifies input hashes
    current = solve_plan(
        payload,
        external_checks=external,
        icd_loading_checks=loading,
        allow_synthetic=True,
    )
    recorded_inputs = evidence["evidence"]["source_artifact_sha256"]
    recorded_impl = evidence["evidence"]["implementation_sha256"]
    package = Path(__file__).parent
    current_impl = {
        name: _sha256((package / name).read_bytes()) for name in sorted(recorded_impl)
    }
    changed = sorted(n for n in recorded_impl if recorded_impl[n] != current_impl[n])
    old_digest, new_digest = result_sha256(evidence), result_sha256(current)
    return {
        "base_evidence": {
            "path": repo_relative_posix(root / EVIDENCE, root),
            "sha256": evidence_sha,
        },
        "input": {
            "status": (
                "INPUT_EQUIVALENT"
                if dict(input_hashes) == recorded_inputs
                else "INPUT_CHANGED"
            ),
            "artifact_sha256": dict(sorted(input_hashes.items())),
        },
        "result": {
            "status": (
                "RESULT_EQUIVALENT" if old_digest == new_digest else "RESULT_CHANGED"
            ),
            "fields": list(RESULT_FIELDS)
            + [f"execution.{k}" for k in EXECUTION_FIELDS],
            "recorded_sha256": old_digest,
            "current_sha256": new_digest,
            "total_cost_vnd": current["metrics"]["total_cost_vnd"],
            "total_co2e_kg": current["metrics"]["total_co2e_kg"],
        },
        "implementation": {
            "status": (
                "IMPLEMENTATION_HASH_CHANGED"
                if changed
                else "IMPLEMENTATION_HASH_UNCHANGED"
            ),
            "changed_files": changed,
            "recorded_sha256": recorded_impl,
            "current_sha256": current_impl,
        },
        "solver_version": {
            "recorded": evidence["solver_version"],
            "current": current["solver_version"],
        },
    }
