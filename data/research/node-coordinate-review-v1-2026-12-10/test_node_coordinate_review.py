"""DATA-18R/18C node coordinate review package checks (tests 1-16). Read-only."""
import csv
import hashlib
import json
import math
import re
import subprocess
from pathlib import Path

import pytest

PKG = Path(__file__).resolve().parent
ROOT = PKG.parents[2]
EV = PKG / "evidence"
IDS = ["KCN001", "KCN002", "KCN003", "KCN004", "KCN005", "KCN006", "KCN007", "KCN008",
       "ICD001_GATE", "ICD001_BERTH", "PORT001_GATE", "PORT001_BERTH"]
BASE_COMMIT = "8b319a4"
PROTECTED = [
    "data/processed/",
    "data/research/identity-routing-v1-2026-11-22/",
    "data/road_routing/",
    "data/source_registry.csv",
    "data/param_catalog.csv",
    "data/research/source-lock-v2-2026-12-10/",
    "data/research/road-access-v1-2026-11-23/",
    "data/research/tv2-pre-contract-audit-v1-2026-11-24/",
    "data/research/data-contract-v1-2026-11-24/",
    "data/research/research-dataset-v1-2026-11-24/",
    "data/collection/", "data/geospatial/", "data/data_gaps.csv", "data/source_lock.py", "data/data_contract.py",
    "services/", "apps/",
]


def rows(p):
    with open(p, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def hav(a, b):
    r = 6371008.8
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


CMP = rows(PKG / "coordinate_comparison.csv")
PROV = rows(PKG / "node_provenance.csv")
REG = rows(PKG / "source_registry.csv")
CAT = rows(PKG / "param_catalog.csv")
BASE = {r["node_id"]: r for r in rows(ROOT / "data/processed/nodes_candidates.csv")}
RES = {r["node_id"]: r for r in rows(ROOT / "data/research/identity-routing-v1-2026-11-22/nodes.csv")}


# 1. exactly the 12 in-scope node IDs, no extras, no duplicates
@pytest.mark.parametrize("table", [CMP, PROV], ids=["comparison", "provenance"])
def test_01_node_ids_exact(table):
    ids = [r["node_id"] for r in table]
    assert ids == IDS
    assert len(set(ids)) == len(ids)


# 2. coordinates parse, 6 dp, inside Bắc Ninh – Hải Phòng box
def test_02_coordinates_valid():
    for r in CMP:
        for k in ("baseline_lat", "research_2026_11_22_lat", "proposed_lat"):
            v = r[k]
            assert re.fullmatch(r"\d+\.\d{6}", v), (r["node_id"], k, v)
            assert 20.6 <= float(v) <= 21.4
        for k in ("baseline_lon", "research_2026_11_22_lon", "proposed_lon"):
            v = r[k]
            assert re.fullmatch(r"\d+\.\d{6}", v), (r["node_id"], k, v)
            assert 105.8 <= float(v) <= 107.1
    for r in PROV:
        assert (r["latitude"], r["longitude"]) == next(
            (c["proposed_lat"], c["proposed_lon"]) for c in CMP if c["node_id"] == r["node_id"])


# 3. node types unchanged; road gates and barge berths stay separate nodes
def test_03_types_and_gate_berth_separation():
    for r in CMP:
        assert r["node_type"] == RES[r["node_id"]]["type"]
        assert r["node_name"] == RES[r["node_id"]]["name"]
    p = {r["node_id"]: (float(r["proposed_lat"]), float(r["proposed_lon"])) for r in CMP}
    assert hav(p["ICD001_GATE"], p["ICD001_BERTH"]) > 100
    assert hav(p["PORT001_GATE"], p["PORT001_BERTH"]) > 100
    roles = {r["node_id"]: r["proposed_role"] for r in CMP}
    assert "GATE" in roles["ICD001_GATE"] and "BERTH" in roles["ICD001_BERTH"]
    assert "GATE" in roles["PORT001_GATE"] and "BERTH" in roles["PORT001_BERTH"]


# 4. compared values equal the files they claim to come from
def test_04_compared_values_match_sources():
    for r in CMP:
        n = r["node_id"]
        assert float(r["baseline_lat"]) == float(BASE[n]["latitude"])
        assert float(r["baseline_lon"]) == float(BASE[n]["longitude"])
        assert float(r["research_2026_11_22_lat"]) == float(RES[n]["latitude"])
        assert float(r["research_2026_11_22_lon"]) == float(RES[n]["longitude"])
        if r["review_action"].startswith("KEEP"):
            assert (r["proposed_lat"], r["proposed_lon"]) == (r["research_2026_11_22_lat"], r["research_2026_11_22_lon"])


# 5. distance columns recompute
def test_05_distances_recompute():
    for r in CMP:
        b = (float(r["baseline_lat"]), float(r["baseline_lon"]))
        s = (float(r["research_2026_11_22_lat"]), float(r["research_2026_11_22_lon"]))
        p = (float(r["proposed_lat"]), float(r["proposed_lon"]))
        assert abs(hav(b, s) - float(r["dist_baseline_to_research_m"])) < 0.1
        assert abs(hav(s, p) - float(r["dist_research_to_proposed_m"])) < 0.1
        assert abs(hav(b, p) - float(r["dist_baseline_to_proposed_m"])) < 0.1


# 6. provenance fields complete; no fake URLs; no verified claims without official source
def test_06_provenance_fields_and_statuses():
    req = ["node_id", "node_name", "node_type", "latitude", "longitude", "source_url", "publisher",
           "accessed_at", "source_type", "evidence_ref", "data_status", "verification_method", "limitations"]
    assert list(PROV[0]) == req
    for r in PROV:
        for k in ("publisher", "source_type", "evidence_ref", "data_status", "verification_method", "limitations"):
            assert r[k].strip(), (r["node_id"], k)
        assert r["data_status"] in {"PENDING", "UNVERIFIED", "OFFICIAL_SOURCE_DERIVED"}
        assert "VERIFIED" not in r["data_status"].replace("UNVERIFIED", "")
        if r["source_url"]:
            assert re.fullmatch(r"https://[^\s]+", r["source_url"])
            assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", r["accessed_at"])
            assert r["source_type"] == "official"
        else:
            assert r["accessed_at"] == "" and r["data_status"] == "PENDING"
    for r in CMP:
        assert r["review_status"] in {"PENDING", "UNVERIFIED", "OFFICIAL_SOURCE_DERIVED"}


MANIFEST = json.loads((PKG / "manifest.json").read_text(encoding="utf-8"))
LOCAL_ONLY = MANIFEST["local_only_evidence"]["files"]


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


# 7. every evidence reference exists or is a declared LOCAL_ONLY file; hashes match the manifest
def test_07_evidence_exists_and_hashes():
    refs = [ref.split("#")[0] for r in PROV for ref in r["evidence_ref"].split(";")]
    refs += [r["evidence_file"] for r in REG]
    for ref in refs:
        if ref in LOCAL_ONLY:
            if (ROOT / ref).is_file():
                assert sha(ROOT / ref) == LOCAL_ONLY[ref]["sha256"], ref
        else:
            assert (ROOT / ref).is_file(), ref
    for path, digest in MANIFEST["inputs_sha256"].items():
        assert sha(ROOT / path) == digest, path


# 8. registry rows: catalog link, quote present in evidence, status vs source_type
def test_08_registry_traceability():
    params = {r["param_id"] for r in CAT}
    ids = [r["source_id"] for r in REG]
    assert len(ids) == len(set(ids))
    for r in REG:
        assert r["param_id"] in params
        assert r["source_url"] and r["accessed_at"] and r["quote"]
        text = re.sub(r"\s+", " ", (ROOT / r["evidence_file"]).read_text(encoding="utf-8"))
        assert re.sub(r"\s+", " ", r["quote"]) in text
        assert (r["source_type"], r["status"]) in {("official", "real"), ("derived", "estimated")}
        if r["source_type"] == "derived":
            assert r["confidence_level"] != "high"


# 9. HICT DMS -> decimal and the proposed 1A midpoint
def test_09_hict_conversion_and_midpoint():
    pts = {r["point_id"]: r for r in rows(EV / "hict_berth_coordinates_wgs84.csv")}
    for p in pts.values():
        for dk, ck in (("lat_dms", "latitude"), ("lon_dms", "longitude")):
            d, m, s = map(float, re.fullmatch(r"(\d+)°(\d+)'([\d.]+)\"", p[dk]).groups())
            assert abs(d + m / 60 + s / 3600 - float(p[ck])) < 5e-7
    b3, b4 = pts["B3"], pts["B4"]
    pb = next(r for r in CMP if r["node_id"] == "PORT001_BERTH")
    assert abs((float(b3["latitude"]) + float(b4["latitude"])) / 2 - float(pb["proposed_lat"])) < 1e-6
    assert abs((float(b3["longitude"]) + float(b4["longitude"])) / 2 - float(pb["proposed_lon"])) < 1e-6
    reg = {r["field"]: r["value"] for r in REG if r["param_id"].startswith("D18R.PORT001_BERTH.")}
    assert reg == {"latitude": pb["proposed_lat"], "longitude": pb["proposed_lon"]}


def protected_drift(root, data_ref, protected_paths, upstream_ref="origin/main"):
    """Pin data to the reviewed snapshot; admit only application history inherited from main.

    Both diffs include committed, staged and unstaged changes. Untracked files
    under either protected scope are still forbidden. Missing Git refs fail.
    """
    def output(*args):
        return subprocess.check_output(
            ["git", "--no-optional-locks", "-C", str(root), *args],
            stderr=subprocess.PIPE,
        ).decode("utf-8")

    def names(reference):
        return [p for p in output("diff", "--no-ext-diff", "--no-renames", "--name-only", "-z",
                                  reference, "--").split("\0") if p]

    data_paths = [p for p in protected_paths if not p.startswith(("apps/", "services/"))]
    app_paths = [p for p in protected_paths if p.startswith(("apps/", "services/"))]
    app_base = output("merge-base", "HEAD", upstream_ref).strip()
    untracked = [p for p in output("ls-files", "--others", "--exclude-standard", "-z").split("\0") if p]
    return {
        "data": sorted({p for p in names(data_ref) + untracked if any(p.startswith(s) for s in data_paths)}),
        "application": sorted({p for p in names(app_base) + untracked if any(p.startswith(s) for s in app_paths)}),
        "application_base": app_base,
    }


# 10. route relations and frozen data remain pinned; unrelated main app history is inherited
def test_10_routes_and_protected_files():
    routes = rows(ROOT / "data/processed/routes.csv")
    aff = {r["route_id"]: r for r in rows(PKG / "affected_routes.csv")}
    for rt in routes:
        assert rt["origin_id"] in IDS and rt["dest_id"] in IDS
        assert rt["route_id"] in aff
        assert aff[rt["route_id"]]["baseline_distance_km"] == rt["distance_km"]
    drift = protected_drift(ROOT, BASE_COMMIT, PROTECTED)
    assert drift["data"] == [], drift
    assert drift["application"] == [], drift


DEC = rows(PKG / "coordinate_decisions.csv")
ROUTE_COND = rows(PKG / "route_conditions.csv")
EVREG = rows(PKG / "evidence_register.csv")


# 11. DATA-18C decision table: 12 nodes, owner decision applied, nothing promoted
def test_11_decision_table_locked():
    assert [r["node_id"] for r in DEC] == IDS
    for r in DEC:
        n = r["node_id"]
        assert r["verification_status"] == "PENDING"
        assert r["field_verified"] == "false" and r["logistics_ready"] == "false"
        assert r["operational_update"] == "NOT_APPLIED"
        assert r["research_approval_status"] == "RESEARCH_APPROVED"
        assert r["owner_decision_date"] == "2026-12-10"
        for k in ("source_coordinate", "source_reference", "derivation_method", "verification_method",
                  "source_status", "use_conditions", "limitations"):
            assert r[k].strip(), (n, k)
        if n == "PORT001_BERTH":
            assert (r["decided_lat"], r["decided_lon"]) == ("20.802075", "106.905131")
            assert r["source_status"] == "OFFICIAL_DOCUMENT_DERIVED"
            assert "MIDPOINT_B3_B4_WGS84" in r["derivation_method"]
            assert "not a mooring point confirmed by HICT" in r["use_conditions"]
        else:
            assert (float(r["decided_lat"]), float(r["decided_lon"])) == (
                float(RES[n]["latitude"]), float(RES[n]["longitude"]))
            assert r["source_status"] == "USER_SELECTED_NO_PRIMARY_SOURCE"
        assert bool(r["condition_code"]) == (n in ("KCN005", "KCN006"))


# 12. no file in the package promotes anything to REAL_VERIFIED / VERIFIED
def test_12_no_verified_promotion():
    for p in list(PKG.glob("*.csv")) + list(EV.glob("*.csv")):
        for r in rows(p):
            for k, v in r.items():
                if k and ("status" in k or k == "verification_status"):
                    assert v not in ("REAL_VERIFIED", "VERIFIED"), (p.name, k, v)
    assert all(r["verification_status"] == "PENDING" for r in EVREG)


# 13. LOCAL_ONLY declarations are complete and the files are not tracked by git
def test_13_local_only_evidence():
    assert set(LOCAL_ONLY) == {
        "data/research/node-coordinate-review-v1-2026-12-10/evidence/hict_700-TB-HICT_2025-05-15.pdf",
        "data/research/node-coordinate-review-v1-2026-12-10/evidence/hict_layout_map_vn.svg"}
    reg = {r["evidence_id"]: r for r in EVREG}
    ignore = (PKG / ".gitignore").read_text(encoding="utf-8")
    for path, meta in LOCAL_ONLY.items():
        assert re.fullmatch(r"[0-9a-f]{64}", meta["sha256"])
        assert meta["source_url"].startswith("https://") and meta["reason"] and meta["publisher"]
        assert re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", meta["accessed_at"])
        row = reg[meta["evidence_id"]]
        assert row["evidence_file"] == path and row["evidence_sha256"] == meta["sha256"]
        assert row["distribution"] == "LOCAL_ONLY"
        assert path not in MANIFEST["inputs_sha256"]
        assert "/" + path.split("/", 4)[-1] in ignore
    try:
        tracked = subprocess.run(["git", "-C", str(ROOT), "ls-files", "--", *LOCAL_ONLY],
                                 capture_output=True, text=True, check=True).stdout.split()
    except (OSError, subprocess.CalledProcessError):
        pytest.skip("git not available")
    assert tracked == []


# 14. C13 evidence check (pipeline guard) accepts the package
def test_14_c13_evidence_check():
    import importlib.util
    spec = importlib.util.spec_from_file_location(
        "evidence_check", ROOT / "data/research/pipeline-guard-v1-2026-12-06/evidence_check.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    rep = mod.run(ROOT)
    mine = "data/research/node-coordinate-review-v1-2026-12-10/"
    assert not [p for p in rep["local_only_problems"] if mine in p]
    assert not [f for f in rep["failures"] if f["csv"].startswith(mine)]
    assert set(LOCAL_ONLY) <= set(rep["local_only_declared"])


# 15. KCN005/KCN006 route conditions: no oneway used against its direction; KCN006 blocked on connector
def test_15_route_conditions():
    rc = {r["route_id"]: r for r in ROUTE_COND}
    for rid in ("ROAD_KCN005_ICD001_GATE", "ROAD_KCN005_PORT001_GATE",
                "ROAD_KCN006_ICD001_GATE", "ROAD_KCN006_PORT001_GATE"):
        assert rc[rid]["oneway_edges_against_direction"] == "0"
        assert rc[rid]["edges_unchecked"] == "0"
    assert rc["ROAD_KCN006_ICD001_GATE"]["road_review_status"] == "BLOCKED_ORIGIN_CONNECTOR"
    assert rc["ROAD_KCN006_PORT001_GATE"]["road_review_status"] == "BLOCKED_ORIGIN_CONNECTOR"
    acc = json.loads((EV / "access_check_2026-10-23.json").read_text(encoding="utf-8"))
    k6 = acc["cases"]["KCN006"]
    assert any(w["way"] == "way/326189311" and w["highway"] == "motorway_link" for w in k6["snap_incident_ways"])
    k5 = acc["cases"]["KCN005"]
    assert k5["point_inside_park_polygon"] is False and k5["park_nodes_that_can_reach_snap"] > 0


# 16. integration plan lists the operational files but none of them changed here
def test_16_integration_plan_only():
    plan = rows(PKG / "integration_plan.csv")
    paths = {r["path"] for r in plan}
    for p in ("data/processed/nodes_candidates.csv", "data/processed/routes.csv",
              "data/research/road-access-v1-2026-11-23/manifest.json", "data/source_registry.csv"):
        assert p in paths
        assert (ROOT / p).is_file()
    test_10_routes_and_protected_files()
