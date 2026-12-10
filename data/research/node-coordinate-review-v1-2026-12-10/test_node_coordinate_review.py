"""DATA-18R node coordinate review package checks (tests 1-10). Read-only."""
import csv
import hashlib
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


# 7. every evidence reference exists; hashes match SHA256SUMS
def test_07_evidence_exists_and_hashes():
    for r in PROV:
        for ref in r["evidence_ref"].split(";"):
            assert (ROOT / ref.split("#")[0]).is_file(), ref
    for r in REG:
        assert (ROOT / r["evidence_file"]).is_file()
    for line in (EV / "SHA256SUMS").read_text(encoding="utf-8").splitlines():
        digest, name = line.split("  ", 1)
        assert hashlib.sha256((EV / name).read_bytes()).hexdigest() == digest, name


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


# 10. route relations covered; review commit leaves protected data untouched
def test_10_routes_and_protected_files():
    routes = rows(ROOT / "data/processed/routes.csv")
    aff = {r["route_id"]: r for r in rows(PKG / "affected_routes.csv")}
    for rt in routes:
        assert rt["origin_id"] in IDS and rt["dest_id"] in IDS
        assert rt["route_id"] in aff
        assert aff[rt["route_id"]]["baseline_distance_km"] == rt["distance_km"]
    try:
        out = subprocess.run(["git", "-C", str(ROOT), "diff", "--name-only", BASE_COMMIT, "--"],
                             capture_output=True, text=True, check=True).stdout.split()
        out += subprocess.run(["git", "-C", str(ROOT), "ls-files", "--others", "--exclude-standard"],
                              capture_output=True, text=True, check=True).stdout.split()
    except (OSError, subprocess.CalledProcessError):
        pytest.skip("git not available")
    bad = [f for f in out if any(f.startswith(p) for p in PROTECTED)]
    assert bad == []
