"""TV2-DATA-INTEGRATION: cross-package compatibility checks after merging DATA-13/18, 18P, ROAD-FINAL, ROAD-LEGAL,
DATA-19 and DATA-20A into one branch.

Read-only. The test changes no data. It checks that integration kept every review status as published, that nothing
unapproved is marked ready or approved, that IDs agree across packages, that the BASE inputs TV1/TV5 consume are
byte-identical to the BASE pinned on main (b35907d), and that no LOCAL_ONLY evidence is tracked by Git.

The TV1 Monte Carlo probe (DATA-19 -> mc-time-model.v1) runs only when TV2_TV1_OPTIMIZER_SRC points at a TV1 checkout
of services/optimizer/src that provides simulation.validate_time_model (TV1-10, not on main). Otherwise it is SKIPPED,
never PASS.
"""
from __future__ import annotations

import csv
import hashlib
import json
import os
import subprocess
import sys
from collections import Counter
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
RES = ROOT / "data/research"
TIME = RES / "time-parameters-v1-2026-12-08"
EMIS = RES / "emission-factors-v1-2026-12-08"
NODE = RES / "node-coordinate-review-v1-2026-12-10"
FINAL = RES / "road-final-review-v1-2026-12-10"
LEGAL = RES / "road-legal-review-v1-2026-12-10"
BASE_RUN = "data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/"

# SHA-256 of the BASE inputs on origin/main b35907d (TV1 BASE control, backend trust pin manifestSha256).
BASE_PINS = {
    BASE_RUN + "manifest.json": "fc3e23a7981204816446db86a5fdba9edbfab9cc157a3c24616e2ccaa5a8f15a",
    BASE_RUN + "f5_input.json": "0afcf30a84cb44aabe048ed3e40180d52b29c654d2640e6e280c0433c364a524",
    BASE_RUN + "tv1_parameters.approved.csv": "4e67be6f5e5832c84af7f73d05a15054adad24ae62ae6abddeac55199e8a466c",
    BASE_RUN + "tv1_input.approved.json": "aee8c83aab74cfb390d21a6d74b924d664900a9a93ac9aace53768bddf3abf04",
    "data/research/provenance-recovery-v1-2026-11-24/recovered_originals.zip":
        "cf2a6c8fb3e18183c89abddc033c12233e28deed9a4eb37e9633f28fd13ff54a",
    "services/optimizer/evidence/base-control-milp-v1.json":
        "1a9a54a1385e6964df2bb718cec0fc129b49e7f63cf7c60337fc77aec769d218",
}
GRAPH_SHA = "63115a4f3c41e1bd25916cc789182942b2f2443ecfeef0bf1d67372ae2787c16"


def rows(path: Path) -> list[dict]:
    with path.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def manifest(pkg: Path) -> dict:
    return json.loads((pkg / "manifest.json").read_text(encoding="utf-8"))


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


# ---------------------------------------------------------------- status preservation
def test_node_review_statuses_preserved():
    nodes = {r["node_id"]: r for r in rows(NODE / "coordinate_decisions.csv")}
    assert len(nodes) == 12
    assert {r["verification_status"] for r in nodes.values()} == {"PENDING"}
    assert {r["logistics_ready"] for r in nodes.values()} == {"false"}
    assert nodes["PORT001_BERTH"]["source_status"] == "OFFICIAL_DOCUMENT_DERIVED"
    for kcn in ("KCN005", "KCN006"):
        assert nodes[kcn]["source_status"] == "USER_SELECTED_NO_PRIMARY_SOURCE"


def test_road_final_counts_preserved():
    review = rows(FINAL / "route_review.csv")
    assert len(review) == 16
    assert Counter(r["review_label"] for r in review) == {
        "UNVERIFIED": 7, "RESTRICTED": 7, "BLOCKED_ORIGIN_CONNECTOR": 2}
    assert "VERIFIED" not in {r["review_label"] for r in review}
    assert {r["verification_status"] for r in review} == {"PENDING"}
    assert {r["operational_status"] for r in review} == {"NEEDS_VERIFICATION"}
    assert {r["logistics_ready"] for r in review} == {"false"}


def test_road_legal_kcn_checks_preserved():
    status = {(r["node_id"], r["check"].split(" ")[0]): r["status"].split(" ")[0]
              for r in rows(LEGAL / "kcn_checks.csv")}
    assert status[("KCN004", "access=no")] == "UNVERIFIED"
    assert status[("KCN004", "HICT")] == "RESTRICTED"
    assert status[("KCN005", "gate")] == "UNVERIFIED"  # gate / access right not verified
    assert status[("KCN005", "HICT")] == "RESTRICTED"
    assert status[("KCN006", "connector")] == "BLOCKED_ORIGIN_CONNECTOR"  # connector not operational
    assert "VERIFIED" not in set(status.values())


def test_data19_not_operational_and_not_approved():
    m = manifest(TIME)
    assert m["package_status"] == "CANDIDATE_PENDING_REVIEW"
    assert m["approved"] is False and m["activated_on_backend"] is False
    assert m["logistics_ready"] is False and m["operational_mc_ready"] is False
    assert m["real_verified_values"] == 0
    params = rows(TIME / "time_parameters.csv")
    assert "REAL_VERIFIED" not in {r["data_status"] for r in params}
    delay = [r for r in params if r["mc_component"] == "barge_departure_delay_h"]
    assert delay and {r["data_status"] for r in delay} == {"MISSING"}
    assert {r["parameter_value"] for r in delay} <= {""}
    # season labels are not mapped to the TV1 enum (PENDING TV5 approval)
    assert {r["season"] for r in params} <= {"", "UNSPECIFIED"}


def test_data20a_candidate_mode_a_only():
    m = manifest(EMIS)
    assert m["package_status"] == "CANDIDATE_PENDING_REVIEW"
    assert m["approved"] is False and m["activated_on_backend"] is False and m["logistics_ready"] is False
    mapping = {r["f5_path"]: r for r in rows(EMIS / "f5_field_mapping.csv")}
    assert mapping["model.trips[].(no emission field)"]["representable_now"] == "NO"
    assert mapping["model.pairs[].kgco2e"]["representable_now"] == "YES (Mode A only)"


def test_data20a_f5_paths_exist_in_f5_schema():
    """Every input path DATA-20A maps to F5 exists in the F5 input schema on this branch; trips carry no emission field."""
    schema = json.loads((ROOT / "services/optimizer/src/bargelink_optimizer/f5-input.schema.json")
                        .read_text(encoding="utf-8"))
    text = json.dumps(schema)
    for field in ("truck_kgco2e", "kgco2e", "emission_cap_kgco2e"):
        assert f'"{field}"' in text

    def trip_props(o):
        if isinstance(o, dict):
            if "properties" in o and "departure_at" in o["properties"]:
                yield set(o["properties"])
            for v in o.values():
                yield from trip_props(v)
        elif isinstance(o, list):
            for v in o:
                yield from trip_props(v)

    props = list(trip_props(schema))
    assert props and all(not any("co2" in p for p in s) for s in props)


# ---------------------------------------------------------------- identities / foreign keys
def test_route_endpoints_are_reviewed_nodes():
    node_ids = {r["node_id"] for r in rows(NODE / "coordinate_decisions.csv")}
    for path in (ROOT / "data/processed/routes.csv", FINAL / "route_review.csv"):
        for r in rows(path):
            assert r["origin_id"] in node_ids, (path.name, r["route_id"])
            assert r["dest_id"] in node_ids, (path.name, r["route_id"])
    route_ids = {r["route_id"] for r in rows(ROOT / "data/processed/routes.csv")}
    assert {r["route_id"] for r in rows(FINAL / "route_review.csv")} == route_ids


def test_routes_keep_contract_graph():
    assert {r["graph_sha256"] for r in rows(ROOT / "data/processed/routes.csv")} == {GRAPH_SHA}


def test_time_model_keys_match_node_identities():
    kcn = {r["node_id"] for r in rows(NODE / "coordinate_decisions.csv") if r["node_id"].startswith("KCN")}
    road = {r["mc_key"] for r in rows(TIME / "time_parameters.csv")
            if r["mc_component"] == "road_transit_h" and r["ready_for_mc"] == "SYNTHETIC_ONLY"}
    assert road == kcn


# ---------------------------------------------------------------- BASE and distribution
@pytest.mark.parametrize("rel", sorted(BASE_PINS))
def test_base_inputs_unchanged(rel):
    assert sha(ROOT / rel) == BASE_PINS[rel]


def test_no_local_only_evidence_is_tracked():
    tracked = set(subprocess.run(["git", "ls-files", "data/research"], cwd=ROOT, capture_output=True,
                                 text=True, check=True).stdout.splitlines())
    declared = []
    for pkg in sorted(RES.iterdir()):
        mf = pkg / "manifest.json"
        if not mf.is_file():
            continue
        files = (json.loads(mf.read_text(encoding="utf-8")).get("local_only_evidence") or {}).get("files") or {}
        declared.extend(files)
    assert declared
    assert not tracked & set(declared)


# ---------------------------------------------------------------- optional TV1 Monte Carlo probe
TV1_SRC = os.environ.get("TV2_TV1_OPTIMIZER_SRC")


def candidate_time_model(label: str) -> dict:
    groups: dict = {}
    for r in rows(TIME / "time_parameters.csv"):
        if r["ready_for_mc"] != "SYNTHETIC_ONLY":
            continue
        groups.setdefault(r["mc_component"], {})[r["mc_key"]] = {
            "family": r["distribution_family"], **json.loads(r["parameter_value"]),
            "status": "synthetic", "source_ref": r["parameter_id"],
            "reason": "SYNTHETIC scenario assumption (DATA-19), not measured"}
    return {"schema": "mc-time-model.v1", "data_status": "synthetic", "origin": "DATA-19 integration probe",
            "reason": "compatibility probe only, not approved", "seasons": {label: groups}}


@pytest.mark.skipif(not TV1_SRC, reason="TV2_TV1_OPTIMIZER_SRC not set: TV1-10 simulation.py is not on main")
def test_data19_against_tv1_mc_time_model_v1():
    sys.path.insert(0, TV1_SRC)
    from bargelink_optimizer import http_v2
    from bargelink_optimizer import simulation as sim
    from bargelink_optimizer.research_base import load_base

    with pytest.raises(ValueError, match="no aliases"):
        sim.validate_time_model(candidate_time_model("UNSPECIFIED"), allow_synthetic=True)
    with pytest.raises(ValueError, match="synthetic opt-in"):
        sim.validate_time_model(candidate_time_model("dry"), allow_synthetic=False)
    for label in ("dry", "wet", "all_year"):
        _, digest = sim.validate_time_model(candidate_time_model(label), allow_synthetic=True)
        assert digest not in http_v2.APPROVED_TIME_MODEL_SHA256
    payload, _, _, _ = load_base(ROOT)
    with pytest.raises(sim.InsufficientDataError, match="barge_departure_delay_h"):
        sim.estimate_pair_risk(payload, candidate_time_model("dry"), season="dry", seed=1,
                               n_samples=1000, allow_synthetic=True)
