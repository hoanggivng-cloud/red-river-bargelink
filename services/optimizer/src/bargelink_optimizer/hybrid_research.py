"""Offline, read-only registry of the TV2 hybrid research scenarios (hybrid-v1).

Research only. The package is semi-synthetic, NOT_VERIFIED_RESEARCH_ONLY and
logistics_ready=false. This module:

* knows the 30 scenarios only through the explicit ``SCENARIO_IDS`` allowlist;
  callers never pass a filesystem path, only an allowlisted identifier;
* verifies the pinned manifest hash, every scenario file against the manifest
  and the scenario index, and the TV1 run evidence against pinned hashes;
* reports a scenario rejected by TV1 admission as rejected, with the actual
  reason, and never falls back to BASE CONTROL or to another scenario;
* is not wired to any HTTP route. ``http_v2`` still admits only the pinned
  BASE CONTROL scenario.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
from pathlib import Path
from typing import Any

from . import f5_input, multiobjective

PACKAGE_ID = "hybrid-scenarios-v1-2026-12-11"
PACKAGE_DIR = f"data/research/{PACKAGE_ID}"
SCENARIO_VERSION = "hybrid-v1"
PACKAGE_STATUS = "RESEARCH_ONLY_NOT_VERIFIED"
MANIFEST_SHA256 = "a68c06f1f6bedd22f5ee7fe8d7c889e29c31bfd5b37ff38ed07382b5f45e40a3"
# Run evidence is not produced by the builder, so the manifest does not pin it.
EVIDENCE_SHA256 = {
    "solver_results.csv": (
        "e602bd33221eaa5650ca849910d379507ce22ebcf2f6d63d9bf106ceb901541a"
    ),
    "tv1_compat.json": (
        "aae1870bf23c6322733b4c63ea559b7473518403a4c0d0783000b93eee6a1056"
    ),
}
EVIDENCE_TV1_REF = "12932aaa2c3f"
SCENARIO_IDS: tuple[str, ...] = (
    "HYB_LOW_DRY_R1",
    "HYB_LOW_DRY_R2",
    "HYB_LOW_DRY_R3",
    "HYB_LOW_DRY_R4",
    "HYB_LOW_DRY_R5",
    "HYB_LOW_WET_R1",
    "HYB_LOW_WET_R2",
    "HYB_LOW_WET_R3",
    "HYB_LOW_WET_R4",
    "HYB_LOW_WET_R5",
    "HYB_MEDIUM_DRY_R1",
    "HYB_MEDIUM_DRY_R2",
    "HYB_MEDIUM_DRY_R3",
    "HYB_MEDIUM_DRY_R4",
    "HYB_MEDIUM_DRY_R5",
    "HYB_MEDIUM_WET_R1",
    "HYB_MEDIUM_WET_R2",
    "HYB_MEDIUM_WET_R3",
    "HYB_MEDIUM_WET_R4",
    "HYB_MEDIUM_WET_R5",
    "HYB_HIGH_DRY_R1",
    "HYB_HIGH_DRY_R2",
    "HYB_HIGH_DRY_R3",
    "HYB_HIGH_DRY_R4",
    "HYB_HIGH_DRY_R5",
    "HYB_HIGH_WET_R1",
    "HYB_HIGH_WET_R2",
    "HYB_HIGH_WET_R3",
    "HYB_HIGH_WET_R4",
    "HYB_HIGH_WET_R5",
)
SCENARIO_FILES = (
    "f5_input.json",
    "tv1_prechecks.json",
    "time_model.mc.json",
    "mc_pair_risk.json",
    "scenario.json",
)
INDEX_HASH_COLUMNS = {
    "f5_input.json": "f5_input_sha256",
    "tv1_prechecks.json": "prechecks_sha256",
    "time_model.mc.json": "time_model_sha256",
    "scenario.json": "scenario_sha256",
}
MODES = ("cheapest", "balanced", "green")
# Fields of solver_results.csv that a re-run must reproduce exactly.
COMPARED_FIELDS = (
    "solve_status",
    "total_cost_vnd",
    "total_co2e_kg",
    "road_lots",
    "barge_lots",
    "trips_opened",
    "chartered_opened",
    "violations",
)


class HybridResearchError(ValueError):
    """A pinned artifact is missing, altered or out of scope."""


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise HybridResearchError(message)


def _sha256(content: bytes) -> str:
    return hashlib.sha256(content).hexdigest()


def _read(root: Path, relative: str, expected_sha256: str) -> bytes:
    path = Path(root) / PACKAGE_DIR / relative
    try:
        content = path.read_bytes()
    except FileNotFoundError as error:
        raise HybridResearchError(f"missing research artifact: {relative}") from error
    _require(
        _sha256(content) == expected_sha256,
        f"research artifact hash mismatch: {relative}",
    )
    return content


def _scenario_id(value: Any) -> str:
    _require(
        isinstance(value, str) and value in SCENARIO_IDS,
        "unknown hybrid research scenario",
    )
    return value


def load_manifest(root: Path) -> dict[str, Any]:
    manifest = json.loads(_read(root, "manifest.json", MANIFEST_SHA256))
    _require(
        manifest.get("package_id") == PACKAGE_ID
        and manifest.get("scenario_version") == SCENARIO_VERSION
        and manifest.get("status") == PACKAGE_STATUS
        and manifest.get("scenario_count") == len(SCENARIO_IDS),
        "hybrid manifest scope mismatch",
    )
    expected = {
        f"scenarios/{sid}/{name}" for sid in SCENARIO_IDS for name in SCENARIO_FILES
    }
    outputs = manifest.get("outputs", {})
    _require(
        expected <= set(outputs)
        and {key for key in outputs if key.startswith("scenarios/")} == expected,
        "hybrid manifest scenario files mismatch",
    )
    return manifest


def _csv_rows(content: bytes) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(content.decode("utf-8"))))


def _evidence(root: Path) -> tuple[dict[str, list[dict[str, str]]], dict[str, Any]]:
    rows = _csv_rows(
        _read(root, "solver_results.csv", EVIDENCE_SHA256["solver_results.csv"])
    )
    compat = json.loads(
        _read(root, "tv1_compat.json", EVIDENCE_SHA256["tv1_compat.json"])
    )
    _require(
        compat.get("tv1_ref") == EVIDENCE_TV1_REF
        and all(row["tv1_ref"] == EVIDENCE_TV1_REF for row in rows),
        "hybrid run evidence TV1 reference mismatch",
    )
    by_scenario: dict[str, list[dict[str, str]]] = {}
    for row in rows:
        by_scenario.setdefault(_scenario_id(row["scenario_id"]), []).append(row)
    _require(set(by_scenario) == set(SCENARIO_IDS), "hybrid run evidence incomplete")
    return by_scenario, compat["runs"]


def _admission(rows: list[dict[str, str]]) -> dict[str, Any]:
    if len(rows) == 1 and rows[0]["prepare_problem"] == "REJECTED":
        return {
            "status": "REJECTED",
            "reason": rows[0]["admission_detail"],
            "classification": rows[0]["classification"],
        }
    _require(
        sorted(row["mode"] for row in rows) == sorted(MODES)
        and all(row["prepare_problem"] == "PASS" for row in rows),
        "hybrid run evidence has an unexpected shape",
    )
    return {"status": "ADMITTED", "reason": None, "classification": None}


def load_registry(root: Path) -> list[dict[str, Any]]:
    """Return verified metadata for the 30 allowlisted scenarios, in order."""
    manifest = load_manifest(root)
    outputs = manifest["outputs"]
    index = {
        row["scenario_id"]: row
        for row in _csv_rows(
            _read(root, "scenario_index.csv", outputs["scenario_index.csv"])
        )
    }
    _require(
        set(index) == set(SCENARIO_IDS) and len(index) == len(SCENARIO_IDS),
        "hybrid scenario index does not match the allowlist",
    )
    evidence, _ = _evidence(root)
    registry = []
    for sid in SCENARIO_IDS:
        row = index[sid]
        hashes = {name: outputs[f"scenarios/{sid}/{name}"] for name in SCENARIO_FILES}
        for name, column in INDEX_HASH_COLUMNS.items():
            _require(row[column] == hashes[name], f"index hash mismatch: {sid}/{name}")
        scenario = json.loads(
            _read(root, f"scenarios/{sid}/scenario.json", hashes["scenario.json"])
        )
        _require(
            scenario["scenario_id"] == sid
            and scenario["package_id"] == PACKAGE_ID
            and scenario["logistics_ready"] is False
            and scenario["verification_status"] == "NOT_VERIFIED_RESEARCH_ONLY"
            and len(scenario["shipments"]) == int(row["lots"]),
            f"hybrid scenario scope mismatch: {sid}",
        )
        admission = _admission(evidence[sid])
        _require(
            (admission["status"] == "ADMITTED")
            == (row["classification_tv2"] == "ADMISSIBLE_EXPECTED"),
            f"TV2 expectation and TV1 evidence disagree: {sid}",
        )
        registry.append(
            {
                "scenario_id": sid,
                "demand_tier": row["demand_level"],
                "season": row["season"],
                "condition": {
                    "data19_season_id": scenario["season_mapping"]["data19_season_id"],
                    "mapping_status": scenario["season_mapping"]["status"],
                },
                "seed": int(row["random_seed"]),
                "replicate": int(row["replicate"]),
                "week_start_utc": row["week_start_utc"],
                "shipment_count": int(row["lots"]),
                "container_count": int(row["containers"]),
                "teu": int(row["generated_teu"]),
                "target_teu": int(row["target_teu"]),
                "trip_count": int(row["trips"]),
                "pair_count": int(row["pairs"]),
                "eligible_pair_count": int(row["eligible_pairs"]),
                "lots_without_barge_option": int(row["lots_without_barge_option"]),
                "admission": admission,
                "evidence": {
                    "tv1_ref": EVIDENCE_TV1_REF,
                    "modes": {
                        r["mode"]: {field: r[field] for field in COMPARED_FIELDS}
                        for r in evidence[sid]
                        if r["mode"]
                    },
                },
                "provenance": {
                    "package_id": PACKAGE_ID,
                    "scenario_version": SCENARIO_VERSION,
                    "package_status": PACKAGE_STATUS,
                    "data_status": scenario["data_status"],
                    "verification_status": scenario["verification_status"],
                    "logistics_ready": False,
                    "manifest_sha256": MANIFEST_SHA256,
                    "file_sha256": hashes,
                },
            }
        )
    return registry


def load_scenario(root: Path, scenario_id: Any) -> dict[str, Any]:
    """Load and verify the five files of one allowlisted scenario."""
    sid = _scenario_id(scenario_id)
    outputs = load_manifest(root)["outputs"]
    files = {
        name: json.loads(
            _read(root, f"scenarios/{sid}/{name}", outputs[f"scenarios/{sid}/{name}"])
        )
        for name in SCENARIO_FILES
    }
    _require(
        files["f5_input.json"]["scenario_id"] == sid
        and files["f5_input.json"]["data_status"] == "synthetic"
        and files["tv1_prechecks.json"]["scenario_id"] == sid,
        f"hybrid scenario payload mismatch: {sid}",
    )
    return files


def _plan_counts(result: dict[str, Any], payload: dict[str, Any]) -> dict[str, str]:
    """Same counting rules as the TV2 package's run_tv1_compat.py."""
    plan = result.get("plan") or {}
    assignments = plan.get("assignments") or []
    road = sum(1 for row in assignments if row.get("option") == "ROAD")
    used = {row.get("trip_id") for row in assignments if row.get("option") != "ROAD"}
    chartered = {trip["id"] for trip in payload["model"]["trips"] if trip["chartered"]}
    metrics = plan.get("metrics") or {}
    violations = (plan.get("verification") or {}).get("violations")
    values = {
        "solve_status": result["status"],
        "total_cost_vnd": metrics.get("total_cost_vnd", ""),
        "total_co2e_kg": metrics.get("total_co2e_kg", ""),
        "road_lots": road if assignments else "",
        "barge_lots": len(assignments) - road if assignments else "",
        "trips_opened": len(used) if assignments else "",
        "chartered_opened": len(used & chartered) if assignments else "",
        "violations": "" if violations is None else len(violations),
    }
    return {key: str(value) for key, value in values.items()}


def _jsonable(value: Any) -> Any:
    return json.loads(json.dumps(value, default=str))


def solve_scenario_modes(
    files: dict[str, Any],
    modes: tuple[str, ...],
    time_budget_s: int,
) -> dict[str, Any] | str:
    """TV1 admission then solve_mode for verified scenario files.

    Returns the raw solve_mode result per mode, or the admission rejection
    message. Nothing is substituted for a rejected scenario.
    """
    _require(bool(modes) and all(mode in MODES for mode in modes), "unknown mode")
    payload = files["f5_input.json"]
    prechecks = files["tv1_prechecks.json"]
    f5_input.validate_payload(payload, allow_synthetic=True)
    try:
        f5_input.prepare_problem(
            payload,
            prechecks["external_checks"],
            prechecks["icd_loading_checks"],
            allow_synthetic=True,
        )
    except ValueError as error:
        return str(error)
    parameters = prechecks["solver_mode_parameters"]
    results = {}
    for mode in modes:
        options: dict[str, Any] = {}
        if mode == "balanced":
            options["epsilon_kgco2e"] = parameters["epsilon_kgco2e"]
        if mode == "green":
            options["delta_vnd"] = parameters["delta_vnd"]
        results[mode] = multiobjective.solve_mode(
            payload,
            external_checks=prechecks["external_checks"],
            icd_loading_checks=prechecks["icd_loading_checks"],
            mode=mode,
            allow_synthetic=True,
            time_budget_s=time_budget_s,
            **options,
        )
    return results


def run_scenario(
    root: Path,
    scenario_id: Any,
    *,
    modes: tuple[str, ...] = MODES,
    time_budget_s: int = 45,
) -> dict[str, Any]:
    """Run TV1 admission and solve_mode offline for one scenario.

    A TV1 admission rejection is returned as ``REJECTED`` with its message;
    no mode is solved and nothing else is substituted.
    """
    sid = _scenario_id(scenario_id)
    _require(bool(modes) and all(mode in MODES for mode in modes), "unknown mode")
    files = load_scenario(root, sid)
    results = solve_scenario_modes(files, modes, time_budget_s)
    if isinstance(results, str):
        return {
            "scenario_id": sid,
            "admission": {"status": "REJECTED", "reason": results},
            "runs": {},
        }
    payload = files["f5_input.json"]
    runs = {
        mode: {
            "counts": _plan_counts(result, payload),
            "objective": _jsonable(result.get("objective")),
            "summary": _jsonable(result.get("summary")),
        }
        for mode, result in results.items()
    }
    return {
        "scenario_id": sid,
        "admission": {"status": "ADMITTED", "reason": None},
        "runs": runs,
    }


def compare_with_evidence(root: Path, run: dict[str, Any]) -> list[str]:
    """List every difference between a re-run and the pinned TV1 evidence."""
    sid = _scenario_id(run["scenario_id"])
    evidence, compat = _evidence(root)
    expected = _admission(evidence[sid])
    differences = []
    if run["admission"]["status"] != expected["status"]:
        differences.append(f"admission status {run['admission']['status']}")
    if expected["status"] == "REJECTED":
        if run["admission"]["reason"] != expected["reason"]:
            differences.append("admission reason differs")
        return differences
    rows = {row["mode"]: row for row in evidence[sid]}
    for mode, result in run["runs"].items():
        for field in COMPARED_FIELDS:
            if result["counts"][field] != rows[mode][field]:
                differences.append(f"{mode}.{field}")
        pinned = compat[f"{sid}/{mode}"]
        for key in ("objective", "summary"):
            if result[key] != pinned[key]:
                differences.append(f"{mode}.{key}")
    return differences


PREVIEW_PATH = "apps/frontend/src/data/research/hybrid/hybrid-research-preview.v1.json"


def export_preview(root: Path) -> dict[str, Any]:
    """Deterministic research preview for the frontend: metadata and pinned
    evidence counts only. It holds no assignment and is not a plan."""
    return {
        "format": "hybrid-research-preview.v1",
        "package_id": PACKAGE_ID,
        "scenario_version": SCENARIO_VERSION,
        "package_status": PACKAGE_STATUS,
        "logistics_ready": False,
        "manifest_sha256": MANIFEST_SHA256,
        "evidence_tv1_ref": EVIDENCE_TV1_REF,
        "evidence_sha256": EVIDENCE_SHA256,
        "generator": "bargelink_optimizer.hybrid_research.export_preview",
        "scope": (
            "Offline research preview of semi-synthetic scenarios. Not a plan, "
            "not operational data, not exposed through an HTTP API."
        ),
        "scenarios": load_registry(root),
    }


def preview_bytes(root: Path) -> bytes:
    text = json.dumps(export_preview(root), ensure_ascii=False, indent=2) + "\n"
    return text.encode("utf-8")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo-root", type=Path, required=True)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--list", action="store_true")
    group.add_argument("--scenario", choices=SCENARIO_IDS)
    group.add_argument(
        "--write-preview",
        action="store_true",
        help=f"write {PREVIEW_PATH} from the verified registry",
    )
    args = parser.parse_args()
    if args.write_preview:
        target = args.repo_root / PREVIEW_PATH
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(preview_bytes(args.repo_root))
        return
    if args.list:
        output: Any = load_registry(args.repo_root)
    else:
        run = run_scenario(args.repo_root, args.scenario)
        output = {**run, "differences": compare_with_evidence(args.repo_root, run)}
    print(json.dumps(output, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
