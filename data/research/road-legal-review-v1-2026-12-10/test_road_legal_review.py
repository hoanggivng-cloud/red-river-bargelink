"""ROAD-LEGAL package checks (tests 1-9, 14 and negative tests). Read-only, stdlib + pytest.

Tests 10-13 (C13, Source Lock v2, Pipeline Guard, related suites) run as separate commands, see README.
"""
import copy
import csv
import hashlib
import json
import re
import subprocess
from pathlib import Path

PKG = Path(__file__).resolve().parent
ROOT = PKG.parents[2]
REL = PKG.relative_to(ROOT).as_posix()
FINAL = ROOT / "data/research/road-final-review-v1-2026-12-10"
IDENT = ROOT / "data/research/identity-routing-v1-2026-11-22"
A = json.loads((PKG / "evidence/road_legal_analysis.json").read_text(encoding="utf-8"))
F = json.loads((FINAL / "evidence/road_final_analysis.json").read_text(encoding="utf-8"))
MANIFEST = json.loads((PKG / "manifest.json").read_text(encoding="utf-8"))
AS_OF = "2026-12-10"
LABELS = {"UNVERIFIED", "RESTRICTED", "UNROUTABLE", "BLOCKED_ORIGIN_CONNECTOR"}
IN_FORCE = {"IN_FORCE_TEXT_RETRIEVED", "IN_FORCE_STATUS_UNCONFIRMED"}


def rows(name, base=PKG):
    with open(base / name, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


SRC = {r["source_id"]: r for r in rows("legal_sources.csv")}
EMAP = rows("edge_legal_mapping.csv")
HICT = rows("hict_routes.csv")
ALTS = rows("hict_alternatives.csv")
VEH = rows("vehicle_profile_requirements.csv")
SCN = rows("vehicle_scenarios.csv")
REG = rows("evidence_register.csv")


def norm(s):
    s = re.sub(r"\*\*|\\", "", s)
    return re.sub(r"\s+", " ", s).strip()


# ------------------------------------------------------------------ rule checker used by positive and negative tests
def legal_errors(src, emap, alts, scn, hict):
    err = []
    for r in emap:
        s = r["source_ref"].split(";")[0]
        status = src.get(s, {}).get("validity_2026_12", "OSM" if s == "OSM" else "")
        applied = not r["verification_status"].startswith("NOT_APPLIED")
        if applied and s != "OSM" and status not in IN_FORCE and r["mapping"] != "OSM_TAG_CONTRADICTED_BY_LATER_NOTICE":
            err.append(f"{r['route_id']} {r['edge_id']}: rule from {s} ({status}) applied although not in force")
        if r["in_area"] != "true" and applied:
            err.append(f"{r['route_id']} {r['edge_id']}: {r['legal_name']} applied outside its area (wrong segment)")
        if r["direction_legal"] == "false":
            err.append(f"{r['route_id']} {r['edge_id']}: wrong-way edge")
    for s in src.values():
        if "PAYLOAD" in s["weight_basis"] and "GROSS" in s["weight_basis"]:
            err.append(f"{s['source_id']}: payload and gross mixed in one rule")
    for r in scn:
        if "maxweight" in r["limit"] and "PAYLOAD" in r.get("compared_basis", "GROSS"):
            err.append(f"{r['scenario']}: payload compared with a gross-mass sign")
    for a in alts:
        if a["review_label"] not in LABELS:
            err.append(f"{a['scenario']} {a['origin']}: label {a['review_label']} (VERIFIED never self-assigned)")
        if a["routing_status"] == "CANDIDATE_FOUND" and (int(a["blocked_edges"] or 0) or int(a["oneway_against"] or 0)):
            err.append(f"{a['scenario']} {a['origin']}: uses a prohibited or wrong-way edge")
        if a["verification_status"] != "PENDING" or a["logistics_ready"] != "false":
            err.append(f"{a['scenario']} {a['origin']}: promoted beyond research status")
    for h in hict:
        if h["verification_status"] != "PENDING" or h["logistics_ready"] != "false" or "VERIFIED" == h["review_label_road_final"]:
            err.append(f"{h['route_id']}: promoted beyond research status")
    return err


# ------------------------------------------------------------------ 1. 16 routes
def test_01_all_sixteen_routes():
    ids = sorted(r["route_id"] for r in rows("routes.csv", IDENT))
    assert sorted(A["routes"]) == ids and len(ids) == 16
    assert sorted(h["route_id"] for h in HICT) == sorted(i for i in ids if i.endswith("PORT001_GATE"))
    for rid, r in A["routes"].items():
        assert abs(r["distance_km"] - F["routes"][rid]["profiles"]["CONTAINER_20FT_UNKNOWN"]["candidate"]["distance_km"]) < 1e-9


# ------------------------------------------------------------------ 2. restrictions per OSM edge
def test_02_edge_restrictions_mapped():
    assert EMAP
    cols = {"route_id", "edge_id", "road_name", "restriction_type", "restriction_value", "effective_date", "source_ref", "verification_status"}
    assert cols <= set(EMAP[0])
    lac = [r for r in EMAP if r["legal_name"] == "Cầu Lạc Long" and r["path"] == "CONTRACT_CANDIDATE"]
    assert {r["route_id"] for r in lac} == {h["route_id"] for h in HICT}
    assert all(r["in_area"] == "true" for r in lac)
    for r in EMAP:
        if r["in_area"] == "false":
            assert r["verification_status"] == "NOT_APPLIED" and r["mapping"] == "NAME_MATCH_OUTSIDE_SCOPE"


# ------------------------------------------------------------------ 3. direction
def test_03_direction():
    for r in EMAP:
        assert r["direction_legal"] == "true", r
    for s in A["alternatives"].values():
        for r in s["routes"].values():
            if r["routing_status"] == "CANDIDATE_FOUND":
                assert r["oneway_against_direction"] == [] and r["direction_unchecked"] == 0


# ------------------------------------------------------------------ 4-6. vehicle types, weight, height
def test_04_vehicle_types_and_profile_missing():
    profiles = json.loads((ROOT / "data/research/road-access-v1-2026-11-23/vehicle_profiles.json").read_text(encoding="utf-8"))
    assert all(p["gross_t"] is None and p["height_m"] is None for p in profiles)  # unchanged, still MISSING
    status = {v["parameter"]: v["value_status"] for v in VEH}
    for p in ("tractor_tare_t", "semitrailer_tare_t", "cargo_payload_t", "gross_combination_actual_t", "axle_count", "traversal_time_local"):
        assert status[p] == "MISSING"
    assert "goods vehicles" in SRC["HP_QD11_2026"]["vehicle_types"]


def test_05_weight_basis():
    assert SRC["HP_QD11_2026"]["weight_basis"].startswith("PAYLOAD")
    assert SRC["HP_QD28_2017_SUPERSEDED"]["weight_basis"].startswith("PAYLOAD")
    assert SRC["VN_DRVN_HP_BRIDGES_2025"]["weight_basis"] == "GROSS"
    assert "GROSS" in SRC["VN_TT12_2025_TT19_2026"]["weight_basis"]
    mw = [r for r in EMAP if r["restriction_type"] == "OSM_MAXWEIGHT_GROSS"]
    assert mw and all(r["mapping"] == "OSM_TAG_ONLY_NO_OFFICIAL_SOURCE" and r["verification_status"] == "PENDING" for r in mw)
    for r in SCN:
        assert "actual mass MISSING" in r["assumption"]


def test_06_height():
    h = [r for r in SCN if "maxheight" in r["limit"]]
    assert h and all(r["result"] == "CLEARS" and float(r["height_m_assumed"]) == 4.35 for r in h)
    assert next(v for v in VEH if v["parameter"] == "overall_height_m")["value_status"] == "LEGAL_LIMIT_ONLY"


# ------------------------------------------------------------------ 7. time windows
def test_07_time_windows():
    tw = rows("time_windows.csv")
    assert {t["window"] for t in tw} == {"peak_morning", "peak_noon", "peak_evening", "night"}
    assert all(t["route_time_known"].startswith("false") for t in tw)
    m = next(t for t in tw if t["window"] == "peak_morning")
    assert (m["start_ict"], m["start_utc"]) == ("06:00", "23:00 (prev day)")


# ------------------------------------------------------------------ 8. legal sources
def test_08_legal_sources():
    assert SRC["HP_QD28_2017_SUPERSEDED"]["validity_2026_12"] == "SUPERSEDED"
    assert SRC["HP_QD28_2017_SUPERSEDED"]["superseded_by"] == "HP_QD18_2020"
    assert SRC["BN_CAU_HO_2024_BAN"]["validity_2026_12"] == "NOT_IN_FORCE_SECONDARY_SOURCE"
    assert SRC["HP_QD356_2026"]["validity_2026_12"] == "NOT_FOUND"
    assert SRC["HP_QD11_2026"]["effective_date"] == "2026-02-23"
    for s in SRC.values():
        if s["source_url"]:
            assert s["source_url"].startswith("https://") and s["accessed_at"] == AS_OF
        if s["validity_2026_12"] in IN_FORCE | {"SUPERSEDED", "NOT_IN_FORCE_SECONDARY_SOURCE"}:
            assert s["quote"] and s["evidence_file"]
    excerpts = norm((PKG / "evidence/external/legal_excerpts.md").read_text(encoding="utf-8"))
    for s in SRC.values():
        if s["quote"] and s["excerpt_file"]:
            assert norm(s["quote"]) in excerpts, s["source_id"]
        p = ROOT / s["evidence_file"] if s["evidence_file"] else None
        if p and p.is_file() and s["quote"]:  # LOCAL_ONLY archives are checked where present
            assert norm(s["quote"]) in norm(p.read_text(encoding="utf-8")), s["source_id"]


# ------------------------------------------------------------------ 9. alternatives
def test_09_alternatives():
    assert {a["scenario"] for a in ALTS} == {"S1_AVOID_LACLONG_BACHDANG_NTP", "S2_AVOID_CENTRAL_AREA_BOUNDARY", "S3_S2_PLUS_VEHICLE_LIMITS"}
    for a in ALTS:
        assert a["filter_policy"].startswith(("contract filter", "S1", "S2"))
        if a["routing_status"] == "CANDIDATE_FOUND":
            assert int(a["blocked_edges"]) == 0 and int(a["oneway_against"]) == 0 and float(a["distance_km"]) > 0
            assert a["status"] == "CANDIDATE" and a["review_label"] in ("UNVERIFIED", "RESTRICTED")
        else:
            assert a["review_label"] == "UNROUTABLE" and a["reason"]
    s1 = [a for a in ALTS if a["scenario"].startswith("S1") and a["routing_status"] == "CANDIDATE_FOUND"]
    assert all("Cầu Lạc Long" not in a["remaining_legal_names_in_scope"] and "Bạch Đằng" not in a["remaining_legal_names_in_scope"]
               and "Nguyễn Tri Phương" not in a["remaining_legal_names_in_scope"] for a in s1)


def test_package_rules_hold_and_provenance():
    assert legal_errors(SRC, EMAP, ALTS, SCN, HICT) == []
    assert A["graph_sha256"] == F["graph_sha256"] == MANIFEST["graph_sha256"]
    for rel, h in MANIFEST["inputs_sha256"].items():
        assert hashlib.sha256((ROOT / rel).read_bytes()).hexdigest() == h, rel
    lo = MANIFEST["local_only_evidence"]["files"]
    assert set(lo).isdisjoint(MANIFEST["inputs_sha256"])
    for path, meta in lo.items():
        reg = [r for r in REG if r["evidence_file"] == path]
        assert reg and reg[0]["evidence_sha256"] == meta["sha256"] and reg[0]["distribution"] == "LOCAL_ONLY"
        assert subprocess.run(["git", "-C", str(ROOT), "ls-files", "--error-unmatch", path], capture_output=True).returncode != 0


# ------------------------------------------------------------------ negative tests
def _m():
    return copy.deepcopy(SRC), copy.deepcopy(EMAP), copy.deepcopy(ALTS), copy.deepcopy(SCN), copy.deepcopy(HICT)


def test_neg_expired_document_applied():
    src, emap, alts, scn, hict = _m()
    r = next(r for r in emap if r["source_ref"].startswith("HP_QD28_2017"))
    r["verification_status"] = "PENDING"  # pretend the superseded 2017 KLCC rule is applied
    assert any("not in force" in e for e in legal_errors(src, emap, alts, scn, hict))


def test_neg_wrong_segment():
    src, emap, alts, scn, hict = _m()
    r = next(r for r in emap if r["legal_name"] == "Bạch Đằng")
    r["in_area"], r["verification_status"] = "false", "LEGAL_SCOPE_UNRESOLVED"
    assert any("outside its area" in e for e in legal_errors(src, emap, alts, scn, hict))


def test_neg_payload_vs_gross():
    src, emap, alts, scn, hict = _m()
    src["HP_QD11_2026"]["weight_basis"] = "PAYLOAD and GROSS"
    scn[0]["compared_basis"] = "PAYLOAD"
    scn[0]["limit"] = "Cầu Lạc Long maxweight (gross)"
    errs = legal_errors(src, emap, alts, scn, hict)
    assert any("payload and gross mixed" in e for e in errs) and any("payload compared" in e for e in errs)


def test_neg_prohibited_edge_route():
    src, emap, alts, scn, hict = _m()
    a = next(a for a in alts if a["routing_status"] == "CANDIDATE_FOUND")
    a["blocked_edges"] = "1"
    emap[0]["direction_legal"] = "false"
    errs = legal_errors(src, emap, alts, scn, hict)
    assert any("prohibited or wrong-way" in e for e in errs) and any("wrong-way edge" in e for e in errs)


def test_neg_self_promotion():
    src, emap, alts, scn, hict = _m()
    alts[0]["review_label"] = "VERIFIED"
    alts[1]["logistics_ready"] = "true"
    hict[0]["verification_status"] = "VERIFIED"
    errs = legal_errors(src, emap, alts, scn, hict)
    assert any("never self-assigned" in e for e in errs) and sum("promoted" in e for e in errs) == 2


# ------------------------------------------------------------------ 14. whitespace
def test_14_git_diff_check():
    r = subprocess.run(["git", "-C", str(ROOT), "diff", "--check", "HEAD", "--", REL], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout
    for p in PKG.rglob("*"):
        if p.is_file() and p.suffix in (".py", ".csv") and "__pycache__" not in p.parts:
            for i, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
                assert line == line.rstrip(), f"{p.name}:{i}"


# ------------------------------------------------------------------ 9b. S3 unroutable reason and alley flags
def test_09b_s3_diagnosis_and_alley_flags():
    d3 = json.loads((PKG / "evidence/s3_diagnosis.json").read_text(encoding="utf-8"))
    assert all(d3["passes"]["UNKNOWN_ONLY"]["origins_reachable"][f"KCN00{i}"] for i in range(1, 9))
    assert all(d3["passes"]["LEGAL_ONLY_S2"]["origins_reachable"][f"KCN00{i}"] for i in range(1, 9))
    assert not any(d3["passes"]["S3_UNKNOWN_PLUS_LEGAL"]["origins_reachable"].values())
    s3 = [a for a in ALTS if a["scenario"].startswith("S3")]
    assert s3 and all(a["review_label"] == "UNROUTABLE" and "diagnosis:" in a["reason"] for a in s3)
    for a in ALTS:
        if "Ngõ" in a["hp_core_named_sequence"]:
            assert "alley" in a["suitability_flags"] and a["review_label"] != "UNVERIFIED"
