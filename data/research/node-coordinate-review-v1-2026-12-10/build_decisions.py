"""DATA-18C: lock the owner-approved candidate coordinates (2026-12-10). Review/candidate data only.

Writes coordinate_decisions.csv, route_conditions.csv, integration_plan.csv, evidence_register.csv and
manifest.json. Nothing under data/processed, identity-routing, road_routing or Source Lock is touched.
Run after build_review.py, build_registry.py and access_check.py (its JSON is committed evidence).
"""
import csv
import hashlib
import json
from pathlib import Path

PKG = Path(__file__).resolve().parent
ROOT = PKG.parents[2]
REL = PKG.relative_to(ROOT).as_posix()
EV = PKG / "evidence"
DECISION_DATE = "2026-12-10"
HICT_URL = "https://hict.net.vn/thong-bao/ThongBaoFile/c4d29be4-e36e-4da0-bbd0-73209f8cc678.pdf"
HICT_LAYOUT_URL = "https://hict.net.vn/dich-vu/Pages/vi-tri-va-so-do-cang.aspx"
HICT_PUBLISHER = "Công ty TNHH Cảng Công-ten-nơ Quốc tế Hải Phòng (HICT)"
OSM_URL = "https://download.bbbike.org/osm/"
LOCAL_ONLY_REASON = ("NOT_REDISTRIBUTED_LICENCE_NOT_VERIFIED: hict.net.vn shows '© Copyright 2018 – " + HICT_PUBLISHER +
                     "' and grants no reuse licence; the file is archived by the author only")


def rows(p):
    with open(p, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def write(p, data):
    with open(p, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(data[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(data)


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


CMP = {r["node_id"]: r for r in rows(PKG / "coordinate_comparison.csv")}
RES = {r["node_id"]: r for r in rows(ROOT / "data/research/identity-routing-v1-2026-11-22/nodes.csv")}
HICT = {r["point_id"]: r for r in rows(EV / "hict_berth_coordinates_wgs84.csv")}
ACC = json.loads((EV / "access_check_2026-10-23.json").read_text(encoding="utf-8"))

# ---------------------------------------------------------------- coordinate decisions (12 nodes)
CONDITIONS = {
    "KCN005": ("KCN005_OUTSIDE_PARK_POLYGON",
               "point is the junction of the park access boulevard with ĐT.295, 404 m outside OSM way/1257183934; "
               "OSM topology connects the park to the snap node (oneway exit carriageway way/1257183911 ends on ĐT.295); "
               "no gate (barrier) and no truck restriction tag mapped within 500 m - absence of tags is not permission; "
               "use only as an access-junction reference, not as a gate"),
    "KCN006": ("KCN006_ORIGIN_ON_ON_RAMP",
               "snap node 8831708687 is the 2nd node of oneway motorway_link way/326189311 (destination:ref CT.03); "
               "both research routes start on that on-ramp, cross residential way/326189314 and the off-ramp way/326189313 "
               "(destination 'Khu Công Nghiệp Tiên Sơn') back onto 'Đường KCN Tiên Sơn' (first 310 m); every oneway is "
               "used in its legal direction, but the origin connector is unrealistic and must be chosen in the road review"),
}
decisions = []
for nid, c in CMP.items():
    berth = nid == "PORT001_BERTH"
    cond = CONDITIONS.get(nid)
    if berth:
        src = (f"B3 {HICT['B3']['latitude']},{HICT['B3']['longitude']}; "
               f"B4 {HICT['B4']['latitude']},{HICT['B4']['longitude']} (WGS-84)")
        src_ref = "700/TB-HICT 2025-05-15 page 3, Bảng tọa độ tuyến bến cảng Container"
        method = "MIDPOINT_B3_B4_WGS84 (arithmetic mean of decimal degrees, 6 dp)"
        verif = "OFFICIAL_TABLE_TRANSCRIPTION+IMAGERY_FIT+OSM_CROSSCHECK"
        src_status = "OFFICIAL_DOCUMENT_DERIVED"
        approval = "RESEARCH_APPROVED"
        approval_date = DECISION_DATE
        use = ("research and road/waterway review only; represents berth 1A face (bến tàu, bến sà lan) of TC-HICT; "
               "not a mooring point confirmed by HICT; do not use for operations")
        limits = ("derived midpoint, not printed in the notice; manual transcription of a scanned PDF; "
                  "PDF is LOCAL_ONLY; not field-verified")
    else:
        src = f"{RES[nid]['latitude']},{RES[nid]['longitude']}"
        src_ref = f"identity-routing-v1-2026-11-22/nodes.csv; {RES[nid]['identity_file']}"
        method = "USER_SELECTED_POINT_2026-11-22 (kept unchanged)"
        verif = "OSM_FEATURE_CROSSCHECK+SATELLITE_IMAGERY_VIEW" + ("+LOCAL_DIRECTED_GRAPH_CHECK" if cond else "")
        src_status = "USER_SELECTED_NO_PRIMARY_SOURCE"
        approval = RES[nid]["research_approval_status"]
        approval_date = RES[nid]["decision_date"]
        use = "research routing reference point only; not a confirmed gate; do not use for operations"
        limits = "no official coordinate source; OSM and imagery are not field verification; truck access not confirmed"
        if cond:
            use += "; condition " + cond[0] + ": " + cond[1]
    decisions.append({
        "node_id": nid, "node_name": c["node_name"], "node_type": c["node_type"], "coordinate_role": c["proposed_role"],
        "decided_lat": c["proposed_lat"], "decided_lon": c["proposed_lon"], "coordinate_crs": "EPSG:4326",
        "source_coordinate": src, "source_reference": src_ref, "derivation_method": method,
        "verification_method": verif, "source_status": src_status,
        "research_approval_status": approval, "research_approval_date": approval_date,
        "owner_decision_date": DECISION_DATE,
        "verification_status": "PENDING", "field_verified": "false", "logistics_ready": "false",
        "operational_update": "NOT_APPLIED", "condition_code": cond[0] if cond else "",
        "use_conditions": use, "limitations": limits,
    })
write(PKG / "coordinate_decisions.csv", decisions)

# ---------------------------------------------------------------- route conditions
rc = ACC["route_direction_checks"]
route_rows = []
for rid in sorted(rc):
    nid = rid.split("_")[1]
    r = rc[rid]
    route_rows.append({
        "route_id": rid, "scope": "identity-routing-v1-2026-11-22 raw_shortest", "node_id": nid,
        "research_distance_km": r["distance_km"], "edges": r["edges"], "edges_unchecked": r["edges_unchecked"],
        "oneway_edges_against_direction": len(r["oneway_against_direction"]),
        "condition_code": CONDITIONS[nid][0],
        "road_review_status": "BLOCKED_ORIGIN_CONNECTOR" if nid == "KCN006" else "PENDING_GATE_EVIDENCE",
        "blocker": ("origin snap on oneway on-ramp way/326189311; choose a connector on the park road network "
                    "(e.g. exclude motorway_link from origin snapping) and recompute; do not reverse any oneway")
        if nid == "KCN006" else
        "no gate or truck-access evidence at the access junction; topology and oneway directions consistent in OSM",
    })
route_rows.append({
    "route_id": "WATERWAY_ICD001_BERTH_PORT001_BERTH", "scope": "data/processed/waterway_research.csv",
    "node_id": "PORT001_BERTH", "research_distance_km": "", "edges": "", "edges_unchecked": "",
    "oneway_edges_against_direction": "", "condition_code": "",
    "road_review_status": "NOT_COMPUTED",
    "blocker": "waterway leg not computed; use HICT berth 1A candidate as endpoint when it is derived",
})
write(PKG / "route_conditions.csv", route_rows)

# ---------------------------------------------------------------- integration plan (list only; nothing applied)
plan = [
    ("data/collection/manual_coordinates.csv", "UPDATE_AFTER_APPROVAL", "KCN001-003, KCN005, KCN006 2026-11-22 points (input of build_nodes.py); KCN004/007/008 unchanged"),
    ("data/collection/manual_logistics_nodes.csv", "UPDATE_AFTER_APPROVAL", "ICD001_GATE, PORT001_GATE 2026-11-22 points and PORT001_BERTH HICT 1A candidate with source (input of build_nodes.py)"),
    ("data/geospatial/build_nodes.py", "REVIEW", "type map ICD_GATE/BARGE_TERMINAL/PORT_GATE/PORT_BERTH vs node types ICD/BERTH/TERMINAL"),
    ("data/processed/nodes_candidates.csv", "REGENERATE_BY_SCRIPT", "never edit by hand"),
    ("data/processed/nodes.csv", "REGENERATE_BY_SCRIPT", "header only today; VERIFIED allowlist stays empty"),
    ("data/processed/routes.csv", "REGENERATE_BY_SCRIPT", "16 road routes; endpoints move for all 16"),
    ("data/processed/waterway_research.csv", "REGENERATE_BY_SCRIPT", "endpoint PORT001_BERTH"),
    ("data/source_registry.csv", "APPEND_AFTER_APPROVAL", f"rows from {REL}/source_registry.csv"),
    ("data/param_catalog.csv", "APPEND_AFTER_APPROVAL", f"rows from {REL}/param_catalog.csv"),
    ("data/data_gaps.csv", "CLOSE_AFTER_APPROVAL", "GEO_GAP_PORT001_BERTH_latitude/longitude/source_url/accessed_at"),
    ("data/research/road-access-v1-2026-11-23/manifest.json", "REGENERATE_WITH_TV1", "byte-anchored by tv2-pre-contract-audit (31a7a677); data_contract.py checks it; run road_access.py only with --check until then"),
    ("data/research/road-access-v1-2026-11-23/alternative_routes.csv", "REGENERATE_WITH_TV1", "TV1 contract input (ROAD_ACCESS)"),
    ("data/research/identity-routing-v1-2026-11-22/nodes.csv", "NO_CHANGE_OR_NEW_VERSION", "keep as 22/11 record; PORT001_BERTH change goes into a new research version"),
    ("data/research/tv2-pre-contract-audit-v1-2026-11-24/manifest.json", "UPDATE_WITH_TV1", "anchor for the road-access manifest"),
    ("data/research/source-lock-v2-2026-12-10/source_lock_v2.json", "REBUILD_NEW_VERSION", "supersede rows for every regenerated protected input"),
    ("data/research/data-contract-v1-2026-11-24/manifest.json", "UPDATE_WITH_TV1", "TV1 contract inputs"),
    ("data/road_routing/evidence/road.graphml", "NO_CHANGE", "external artifact; graph unchanged"),
]
write(PKG / "integration_plan.csv", [{"path": p, "action": a, "note": n} for p, a, n in plan])

# ---------------------------------------------------------------- evidence register + manifest
pdf = f"{REL}/evidence/hict_700-TB-HICT_2025-05-15.pdf"
svg = f"{REL}/evidence/hict_layout_map_vn.svg"
LOCAL = {
    pdf: {"sha256": "57678e9016bfb40f8069509bcb65c63734cce51aed1bcddb61563390d7f4ef52", "evidence_id": "EV18R_HICT_700TB_2025",
          "source_url": HICT_URL, "accessed_at": "2026-12-09T20:40:33Z", "publisher": HICT_PUBLISHER,
          "reason": LOCAL_ONLY_REASON},
    svg: {"sha256": "fa85f1a16835eb0780ed50619118374c657029c01289a125723b3efbdfdb00b0", "evidence_id": "EV18R_HICT_LAYOUT_SVG",
          "source_url": HICT_LAYOUT_URL, "accessed_at": "2026-12-09T20:34:16Z", "publisher": HICT_PUBLISHER,
          "reason": LOCAL_ONLY_REASON},
}
for path, meta in LOCAL.items():
    f = ROOT / path
    if f.is_file() and sha(f) != meta["sha256"]:
        raise SystemExit(f"LOCAL_ONLY hash mismatch: {path}")

REG_COLS = ["evidence_id", "source_name", "source_type", "source_url", "accessed_at", "publication_date",
            "evidence_file", "evidence_sha256", "distribution", "quote", "retrieval_method", "robots_check",
            "data_status", "verification_status", "limitations"]
reg = [
    dict(evidence_id="EV18R_HICT_700TB_2025", source_name=HICT_PUBLISHER + " – Thông báo 700/TB-HICT",
         source_type="official", source_url=HICT_URL, accessed_at="2026-12-09T20:40:33Z", publication_date="2025-05-15",
         evidence_file=pdf, evidence_sha256=LOCAL[pdf]["sha256"], distribution="LOCAL_ONLY",
         quote="Cầu cảng số 1A tiếp nhận tàu, sà lan container có trọng tải đến 3.200DWT",
         retrieval_method="HTTP_200_ORIGINAL_BYTES", robots_check="hict.net.vn/robots.txt does not disallow /thong-bao/",
         data_status="real", verification_status="PENDING",
         limitations="scanned PDF without text layer; values transcribed manually into hict_berth_coordinates_wgs84.md"),
    dict(evidence_id="EV18R_HICT_700TB_TRANSCRIPTION", source_name="Reviewer transcription of 700/TB-HICT page 3",
         source_type="derived", source_url=HICT_URL, accessed_at="2026-12-09T20:40:33Z", publication_date="2025-05-15",
         evidence_file=f"{REL}/evidence/hict_berth_coordinates_wgs84.md",
         evidence_sha256=sha(EV / "hict_berth_coordinates_wgs84.md"), distribution="IN_REPO",
         quote="Bảng tọa độ tuyến bến cảng Container", retrieval_method="MANUAL_TRANSCRIPTION",
         robots_check="n/a", data_status="estimated", verification_status="PENDING",
         limitations="factual coordinate values only; checked against imagery, not against a second official copy"),
    dict(evidence_id="EV18R_HICT_LAYOUT_SVG", source_name=HICT_PUBLISHER + " – Vị trí và sơ đồ cảng",
         source_type="official", source_url=HICT_LAYOUT_URL, accessed_at="2026-12-09T20:34:16Z", publication_date="",
         evidence_file=svg, evidence_sha256=LOCAL[svg]["sha256"], distribution="LOCAL_ONLY",
         quote="9 Cổng vào cho xe đầu kéo", retrieval_method="HTTP_200_ORIGINAL_BYTES",
         robots_check="hict.net.vn/robots.txt does not disallow /dich-vu/", data_status="real", verification_status="PENDING",
         limitations="legend read visually from the rendered map (text is outlined in the SVG); schematic, no coordinates"),
    dict(evidence_id="EV18R_OSM_CONTEXT", source_name="OpenStreetMap contributors (ODbL 1.0), BBBike extract corridor.osm.pbf",
         source_type="derived", source_url=OSM_URL, accessed_at="2026-10-23T00:00:00Z", publication_date="2026-10-23",
         evidence_file=f"{REL}/evidence/osm_context_2026-10-23.json", evidence_sha256=sha(EV / "osm_context_2026-10-23.json"),
         distribution="IN_REPO_ODBL_ATTRIBUTED", quote="", retrieval_method="osm_context_extract.py on local PBF sha256 a404a728…a565",
         robots_check="n/a (local file)", data_status="estimated", verification_status="PENDING",
         limitations="OSM is not field verification; accessed_at is the extract replication timestamp"),
    dict(evidence_id="EV18R_OSM_ACCESS_CHECK", source_name="OpenStreetMap contributors (ODbL 1.0), BBBike extract corridor.osm.pbf",
         source_type="derived", source_url=OSM_URL, accessed_at="2026-10-23T00:00:00Z", publication_date="2026-10-23",
         evidence_file=f"{REL}/evidence/access_check_2026-10-23.json", evidence_sha256=sha(EV / "access_check_2026-10-23.json"),
         distribution="IN_REPO_ODBL_ATTRIBUTED", quote="", retrieval_method="access_check.py on local PBF + identity-routing route evidence",
         robots_check="n/a (local file)", data_status="estimated", verification_status="PENDING",
         limitations="local directed graph approximates the OSMnx drive_service filter; turn restrictions not modelled"),
]
write(PKG / "evidence_register.csv", [{k: r.get(k, "") for k in REG_COLS} for r in reg])

INPUT_FILES = ["README.md", "coordinate_comparison.csv", "node_provenance.csv", "osm_feature_checks.csv",
               "affected_routes.csv", "source_registry.csv", "param_catalog.csv", "coordinate_decisions.csv",
               "route_conditions.csv", "integration_plan.csv", "evidence_register.csv",
               "evidence/hict_berth_coordinates_wgs84.csv", "evidence/hict_berth_coordinates_wgs84.md",
               "evidence/osm_context_2026-10-23.json", "evidence/access_check_2026-10-23.json",
               "build_review.py", "build_registry.py", "build_decisions.py", "access_check.py",
               "osm_context_extract.py", "test_node_coordinate_review.py", ".gitignore"]
manifest = {
    "package": "node-coordinate-review-v1-2026-12-10",
    "stage": "DATA-18C candidate coordinates locked (owner decision 2026-12-10); not applied to operational data",
    "owner_decision_date": DECISION_DATE,
    "base_commit": "8b319a4",
    "external_inputs": {"corridor.osm.pbf": "a404a72828e014de439e3d7b2e9155ab4b89d68246fa1e1bc00abc94bee1a565"},
    "inputs_sha256": {f"{REL}/{n}": sha(PKG / n) for n in INPUT_FILES if n != "README.md"},
    "local_only_evidence": {
        "note": "Archived by the author but not redistributed in the repository (reuse licence not verified). "
                "URL, access time, publisher and SHA-256 are kept here and in evidence_register.csv.",
        "files": LOCAL,
    },
}
(PKG / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
print("decisions", len(decisions), "route_conditions", len(route_rows), "local_only", len(LOCAL))
