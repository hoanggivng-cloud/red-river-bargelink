"""Build the ROAD-FINAL review tables from evidence/road_final_analysis.json (no graph needed).

Labels: the road-access-v1 contract fields are copied unchanged (osm_path_classification, routing_status,
candidate_admissibility, operational_status=NEEDS_VERIFICATION). The review label uses the pipeline-guard mapping
(network_check.classify): VERIFIED is never assigned. BLOCKED_ORIGIN_CONNECTOR is a research flag from DATA-18C,
not a contract or operational status.
"""
import csv
import hashlib
import importlib.util
import json
import sys

sys.dont_write_bytecode = True
from pathlib import Path

PKG = Path(__file__).resolve().parent
ROOT = PKG.parents[2]
REL = PKG.relative_to(ROOT).as_posix()
EV = PKG / "evidence"
ACC = ROOT / "data/research/road-access-v1-2026-11-23"
A = json.loads((EV / "road_final_analysis.json").read_text(encoding="utf-8"))
P20, P40 = "CONTAINER_20FT_UNKNOWN", "CONTAINER_40FT_UNKNOWN"
ANALYSIS = f"{REL}/evidence/road_final_analysis.json"
HP_EXCERPT = f"{REL}/evidence/external/logistics-gov-vn_hai-phong-phan-luong-xe-tai_excerpt.md"
HP_HTML = f"{REL}/evidence/external/logistics-gov-vn_hai-phong-phan-luong-xe-tai_2017-12-21.html"
CAUHO = f"{REL}/evidence/external/cau-ho-2024-references.md"


def rows(p):
    with open(p, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def write(name, data):
    with open(PKG / name, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(data[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(data)


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


spec = importlib.util.spec_from_file_location("network_check", ROOT / "data/research/pipeline-guard-v1-2026-12-06/network_check.py")
nc = importlib.util.module_from_spec(spec)
spec.loader.exec_module(nc)

RAW = {(r["route_id"], r["profile_id"]): r for r in rows(ACC / "route_access.csv")}
ALT = {(r["route_id"], r["profile_id"]): r for r in rows(ACC / "alternative_routes.csv")}
ROUTE_COND = {r["route_id"]: r for r in rows(ROOT / "data/research/node-coordinate-review-v1-2026-12-10/route_conditions.csv")}


def names(path_review):
    out = []
    for e in path_review["restricted_edges"]:
        label = "/".join(e["names"]) or ",".join(e["highway"])
        tags = ";".join(f"{k}={v}" for k, v in sorted(e["graph_tags"].items()) if k not in ("width", "est_width"))
        if tags and e["assessment_state"] != "NO_RESTRICTION_FOUND":
            out.append(f"{label} [{tags}] {e['assessment_state']}")
    return " | ".join(dict.fromkeys(out))


HP_FLAG = "HP_URBAN_TRUCK_RULE_CONFLICT"
CAUHO_FLAG = "CAU_HO_TEMPORARY_BAN_2024_UNRESOLVED"

# ------------------------------------------------------------------------------------------- A. 16-route review
review = []
for rid, r in A["routes"].items():
    o = r["original"]
    c20 = r["profiles"][P20]["candidate"]
    c40 = r["profiles"][P40]["candidate"]
    raw, alt = RAW[(rid, P20)], ALT[(rid, P20)]
    raw_label, alt_label = nc.classify(raw, "raw"), nc.classify(alt, "alt")
    flags = []
    if r["origin_id"] == "KCN006":
        flags.append("BLOCKED_ORIGIN_CONNECTOR")
    if r["origin_id"] == "KCN005":
        flags.append("KCN005_ACCESS_JUNCTION_NO_GATE_EVIDENCE")
    rnames = names(c20) + " " + names(o)
    if "Cầu Lạc Long" in rnames:
        flags.append(HP_FLAG)
    if "Cầu Hồ" in rnames:
        flags.append(CAUHO_FLAG)
    review_label = "BLOCKED_ORIGIN_CONNECTOR" if "BLOCKED_ORIGIN_CONNECTOR" in flags else alt_label
    if review_label == "BLOCKED_ORIGIN_CONNECTOR":
        use = ("not usable as routed: origin snapped mid on-ramp; research trial from connector candidate "
               "3328106640 exists (kcn006_trial_routes.csv), pending owner approval")
    elif review_label == "RESTRICTED":
        use = ("candidate distance only; vehicle-dependent OSM limits undecided (no vehicle spec) and "
               + ("Hải Phòng inner-city truck rule (2017 summary) conflicts with the Cầu Lạc Long/Bạch Đằng leg"
                  if HP_FLAG in flags else "unresolved restrictions"))
    else:
        use = "candidate distance only; no stored OSM restriction on the contract candidate; not access approval"
    missing = ["field/signage check", "vehicle specification (gross, height) for limit checks", "gate access evidence at both ends"]
    if HP_FLAG in flags:
        missing.append("current Hải Phòng truck-zone decision (legal text) and a route avoiding the restricted inner-city streets")
    if CAUHO_FLAG in flags:
        missing.append("current status of the Cầu Hồ heavy-vehicle ban (bacninh.gov.vn, manual collection)")
    if "BLOCKED_ORIGIN_CONNECTOR" in flags:
        missing.append("owner approval of the KCN006 connector candidate and re-run of the contract routing")
    review.append({
        "route_id": rid, "origin_id": r["origin_id"], "dest_id": r["dest_id"],
        "origin_snap_osm_node": r["origin_snap"]["osm_node"], "origin_snap_m": f"{float(r['origin_snap']['snap_distance_m']):.1f}",
        "dest_snap_osm_node": r["dest_snap"]["osm_node"], "dest_snap_m": f"{float(r['dest_snap']['snap_distance_m']):.1f}",
        "original_distance_km": f"{o['distance_km']:.9f}", "original_edge_count": o["edge_count"],
        "original_osm_path_classification": raw["osm_path_classification"], "original_review_label": raw_label,
        "candidate_distance_km": f"{c20['distance_km']:.9f}", "candidate_edge_count": c20["edge_count"],
        "candidate_routing_status": alt["routing_status"], "candidate_admissibility": alt["candidate_admissibility"],
        "candidate_osm_path_classification": alt["osm_path_classification"],
        "profiles_20ft_40ft_same_path": str(c20["edge_ids"] == c40["edge_ids"]).lower(),
        "oneway_against_original": len(o["oneway_against_direction"]),
        "oneway_against_candidate": len(c20["oneway_against_direction"]),
        "direction_unchecked_edges": o["direction_unchecked"] + c20["direction_unchecked"],
        "access_no_edges_original": o["tag_groups"]["access_no"], "access_no_edges_candidate": c20["tag_groups"]["access_no"],
        "access_private_edges_candidate": c20["tag_groups"]["access_private_or_permit"],
        "hgv_no_edges_candidate": c20["tag_groups"]["hgv_no"], "hgv_conditional_edges_candidate": c20["tag_groups"]["hgv_conditional"],
        "maxweight_edges_candidate": c20["tag_groups"]["maxweight"], "maxheight_edges_candidate": c20["tag_groups"]["maxheight"],
        "unknown_turns_candidate": c20["contract_screen"]["unknown_turn_count"],
        "restricted_segments_candidate": names(c20), "restricted_segments_original": names(o),
        "source_status": "OSM_DERIVED_NOT_FIELD_VERIFIED", "review_label": review_label,
        "research_flags": ";".join(flags), "usability_conclusion": use, "missing_for_verification": "; ".join(missing),
        "verification_status": "PENDING", "operational_status": "NEEDS_VERIFICATION", "logistics_ready": "false",
        "evidence_file": ANALYSIS,
    })
write("route_review.csv", review)

# ------------------------------------------------------------------------------------------- B/C. KCN006 connector
k6 = A["kcn006"]
cand_rows = []
for rank, c in enumerate(k6["candidates"], 1):
    inc = c["incident_edges"]
    reason = []
    if not c["c1_not_motorway_or_link_only"]:
        reason.append("only motorway/motorway_link edges")
    if not c["c2_ground_level_edge"]:
        reason.append("no ground-level non-motorway edge (bridge/overpass or ramp only)")
    if not c["c4_in_or_at_park_le_50m"]:
        reason.append("outside park polygon > 50 m")
    if not c["c5_has_legal_entry_and_exit"]:
        reason.append("no legal entry and exit on ground-level roads")
    if c["c1_not_motorway_or_link_only"] and c["c2_ground_level_edge"] and c["c4_in_or_at_park_le_50m"] and c["c5_has_legal_entry_and_exit"] and not c["c6_park_reach_ge_95pct"]:
        reason.append("park road network cannot reach it without motorway edges")
    if c["eligible"] and not c["c3_main_road_edge"]:
        reason.append("eligible but not on a main park road (service/residential/ramp junction only)")
    if c["eligible"] and c["c3_main_road_edge"] and c["osm_node"] != k6["selected"]:
        reason.append("eligible on a main road but ranked lower (farther from the locked point)")
    cand_rows.append({
        "rank": rank, "osm_node": c["osm_node"], "lat": f"{c['lat']:.7f}", "lon": f"{c['lon']:.7f}",
        "dist_to_locked_point_m": c["dist_to_locked_point_m"], "dist_to_park_polygon_m": c["dist_to_park_polygon_m"],
        "incident_highways": ";".join(sorted({h for e in inc for h in e["highway"]})),
        "incident_names": ";".join(sorted({n for e in inc for n in e["names"]})),
        "has_motorway_edge": str(any(e["motorway"] for e in inc)).lower(), "has_bridge_edge": str(any(e["bridge"] for e in inc)).lower(),
        "c1_not_motorway_only": str(c["c1_not_motorway_or_link_only"]).lower(), "c2_ground_level_edge": str(c["c2_ground_level_edge"]).lower(),
        "c3_main_road_edge": str(c["c3_main_road_edge"]).lower(), "c4_in_or_at_park_le_50m": str(c["c4_in_or_at_park_le_50m"]).lower(),
        "c5_legal_entry_and_exit": str(c["c5_has_legal_entry_and_exit"]).lower(), "c6_park_reach_ge_95pct": str(c["c6_park_reach_ge_95pct"]).lower(),
        "park_nodes_reaching_without_motorway": c.get("park_nodes_reaching_without_motorway", ""), "park_nodes": c.get("park_nodes", ""),
        "eligible": str(c["eligible"]).lower(), "selected": str(c["osm_node"] == k6["selected"]).lower(),
        "is_original_snap": str(c["osm_node"] == k6["original_snap"]["osm_node"]).lower(),
        "not_selected_reason": "; ".join(reason) if c["osm_node"] != k6["selected"] else "",
        "status": "CANDIDATE_NOT_FIELD_VERIFIED" if c["osm_node"] == k6["selected"] else "",
    })
write("kcn006_connector_candidates.csv", cand_rows)

trial_rows = []
for rid, t in k6["trials"].items():
    o = A["routes"][rid]["original"]
    c = A["routes"][rid]["profiles"][P20]["candidate"]

    def add(scenario, pr, origin, evidence, status=""):
        first = pr["first_edges"]
        trial_rows.append({
            "route_id": rid, "scenario": scenario, "origin_osm_node": origin,
            "distance_km": f"{pr['distance_km']:.9f}", "delta_vs_original_km": f"{pr['distance_km'] - o['distance_km']:.9f}",
            "edge_count": pr["edge_count"], "motorway_edges": pr["motorway_edges"],
            "first_edges": " > ".join(f"{'/'.join(e['names']) or ','.join(e['highway'])}({','.join(e['highway'])},{','.join(e['oneway'])})" for e in first),
            "oneway_against": len(pr["oneway_against_direction"]), "direction_unchecked": pr["direction_unchecked"],
            "osm_path_classification": pr["contract_screen"]["osm_path_classification"],
            "blocked_edges": pr["contract_screen"]["blocked_edge_count"], "unknown_edges": pr["contract_screen"]["unknown_edge_count"],
            "unknown_turns": pr["contract_screen"]["unknown_turn_count"], "restricted_segments": names(pr),
            "routing_status": status or "CANDIDATE_FOUND", "operational_status": "NEEDS_VERIFICATION",
            "logistics_ready": "false", "evidence_file": evidence,
        })

    add("ORIGINAL_RAW_SNAP_ON_RAMP", o, k6["original_snap"]["osm_node"], A["routes"][rid]["original_evidence"])
    add("CONTRACT_CANDIDATE_SNAP_ON_RAMP", c, k6["original_snap"]["osm_node"], A["routes"][rid]["profiles"][P20]["contract_evidence"])
    add("TRIAL_RAW_CONNECTOR_CANDIDATE", t["raw_shortest"], k6["selected"], ANALYSIS)
    for pid in (P20, P40):
        add(f"TRIAL_CONTRACT_CONNECTOR_CANDIDATE_{pid}", t["profiles"][pid], k6["selected"],
            f"{REL}/evidence/trial_routes/{rid}__{pid}.json", t["profiles"][pid]["routing_status"])
write("kcn006_trial_routes.csv", trial_rows)

# ------------------------------------------------------------------------------------------- E/F. KCN005 / KCN004
def node_checks(key, nid, extra):
    x = A[key]
    pr = x["profiles"][P20]
    tags = x["restriction_tags_within_1500m_or_in_park"]
    blocked = [t for t in tags if t["state"] == "BLOCKED"]
    limits = [t for t in tags if any(k in t["graph_tags"] for k in ("maxweight", "maxheight", "hgv:conditional"))]
    out = [
        {"node_id": nid, "check": "Q1 graph connection park <-> snap",
         "result": f"{pr['park_nodes_reaching_snap']}/{x['park_nodes']} park road nodes reach snap {x['snap']['osm_node']}; "
                   f"{pr['park_nodes_reached_from_snap']}/{x['park_nodes']} reached from it (contract blocked edges removed, 4 km box)",
         "status": "CONNECTED_IN_GRAPH" if pr["park_nodes_reaching_snap"] >= 0.95 * x["park_nodes"] else "PARTIAL"},
        {"node_id": nid, "check": "Q2 locked point vs park polygon",
         "result": f"{x['park_name']} ({x['park_polygon']}): inside={str(x['point_inside_park']).lower()}, distance {x['point_to_park_m']} m",
         "status": "INSIDE" if x["point_inside_park"] else "OUTSIDE"},
        {"node_id": nid, "check": "Q3 access=no/private, hgv=no within 1.5 km or in park",
         "result": f"{len(blocked)} directed edges BLOCKED: " + "; ".join(sorted({f"{t['osmid']} {t['graph_tags']} in_park={t['in_park']}" for t in blocked})),
         "status": "PRESENT" if blocked else "NONE_IN_GRAPH_TAGS"},
        {"node_id": nid, "check": "Q4 maxweight/maxheight/hgv:conditional within 1.5 km or in park",
         "result": f"{len(limits)} directed edges" + (": " + "; ".join(sorted({f"{t['osmid']} {t['graph_tags']}" for t in limits})) if limits else ""),
         "status": "PRESENT" if limits else "NONE_IN_GRAPH_TAGS"},
        {"node_id": nid, "check": "Q5 official gate evidence",
         "result": "no official source on the truck gate found (DATA-18R/18C); *.bacninh.gov.vn needs manual collection",
         "status": "MISSING"},
    ]
    return out + extra


k5_extra = [{"node_id": "KCN005", "check": "Q6 alternative routes reduce restrictions",
             "result": (f"ICD: original {RAW[('ROAD_KCN005_ICD001_GATE', P20)]['blocked_edge_count']} BLOCKED access=no edges "
                        f"(Phố Cổng Tiền area) -> contract candidate {ALT[('ROAD_KCN005_ICD001_GATE', P20)]['blocked_edge_count']} blocked, "
                        f"+{float(ALT[('ROAD_KCN005_ICD001_GATE', P20)]['delta_km']) * 1000:.0f} m; PORT: same path, "
                        f"{ALT[('ROAD_KCN005_PORT001_GATE', P20)]['unknown_edge_count']} UNKNOWN edges remain (maxheight 4.75 Hầm chui Khả Lễ, hgv>=15t Cầu Hồ, maxweight 20 Cầu Lạc Long)"),
             "status": "ICD_IMPROVED_PORT_UNCHANGED"}]
k4_extra = [{"node_id": "KCN004", "check": "Q6 alternative routes reduce restrictions",
             "result": (f"ICD: original {RAW[('ROAD_KCN004_ICD001_GATE', P20)]['blocked_edge_count']} BLOCKED access=no edges "
                        f"-> contract candidate {ALT[('ROAD_KCN004_ICD001_GATE', P20)]['blocked_edge_count']} blocked, "
                        f"+{float(ALT[('ROAD_KCN004_ICD001_GATE', P20)]['delta_km']) * 1000:.0f} m; PORT: same path, "
                        f"{ALT[('ROAD_KCN004_PORT001_GATE', P20)]['unknown_edge_count']} UNKNOWN edges remain"),
             "status": "ICD_IMPROVED_PORT_UNCHANGED"}]
write("kcn005_checks.csv", node_checks("kcn005", "KCN005", k5_extra))
write("kcn004_checks.csv", node_checks("kcn004", "KCN004", k4_extra))

# ------------------------------------------------------------------------------------------- G. restrictions
restr = {}
paths = []
for rid, r in A["routes"].items():
    paths += [(rid, "ORIGINAL", r["original"]), (rid, "CONTRACT_CANDIDATE", r["profiles"][P20]["candidate"])]
for rid, t in k6["trials"].items():
    paths.append((rid, "KCN006_TRIAL", t["profiles"][P20]))
for rid, kind, pr in paths:
    for e in pr["restricted_edges"]:
        tags = {k: v for k, v in e["graph_tags"].items() if k not in ("width", "est_width")}
        if not tags or e["assessment_state"] == "NO_RESTRICTION_FOUND":
            continue
        key = e["osmid"] if isinstance(e["osmid"], str) else json.dumps(e["osmid"])
        x = restr.setdefault(key, {"e": e, "tags": tags, "uses": set(), "edges": 0})
        x["uses"].add(f"{rid}:{kind}")
EXT = {
    "Cầu Lạc Long": ("SECONDARY_OFFICIAL_PORTAL_2017", HP_EXCERPT,
                     "logistics.gov.vn 21/12/2017: Bạch Đằng from Chân cầu Lạc Long, trucks KLCC <=7,5 t only; trucks banned in the restricted inner-city zone. Not the legal text; 2026 validity unverified"),
    "Cầu Hồ": ("OFFICIAL_TEMPORARY_2024_NOT_RETRIEVED", CAUHO,
               "Bắc Ninh portal (search excerpt): trucks >=15 t banned from 11/9/2024 (storm No. 3) until further notice; current status unknown"),
}
restr_rows = []
for key, x in restr.items():
    e = x["e"]
    label = "/".join(e["names"]) or ",".join(e["highway"])
    ext = next((v for k, v in EXT.items() if k in label), None)
    vdep = any(k in x["tags"] for k in ("maxweight", "maxheight", "maxwidth", "maxaxleload")) or any(":conditional" in k for k in x["tags"])
    restr_rows.append({
        "osm_ways": key, "label": label, "highway": ",".join(e["highway"]),
        "osm_tags": json.dumps(x["tags"], ensure_ascii=False, sort_keys=True), "contract_state": e["assessment_state"],
        "contract_reasons": ";".join(e["assessment_reasons"]),
        "A_osm_declared": "true", "B_official_confirmed": "false",
        "C_evidence_insufficient": "true", "D_vehicle_dependent": str(vdep).lower(),
        "external_reference_status": ext[0] if ext else "NONE_FOUND",
        "external_reference_file": ext[1] if ext else "", "external_note": ext[2] if ext else "",
        "routes": ";".join(sorted(x["uses"])),
        "evidence_file": ANALYSIS,
    })
restr_rows.sort(key=lambda r: (r["contract_state"], r["label"]))
write("restrictions.csv", restr_rows)

# ------------------------------------------------------------------------------------------- H. alternatives
alts = []
for rid, r in A["routes"].items():
    raw, alt = RAW[(rid, P20)], ALT[(rid, P20)]
    alts.append({
        "route_id": rid, "alternative": "ROAD_ACCESS_V1_CONTRACT_CANDIDATE",
        "policy": alt["policy"], "filter_conditions": "remove only certain OSM prohibitions (BLOCKED edges/nodes) and known PBF via-node turn bans; UNKNOWN kept; profiles CONTAINER_20FT/40FT_UNKNOWN (no vehicle spec)",
        "original_distance_km": raw["original_distance_km"], "alternative_distance_km": alt["alternative_distance_km"],
        "delta_km": alt["delta_km"], "path_changed": alt["path_changed"],
        "blocked_edges_before": raw["blocked_edge_count"], "blocked_edges_after": alt["blocked_edge_count"],
        "unknown_edges_before": raw["unknown_edge_count"], "unknown_edges_after": alt["unknown_edge_count"],
        "reduces_certain_violations": str(int(raw["blocked_edge_count"]) > int(alt["blocked_edge_count"] or 0)).lower(),
        "routing_status": alt["routing_status"], "candidate_admissibility": alt["candidate_admissibility"],
        "evidence_file": A["routes"][rid]["profiles"][P20]["contract_evidence"],
    })
for row in trial_rows:
    if row["scenario"].startswith("TRIAL_CONTRACT") and P20 in row["scenario"]:
        alts.append({
            "route_id": row["route_id"], "alternative": "KCN006_CONNECTOR_TRIAL",
            "policy": "REMOVE_CERTAIN_OSM_PROHIBITIONS_AND_KNOWN_PBF_NODE_TURNS_ONLY (road-access-v1, unchanged)",
            "filter_conditions": "same contract filter; origin moved from on-ramp node to connector candidate 3328106640 (Đường Trục chính KCN Tiên Sơn)",
            "original_distance_km": A["routes"][row["route_id"]]["original"]["distance_km"],
            "alternative_distance_km": row["distance_km"], "delta_km": row["delta_vs_original_km"], "path_changed": "true",
            "blocked_edges_before": RAW[(row["route_id"], P20)]["blocked_edge_count"], "blocked_edges_after": row["blocked_edges"],
            "unknown_edges_before": RAW[(row["route_id"], P20)]["unknown_edge_count"], "unknown_edges_after": row["unknown_edges"],
            "reduces_certain_violations": "false", "routing_status": row["routing_status"],
            "candidate_admissibility": "UNDETERMINED_RESTRICTIONS" if int(row["unknown_edges"]) or int(row["unknown_turns"]) else "NO_STORED_OSM_RESTRICTION_FOUND_NOT_ACCESS_APPROVAL",
            "evidence_file": row["evidence_file"],
        })
write("alternative_routes.csv", alts)

# ------------------------------------------------------------------------------------------- I. provenance
prov = []
for r in review:
    rid = r["route_id"]
    prov.append({
        "route_id": rid, "data_source": "OpenStreetMap contributors (ODbL 1.0), BBBike extract corridor.osm.pbf",
        "osm_snapshot": A["osm_data_timestamp"], "source_url": A["graph_source_url"], "source_accessed_at": A["graph_accessed_at"],
        "pbf_sha256": A["pbf_sha256"], "graph_sha256": A["graph_sha256"], "graph_method": A["graph_method"],
        "relevant_edge_attributes": r["restricted_segments_candidate"] or "none stored on candidate",
        "supporting_evidence": ";".join(filter(None, [A["routes"][rid]["original_evidence"], A["routes"][rid]["profiles"][P20]["contract_evidence"],
                                                     HP_EXCERPT if HP_FLAG in r["research_flags"] else "", CAUHO if CAUHO_FLAG in r["research_flags"] else ""])),
        "assessment_method": "road-access-v1 classify/screen/turn rules re-run on locked graph + PBF oneway node-order check + park connectivity BFS",
        "verification_status": "PENDING", "limitations": "OSM is not a legal permit for container trucks; no field/signage check; vehicle dimensions/weight unknown; connectors excluded",
        "evidence_file": ANALYSIS,
    })
write("provenance.csv", prov)

# ------------------------------------------------------------------------------------------- J/K. unverified / blocked
write("unverified_routes.csv", [{"route_id": r["route_id"], "review_label": r["review_label"], "research_flags": r["research_flags"],
                                 "missing_for_verification": r["missing_for_verification"]} for r in review])
blocked = [{"route_id": r["route_id"], "block_type": "BLOCKED_ORIGIN_CONNECTOR", "contract_routing_status": r["candidate_routing_status"],
            "blocker": "origin snap 8831708687 on oneway on-ramp way/326189311; connector candidate 3328106640 pending approval",
            "evidence_file": ANALYSIS} for r in review if r["review_label"] == "BLOCKED_ORIGIN_CONNECTOR"]
blocked += [{"route_id": r["route_id"], "block_type": "UNROUTABLE", "contract_routing_status": r["candidate_routing_status"],
             "blocker": "no path under contract filter", "evidence_file": ANALYSIS} for r in review if r["candidate_routing_status"] == "UNROUTABLE"]
write("blocked_routes.csv", blocked)

# ------------------------------------------------------------------------------------------- L. integration list
plan = [
    ("data/research/identity-routing-v1-2026-11-22/snaps.csv", "NEW_VERSION_AFTER_APPROVAL", "KCN006 connector 3328106640 replaces nearest-node snap only after owner approval"),
    ("data/research/identity-routing-v1-2026-11-22/routes.csv", "NEW_VERSION_AFTER_APPROVAL", "ROAD_KCN006_* recomputed from the connector; never edit by hand"),
    ("data/research/road-access-v1-2026-11-23/*", "REGENERATE_WITH_TV1", "manifest byte-anchored by tv2-pre-contract-audit (31a7a677); data_contract.py checks it"),
    ("data/research/road-access-v1-2026-11-23/vehicle_profiles.json", "NEEDS_DATA", "gross/height/width of the container tractor-trailer to decide maxweight 20, hgv>=15 t, maxheight 4.75"),
    ("data/processed/routes.csv", "REGENERATE_BY_SCRIPT", "16 road routes with DATA-18C endpoints; truck_access_status stays UNVERIFIED"),
    ("data/processed/nodes_candidates.csv", "REGENERATE_BY_SCRIPT", "DATA-18C coordinates via data/collection inputs"),
    ("data/source_registry.csv", "APPEND_AFTER_APPROVAL", "Hải Phòng truck-zone legal text; Cầu Hồ current notice (manual collection)"),
    ("data/research/source-lock-v2-2026-12-10/source_lock_v2.json", "REBUILD_NEW_VERSION", "after any regenerated protected input"),
    ("data/road_routing/evidence/road.graphml", "NO_CHANGE", "locked external graph"),
]
write("integration_plan.csv", [{"path": p, "action": a, "note": n} for p, a, n in plan])

# ------------------------------------------------------------------------------------------- evidence register + manifest
LOCAL = {HP_HTML: {"sha256": "2933bda6dab579d10de30a5f268888b691a28fa5a2d6366865e17f9501be5779", "evidence_id": "EVRF_HP_TRUCK_2017",
                   "source_url": "https://logistics.gov.vn/hai-phong-quy-dinh-moi-ve-phan-luong-xe-tai-xe-khach/",
                   "accessed_at": "2026-12-10T09:37:20Z", "publisher": "Cổng thông tin Logistics Việt Nam (logistics.gov.vn)",
                   "reason": "NOT_REDISTRIBUTED_LICENCE_NOT_VERIFIED: full page archived locally only; short quotation kept in the excerpt"}}
p = ROOT / HP_HTML
if p.is_file() and sha(p) != LOCAL[HP_HTML]["sha256"]:
    raise SystemExit("LOCAL_ONLY hash mismatch " + HP_HTML)
COLS = ["evidence_id", "source_name", "source_type", "source_url", "accessed_at", "publication_date", "evidence_file",
        "evidence_sha256", "distribution", "quote", "data_status", "verification_status", "limitations"]
reg = [
    {"evidence_id": "EVRF_HP_TRUCK_2017", "source_name": LOCAL[HP_HTML]["publisher"], "source_type": "article",
     "source_url": LOCAL[HP_HTML]["source_url"], "accessed_at": LOCAL[HP_HTML]["accessed_at"], "publication_date": "2017-12-21",
     "evidence_file": HP_HTML, "evidence_sha256": LOCAL[HP_HTML]["sha256"], "distribution": "LOCAL_ONLY",
     "quote": "Xe ô tô tải: Cấm lưu thông trên các tuyến đường trong phạm vi hạn chế.", "data_status": "estimated",
     "verification_status": "PENDING", "limitations": "2017 portal summary, not the legal text; validity in 2026 not verified"},
    {"evidence_id": "EVRF_HP_TRUCK_2017_EXCERPT", "source_name": LOCAL[HP_HTML]["publisher"], "source_type": "article",
     "source_url": LOCAL[HP_HTML]["source_url"], "accessed_at": LOCAL[HP_HTML]["accessed_at"], "publication_date": "2017-12-21",
     "evidence_file": HP_EXCERPT, "evidence_sha256": sha(ROOT / HP_EXCERPT), "distribution": "IN_REPO_SHORT_QUOTATION",
     "quote": "2 | Bạch Đằng | Chân cầu Lạc Long | Ngã 3 Xi Măng | Xe ô tô tải có KLCC ≤7,5 tấn đi 2 chiều từ điểm (1) đến điểm (2)",
     "data_status": "estimated", "verification_status": "PENDING", "limitations": "short quotation; see LOCAL_ONLY page"},
    {"evidence_id": "EVRF_CAU_HO_2024", "source_name": "Cổng TTĐT tỉnh Bắc Ninh / VietnamPlus (search excerpts)", "source_type": "article",
     "source_url": "https://congtt.bacninh.gov.vn/news/-/details/20182/cau-ho-cam-xe-khach-tu-9-cho-ngoi-tro-len-xe-tai-co-tai-trong-15-tan-luu-thong-tu-12-gio-ngay-11-9-72838341",
     "accessed_at": "2026-12-10", "publication_date": "2024-09-11", "evidence_file": CAUHO, "evidence_sha256": sha(ROOT / CAUHO),
     "distribution": "IN_REPO_REFERENCE_NOT_RETRIEVED", "quote": "CẦU HỒ: Cấm xe khách từ 9 chỗ ngồi trở lên, xe tải có tải trọng ≥ 15 tấn lưu thông từ 12 giờ ngày 11/9",
     "data_status": "estimated", "verification_status": "PENDING",
     "limitations": "search-engine excerpt; bacninh.gov.vn blocks bots, page not retrieved; temporary 2024 measure; accessed_at is the search date (time not recorded)"},
    {"evidence_id": "EVRF_ANALYSIS", "source_name": "OpenStreetMap contributors (ODbL 1.0) via locked graph and PBF", "source_type": "derived",
     "source_url": A["graph_source_url"], "accessed_at": A["graph_accessed_at"], "publication_date": A["osm_data_timestamp"][:10],
     "evidence_file": ANALYSIS, "evidence_sha256": sha(ROOT / ANALYSIS), "distribution": "IN_REPO_ODBL_ATTRIBUTED", "quote": "",
     "data_status": "estimated", "verification_status": "PENDING", "limitations": "OSM is not field or legal verification"},
]
for f in sorted((EV / "trial_routes").glob("*.json")):
    rel = f.relative_to(ROOT).as_posix()
    reg.append({"evidence_id": "EVRF_TRIAL_" + f.stem.upper().replace("-", "_"), "source_name": "road_final_review.py trial (contract policy)",
                "source_type": "derived", "source_url": A["graph_source_url"], "accessed_at": A["graph_accessed_at"],
                "publication_date": A["osm_data_timestamp"][:10], "evidence_file": rel, "evidence_sha256": sha(f),
                "distribution": "IN_REPO_ODBL_ATTRIBUTED", "quote": "", "data_status": "estimated", "verification_status": "PENDING",
                "limitations": "research trial from a connector candidate; not an operational route"})
write("evidence_register.csv", [{c: r.get(c, "") for c in COLS} for r in reg])

FILES = sorted(p.relative_to(PKG).as_posix() for p in PKG.rglob("*") if p.is_file()
               and "__pycache__" not in p.parts and p.name not in ("manifest.json", "README.md")
               and p.relative_to(ROOT).as_posix() not in LOCAL)
manifest = {
    "package": "road-final-review-v1-2026-12-10", "base_commit": "eeab7c3",
    "graph_sha256": A["graph_sha256"], "pbf_sha256": A["pbf_sha256"], "osm_data_timestamp": A["osm_data_timestamp"],
    "contract": "road-access-v1-2026-11-23 (enums unchanged); review labels via pipeline-guard network_check.classify",
    "inputs_sha256": {f"{REL}/{n}": sha(PKG / n) for n in FILES},
    "local_only_evidence": {"note": "Archived by the author but not redistributed (reuse licence not verified).", "files": LOCAL},
}
(PKG / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
counts = {}
for r in review:
    counts[r["review_label"]] = counts.get(r["review_label"], 0) + 1
print("routes", len(review), counts, "restrictions", len(restr_rows), "alternatives", len(alts))
