"""Pinned experimental TLC overlay. No changes to MILP or frozen F5 schemas."""

import hashlib
import json
from copy import deepcopy
from fractions import Fraction
from pathlib import Path

import rfc8785

from .f5_input import assignment_values
from .hybrid_research import MANIFEST_SHA256
from .validator import validate_plan

MODEL_ID = "tlc-alignment-experimental-v1-2026-12-14"
ARTIFACT_SHA = "b79e7cd08e952401e4cd7492d14d1fbdf13877dc5deda3593a553695af7f8c65"
REGISTRY_SHA = "cc68eb2b6559ddba71fe2991297c358786e7505a707428d8a06f25f4cea768c4"
GROSS_REGISTRY_SHA = "5106ef7928eb7c8848547c9a71f6e88ac60605811734c1e72e52a58d0780df49"
PROFILE_SHA = "7eda9fd340ee29c935cd844e8516eac8b995866ce5c5fffcb6a8329a13c392f7"


def overlay(root: Path, original: dict, variant: str) -> dict:
    from .gross_admission import PROPOSED, effective_policy

    proposed = effective_policy() == PROPOSED
    directory = (
        root
        / "data/research"
        / MODEL_ID
        / ("gross-allocation-test-v1" if proposed else "multi-scenario-v1")
    )
    registry_bytes = (directory / "registry.json").read_bytes()
    if hashlib.sha256(registry_bytes).hexdigest() != (
        GROSS_REGISTRY_SHA if proposed else REGISTRY_SHA
    ):
        raise ValueError("Cost admission registry digest mismatch")
    registry = json.loads(registry_bytes)
    if proposed:
        implementation = hashlib.sha256(
            Path(__file__).with_name("gross_admission.py").read_bytes()
        ).hexdigest()
        if (
            registry.get("admissionPolicyVersion") != PROPOSED
            or registry.get("admissionPolicyImplementationSha256") != implementation
        ):
            raise ValueError("Registry/admission policy mismatch")
    elif registry.get("admissionPolicyVersion") not in (None, "gross-candidates.v1"):
        raise ValueError("Registry/admission policy mismatch")
    if (
        registry["registryVersion"] != "tlc-admission.v1"
        or registry["datasetVersion"] != "hybrid-v1"
        or registry["sourceManifestSha256"] != MANIFEST_SHA256
        or registry["profileManifestSha256"] != PROFILE_SHA
    ):
        raise ValueError("Cost admission registry version mismatch")
    sid = original["scenario_id"]
    entry = next((r for r in registry["scenarios"] if r["id"] == sid), None)
    if entry is None or entry["file"] != sid + ".json":
        raise ValueError("Scenario not admitted to experimental TLC registry")
    raw = (directory / entry["file"]).read_bytes()
    if hashlib.sha256(raw).hexdigest() != entry["sha256"]:
        raise ValueError("Scenario cost artifact changed")
    artifact = json.loads(raw)
    if (
        artifact["scenarioId"] != sid
        or artifact["datasetVersion"] != "hybrid-v1"
        or artifact["profileManifestSha256"] != PROFILE_SHA
        or artifact["sourceInputHash"] != entry["sourceInputHash"]
        or hashlib.sha256(rfc8785.dumps(original)).hexdigest()
        != entry["sourceInputHash"]
    ):
        raise ValueError(
            "Scenario/dataset/source hash differs from cost admission registry"
        )
    row = next((r for r in artifact["cases"] if r["variant"] == variant), None)
    if row is None:
        raise ValueError("Unknown experimental cost variant")
    if hashlib.sha256(rfc8785.dumps(row["input"])).hexdigest() != row["input_sha256"]:
        raise ValueError("Cost alignment input digest mismatch")
    return deepcopy(row["input"])


def comparison(payload, problem, result, epsilon):
    assignments = []
    for s in payload["model"]["shipments"]:
        cost, co2 = assignment_values(s)
        assignments.append(
            dict(
                shipment_id=s["id"],
                option="ROAD",
                trip_id=None,
                assignment_cost_vnd=str(cost),
                co2e_kg=str(co2),
                miss_probability=None,
            )
        )
    road = dict(
        assignments=assignments,
        opened_trip_costs=[],
        metrics=dict(
            total_cost_vnd=str(
                sum(Fraction(a["assignment_cost_vnd"]) for a in assignments)
            ),
            total_co2e_kg=str(sum(int(a["co2e_kg"]) for a in assignments)),
        ),
    )
    road["verification"] = validate_plan(
        problem,
        road,
        emission_cap_kgco2e=epsilon,
        cost_cap_vnd=result["reference"].get("cost_cap_vnd"),
    )
    delta = None
    if result["plan"] is not None:
        c0 = Fraction(road["metrics"]["total_cost_vnd"])
        c = Fraction(result["plan"]["metrics"]["total_cost_vnd"])
        e0 = int(road["metrics"]["total_co2e_kg"])
        e = int(result["plan"]["metrics"]["total_co2e_kg"])
        delta = dict(
            vnd=str(c0 - c),
            percent=str(float(100 * (c0 - c) / c0)) if c0 else None,
            co2e_kg=str(e0 - e),
            co2e_percent=str(100 * (e0 - e) / e0) if e0 else None,
        )
    return dict(
        cost_model_id=MODEL_ID,
        status="EXPERIMENTAL_RESEARCH_ONLY",
        all_road=road,
        delta=delta,
        heuristic=None,
        heuristic_status="NOT_IMPLEMENTED",
        co2_scope="Hybrid transport WTW only; handling/storage emissions MISSING",
    )
