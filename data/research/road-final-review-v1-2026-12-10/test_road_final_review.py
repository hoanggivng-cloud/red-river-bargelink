"""ROAD-FINAL review package checks (tests 1-9, 14 and negative tests). Read-only, stdlib + pytest.

Tests 10-13 (C13, Source Lock v2, Pipeline Guard, related data suites) are run as separate commands, see README.
"""
import copy
import csv
import hashlib
import json
import math
import subprocess
from pathlib import Path

import pytest

PKG = Path(__file__).resolve().parent
ROOT = PKG.parents[2]
REL = PKG.relative_to(ROOT).as_posix()
IDENT = ROOT / "data/research/identity-routing-v1-2026-11-22"
ACC = ROOT / "data/research/road-access-v1-2026-11-23"
DEC = ROOT / "data/research/node-coordinate-review-v1-2026-12-10/coordinate_decisions.csv"
ANALYSIS = json.loads((PKG / "evidence/road_final_analysis.json").read_text(encoding="utf-8"))
MANIFEST = json.loads((PKG / "manifest.json").read_text(encoding="utf-8"))
P20, P40 = "CONTAINER_20FT_UNKNOWN", "CONTAINER_40FT_UNKNOWN"
GRAPH_SHA = "63115a4f3c41e1bd25916cc789182942b2f2443ecfeef0bf1d67372ae2787c16"
PBF_SHA = "a404a72828e014de439e3d7b2e9155ab4b89d68246fa1e1bc00abc94bee1a565"
POLICY = "REMOVE_CERTAIN_OSM_PROHIBITIONS_AND_KNOWN_PBF_NODE_TURNS_ONLY"
LABELS = {"UNVERIFIED", "RESTRICTED", "UNROUTABLE", "BLOCKED_ORIGIN_CONNECTOR"}  # VERIFIED never self-assigned
CONTRACT_PATH = {"OSM_NO_RESTRICTION_FOUND", "OSM_RESTRICTED", "NEEDS_VERIFICATION"}
CONTRACT_ROUTING = {"CANDIDATE_FOUND", "UNROUTABLE"}
CONTRACT_ADMISSIBILITY = {"UNDETERMINED_RESTRICTIONS", "NO_STORED_OSM_RESTRICTION_FOUND_NOT_ACCESS_APPROVAL"}
VEHICLE_LIMIT_KEYS = ("maxweight", "maxheight", "hgv:conditional")


def rows(name, base=PKG):
    with open(base / name, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


REVIEW = rows("route_review.csv")
TRIALS = rows("kcn006_trial_routes.csv")
CANDS = rows("kcn006_connector_candidates.csv")
RESTR = rows("restrictions.csv")
ALTS = rows("alternative_routes.csv")
PROV = rows("provenance.csv")
REG = rows("evidence_register.csv")


def hav_km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (*a, *b))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371.0088 * math.asin(math.sqrt(h))


# ------------------------------------------------------------------ review rule checker (used by positive + negative tests)
def review_errors(review, analysis, trials, cands, root=ROOT):
    """Return every violation of the review rules. Empty list = package consistent."""
    err = []
    for r in review:
        rid = r["route_id"]
        if r["review_label"] not in LABELS:
            err.append(f"{rid}: label {r['review_label']} not allowed (VERIFIED is never self-assigned)")
        if r["verification_status"] != "PENDING" or r["operational_status"] != "NEEDS_VERIFICATION" or r["logistics_ready"] != "false":
            err.append(f"{rid}: promoted beyond research status")
        cand = analysis["routes"][rid]["profiles"][P20]["candidate"]
        if cand["oneway_against_direction"] or int(r["oneway_against_candidate"]):
            err.append(f"{rid}: candidate uses a oneway edge against its direction")
        if cand["direction_unchecked"]:
            err.append(f"{rid}: candidate has edges whose direction was not checked")
        blocked = cand["contract_screen"]["blocked_edge_count"] or cand["tag_groups"]["access_no"] or cand["tag_groups"]["hgv_no"] \
            or cand["tag_groups"]["access_private_or_permit"]
        if blocked and r["review_label"] == "UNVERIFIED":
            err.append(f"{rid}: access=no/private or hgv=no edge used without basis but labelled UNVERIFIED")
        limits = cand["tag_groups"]["maxweight"] + cand["tag_groups"]["maxheight"] + cand["tag_groups"]["hgv_conditional"]
        if limits and r["review_label"] == "UNVERIFIED":
            err.append(f"{rid}: vehicle-dependent limit present but labelled UNVERIFIED")
        if r["origin_id"] == "KCN006" and r["review_label"] != "BLOCKED_ORIGIN_CONNECTOR":
            err.append(f"{rid}: KCN006 origin connector unresolved but not BLOCKED_ORIGIN_CONNECTOR")
        for f in filter(None, r["evidence_file"].split(";")):
            if not (root / f).is_file():
                err.append(f"{rid}: evidence file missing {f}")
    sel = [c for c in cands if c["selected"] == "true"]
    if len(sel) != 1:
        err.append(f"KCN006: {len(sel)} selected candidates")
    for c in sel:
        crit = ("c1_not_motorway_only", "c2_ground_level_edge", "c3_main_road_edge", "c4_in_or_at_park_le_50m",
                "c5_legal_entry_and_exit", "c6_park_reach_ge_95pct", "eligible")
        if any(c[k] != "true" for k in crit):
            err.append(f"KCN006: selected {c['osm_node']} fails a criterion (unreachable origin connector)")
        if c["is_original_snap"] == "true" or c["status"] != "CANDIDATE_NOT_FIELD_VERIFIED":
            err.append("KCN006: selected candidate is the on-ramp snap or claims more than CANDIDATE")
    for t in trials:
        if int(t["oneway_against"]) or int(t["direction_unchecked"]):
            err.append(f"{t['route_id']} {t['scenario']}: wrong-way or unchecked edge")
        if t["scenario"].startswith("TRIAL") and int(t["blocked_edges"]):
            err.append(f"{t['route_id']} {t['scenario']}: trial uses a blocked edge")
        if not (root / t["evidence_file"]).is_file():
            err.append(f"{t['route_id']} {t['scenario']}: evidence file missing")
    return err


# ------------------------------------------------------------------ 1-3 identity and keys
def test_01_sixteen_route_ids():
    ids = [r["route_id"] for r in rows("routes.csv", IDENT)]
    assert len(ids) == 16 and sorted(ids) == sorted(r["route_id"] for r in REVIEW)
    assert len({r["route_id"] for r in REVIEW}) == 16
    assert sorted(ANALYSIS["routes"]) == sorted(ids)


def test_02_twelve_node_ids():
    nodes = [r["node_id"] for r in rows("nodes.csv", IDENT)]
    dec = [r["node_id"] for r in rows(DEC.name, DEC.parent)]
    assert len(nodes) == 12 and sorted(nodes) == sorted(dec)
    ends = {r["origin_id"] for r in REVIEW} | {r["dest_id"] for r in REVIEW}
    assert ends <= set(nodes) and len({r["origin_id"] for r in REVIEW}) == 8


def test_03_foreign_keys():
    ids = {r["route_id"] for r in REVIEW}
    ident = {r["route_id"]: r for r in rows("routes.csv", IDENT)}
    for r in REVIEW:
        assert (r["origin_id"], r["dest_id"]) == (ident[r["route_id"]]["origin_id"], ident[r["route_id"]]["dest_id"])
    for name in ("kcn006_trial_routes.csv", "alternative_routes.csv", "provenance.csv", "unverified_routes.csv", "blocked_routes.csv"):
        assert {r["route_id"] for r in rows(name)} <= ids, name
    for r in RESTR:
        assert {u.split(":")[0] for u in r["routes"].split(";")} <= ids
    assert {t["route_id"] for t in TRIALS} == {"ROAD_KCN006_ICD001_GATE", "ROAD_KCN006_PORT001_GATE"}


# ------------------------------------------------------------------ 4-6 road attributes
def test_04_road_direction():
    for rid, r in ANALYSIS["routes"].items():
        for pr in (r["original"], r["profiles"][P20]["candidate"], r["profiles"][P40]["candidate"]):
            assert pr["oneway_against_direction"] == [] and pr["direction_unchecked"] == 0, rid
            for e in pr["restricted_edges"]:
                assert e["direction_legal"] is True, (rid, e["osmid"])
    for t in ANALYSIS["kcn006"]["trials"].values():
        for pr in (t["raw_shortest"], *t["profiles"].values()):
            assert pr["oneway_against_direction"] == [] and pr["direction_unchecked"] == 0


def test_05_access_and_hgv():
    for r in REVIEW:
        cand = ANALYSIS["routes"][r["route_id"]]["profiles"][P20]["candidate"]
        assert cand["tag_groups"]["access_no"] == cand["tag_groups"]["hgv_no"] == cand["tag_groups"]["access_private_or_permit"] == 0
        assert cand["contract_screen"]["blocked_edge_count"] == 0
        if int(r["access_no_edges_original"]):
            # restricted edges stay in the original evidence; the original is never labelled usable
            assert r["original_review_label"] == "RESTRICTED" and r["restricted_segments_original"]
    blocked = [r for r in RESTR if r["contract_state"] == "BLOCKED"]
    assert blocked and all(json.loads(r["osm_tags"]).get("access") == "no" for r in blocked)
    assert all(":ORIGINAL" in r["routes"] and "CONTRACT_CANDIDATE" not in r["routes"] for r in blocked)


def test_06_weight_and_height():
    limits = [r for r in RESTR if any(k in json.loads(r["osm_tags"]) for k in VEHICLE_LIMIT_KEYS)]
    assert {r["label"].split("/")[0] for r in limits} == {"Cầu Lạc Long", "Cầu Hồ", "Hầm chui Khả Lễ"}
    for r in limits:
        assert r["contract_state"] == "UNKNOWN" and r["A_osm_declared"] == "true"
        assert r["B_official_confirmed"] == "false" and r["C_evidence_insufficient"] == "true" and r["D_vehicle_dependent"] == "true"
    for r in REVIEW:
        if int(r["maxweight_edges_candidate"]) or int(r["maxheight_edges_candidate"]) or int(r["hgv_conditional_edges_candidate"]):
            assert r["review_label"] in ("RESTRICTED", "BLOCKED_ORIGIN_CONNECTOR")
    assert all(int(r["maxweight_edges_candidate"]) >= 1 for r in REVIEW if r["dest_id"] == "PORT001_GATE")


# ------------------------------------------------------------------ 7-9 KCN006, alternatives, provenance
def test_07_kcn006_candidate():
    k6 = ANALYSIS["kcn006"]
    assert k6["selected"] == "3328106640" and k6["original_snap"]["osm_node"] == "8831708687"
    sel = next(c for c in k6["candidates"] if c["osm_node"] == k6["selected"])
    assert sel["c2_ground_level_edge"] and sel["c5_has_legal_entry_and_exit"] and sel["c6_park_reach_ge_95pct"]
    assert not any(e["motorway"] for e in sel["incident_edges"])
    orig = next(c for c in k6["candidates"] if c["osm_node"] == k6["original_snap"]["osm_node"])
    assert any(e["motorway"] for e in orig["incident_edges"]) and not orig["c3_main_road_edge"]
    assert sel["dist_to_locked_point_m"] > orig["dist_to_locked_point_m"]  # not chosen by geometric nearness
    for rid, t in k6["trials"].items():
        for pid, pr in t["profiles"].items():
            assert pr["passes_original_snap"] is False and pr["routing_status"] == "CANDIDATE_FOUND"
            assert (PKG / f"evidence/trial_routes/{rid}__{pid}.json").is_file()
    assert all(r["review_label"] == "BLOCKED_ORIGIN_CONNECTOR" for r in REVIEW if r["origin_id"] == "KCN006")
    ident = {r["route_id"]: r for r in rows("routes.csv", IDENT)}
    for r in REVIEW:  # operational/identity routes unchanged: original distance equals identity raw distance
        assert abs(float(r["original_distance_km"]) - float(ident[r["route_id"]]["distance_km"])) < 1e-6


def test_08_alternatives():
    nodes = {r["node_id"]: (float(r["latitude"]), float(r["longitude"])) for r in rows("nodes.csv", IDENT)}
    acc = {r["route_id"]: r for r in rows("alternative_routes.csv", ACC) if r["profile_id"] == P20}
    for a in ALTS:
        assert POLICY in a["policy"] and a["filter_conditions"]
        assert a["routing_status"] in CONTRACT_ROUTING and a["candidate_admissibility"] in CONTRACT_ADMISSIBILITY
        rr = next(r for r in REVIEW if r["route_id"] == a["route_id"])
        straight = hav_km(nodes[rr["origin_id"]], nodes[rr["dest_id"]])
        assert float(a["alternative_distance_km"]) > straight  # routed distance, never straight line
        assert int(a["blocked_edges_after"] or 0) == 0
        if a["alternative"] == "ROAD_ACCESS_V1_CONTRACT_CANDIDATE":
            assert a["alternative_distance_km"] == acc[a["route_id"]]["alternative_distance_km"]
    for r in REVIEW:
        assert r["candidate_osm_path_classification"] in CONTRACT_PATH and r["candidate_routing_status"] in CONTRACT_ROUTING


def test_09_provenance():
    assert ANALYSIS["graph_sha256"] == GRAPH_SHA == MANIFEST["graph_sha256"]
    assert ANALYSIS["pbf_sha256"] == PBF_SHA == MANIFEST["pbf_sha256"]
    assert len(PROV) == 16
    for p in PROV:
        assert p["graph_sha256"] == GRAPH_SHA and p["osm_snapshot"] and p["source_accessed_at"] and p["assessment_method"]
        assert p["verification_status"] == "PENDING" and "not a legal permit" in p["limitations"]
        for f in p["supporting_evidence"].split(";"):
            assert (ROOT / f).is_file(), f
    for rel, h in MANIFEST["inputs_sha256"].items():
        assert hashlib.sha256((ROOT / rel).read_bytes()).hexdigest() == h, rel
    lo = MANIFEST["local_only_evidence"]["files"]
    assert set(lo).isdisjoint(MANIFEST["inputs_sha256"])
    for path, meta in lo.items():
        reg = [r for r in REG if r["evidence_file"] == path]
        assert reg and reg[0]["evidence_sha256"] == meta["sha256"] and reg[0]["distribution"] == "LOCAL_ONLY"
        tracked = subprocess.run(["git", "-C", str(ROOT), "ls-files", "--error-unmatch", path], capture_output=True)
        assert tracked.returncode != 0, f"LOCAL_ONLY file tracked: {path}"


def test_package_rules_hold():
    assert review_errors(REVIEW, ANALYSIS, TRIALS, CANDS) == []
    counts = {}
    for r in REVIEW:
        counts[r["review_label"]] = counts.get(r["review_label"], 0) + 1
    assert counts == {"UNVERIFIED": 7, "RESTRICTED": 7, "BLOCKED_ORIGIN_CONNECTOR": 2}


# ------------------------------------------------------------------ negative tests: the checker must catch each defect
def _mut():
    return copy.deepcopy(REVIEW), copy.deepcopy(ANALYSIS), copy.deepcopy(TRIALS), copy.deepcopy(CANDS)


def test_neg_wrong_way_oneway():
    rv, an, tr, cd = _mut()
    an["routes"]["ROAD_KCN001_ICD001_GATE"]["profiles"][P20]["candidate"]["oneway_against_direction"] = [{"osmid": "1"}]
    tr[2]["oneway_against"] = "1"
    errs = review_errors(rv, an, tr, cd)
    assert any("against its direction" in e for e in errs) and any("wrong-way" in e for e in errs)


def test_neg_access_no_without_basis():
    rv, an, tr, cd = _mut()
    an["routes"]["ROAD_KCN002_ICD001_GATE"]["profiles"][P20]["candidate"]["tag_groups"]["access_no"] = 1
    assert any("without basis" in e for e in review_errors(rv, an, tr, cd))


def test_neg_unreachable_origin_connector():
    rv, an, tr, cd = _mut()
    next(c for c in cd if c["selected"] == "true")["c6_park_reach_ge_95pct"] = "false"
    assert any("unreachable origin connector" in e for e in review_errors(rv, an, tr, cd))
    rv, an, tr, cd = _mut()
    next(r for r in rv if r["origin_id"] == "KCN006")["review_label"] = "UNVERIFIED"
    assert any("BLOCKED_ORIGIN_CONNECTOR" in e for e in review_errors(rv, an, tr, cd))


def test_neg_missing_evidence():
    rv, an, tr, cd = _mut()
    rv[0]["evidence_file"] = f"{REL}/evidence/does_not_exist.json"
    tr[0]["evidence_file"] = f"{REL}/evidence/trial_routes/missing.json"
    errs = review_errors(rv, an, tr, cd)
    assert any("evidence file missing" in e for e in errs) and sum("missing" in e for e in errs) >= 2


def test_neg_self_promotion_to_verified():
    rv, an, tr, cd = _mut()
    rv[0]["review_label"] = "VERIFIED"
    rv[1]["verification_status"] = "VERIFIED"
    rv[2]["logistics_ready"] = "true"
    errs = review_errors(rv, an, tr, cd)
    assert any("never self-assigned" in e for e in errs) and sum("promoted" in e for e in errs) == 2


def test_neg_vehicle_limit_labelled_usable():
    rv, an, tr, cd = _mut()
    next(r for r in rv if r["route_id"] == "ROAD_KCN007_PORT001_GATE")["review_label"] = "UNVERIFIED"
    assert any("vehicle-dependent" in e for e in review_errors(rv, an, tr, cd))


# ------------------------------------------------------------------ 14 whitespace
def test_14_git_diff_check():
    r = subprocess.run(["git", "-C", str(ROOT), "diff", "--check", "HEAD", "--", REL], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout
    for p in PKG.rglob("*"):
        if p.is_file() and p.suffix in (".py", ".md", ".csv") and "__pycache__" not in p.parts:
            for i, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
                assert line == line.rstrip(), f"{p.name}:{i} trailing whitespace"
