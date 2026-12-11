"""TV2-DATA-ROAD-LEGAL: map current traffic rules onto the OSM edges of the 16 routes and search HICT alternatives.

Read-only on every input. Re-uses road-final-review-v1 helpers (PBF way tags, oneway check, path_review) and the
road-access-v1 contract code (screen_graph, turn rules, turn_candidate_tree) on the locked road.graphml.

1. For every route (contract candidate path, plus the KCN006 connector trial), list the edges whose PBF way name
   matches a road named in a legal source AND whose midpoint lies in the area that source covers (name alone is never
   enough: "Bạch Đằng" / "Võ Nguyên Giáp" also exist outside Hải Phòng). Area boxes are research filters, recorded.
2. Alternatives to PORT001_GATE (HICT) under documented filter policies, all ON TOP of the unchanged contract filter
   (certain OSM prohibitions + known PBF turn bans removed, oneway never reversed, UNKNOWN kept unless the policy says):
     S1_AVOID_LACLONG_BACHDANG_NTP   exclude Cầu Lạc Long / Bạch Đằng / Nguyễn Tri Phương edges inside AREA_HP_CORE
     S2_AVOID_CENTRAL_AREA_BOUNDARY  S1 + every road named as a boundary of Khu vực 1 (AREA_HP_CORE) or Khu vực 2
                                     (AREA_HD_CORE) in QĐ 11/2026/QĐ-UBND Điều 3 khoản 4
     S3_S2_PLUS_VEHICLE_LIMITS       S2 + every edge the contract leaves UNKNOWN (maxweight, maxheight, hgv:conditional)
   Excluding an edge here is a routing policy for research, not a claim that the edge is legally closed.

usage: road-routing python road_legal_review.py --external-root E:/DATTSM --pbf E:/BargeLink_OSM/corridor.osm.pbf
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import unicodedata
from pathlib import Path

sys.dont_write_bytecode = True
PKG = Path(__file__).resolve().parent
ROOT = PKG.parents[2]
FINAL = ROOT / "data/research/road-final-review-v1-2026-12-10"
sys.path.insert(0, str(FINAL))
import road_final_review as rf  # noqa: E402

ra, rr = rf.ra, rf.rr
OUT_JSON = PKG / "evidence/road_legal_analysis.json"
FINAL_JSON = FINAL / "evidence/road_final_analysis.json"
KCN006_CONNECTOR = "3328106640"

# research boxes (lat_min, lat_max, lon_min, lon_max), WGS-84; used only to disambiguate same-name roads
AREAS = {
    "AREA_HP_CORE": (20.78, 20.90, 106.60, 106.80),   # Hải Phòng inner districts incl. Đình Vũ (Khu vực 1 roads)
    "AREA_HD_CORE": (20.90, 20.98, 106.27, 106.38),   # former Hải Dương city (Khu vực 2 roads)
    "AREA_CAU_HO": (21.02, 21.08, 106.05, 106.12),    # Cầu Hồ over Sông Đuống, QL38
    "AREA_KHA_LE": (21.10, 21.20, 105.95, 106.10),    # Nội Bài – Bắc Ninh expressway section near Bắc Ninh
}
# legal names -> (area, source ids)
LEGAL_NAMES = {
    "Cầu Lạc Long": ("AREA_HP_CORE", "HP_QD18_2020;HP_QD28_2017_SUPERSEDED"),
    "Bạch Đằng": ("AREA_HP_CORE", "HP_QD11_2026;HP_QD18_2020;HP_QD28_2017_SUPERSEDED"),
    "Nguyễn Tri Phương": ("AREA_HP_CORE", "HP_QD11_2026;HP_QD18_2020;HP_QD28_2017_SUPERSEDED"),
    "Hoàng Diệu": ("AREA_HP_CORE", "HP_QD11_2026;HP_QD18_2020"),
    "Hùng Vương": ("AREA_HP_CORE", "HP_QD11_2026;HP_QD18_2020"),
    "Lê Thánh Tông": ("AREA_HP_CORE", "HP_QD11_2026;HP_QD18_2020"),
    "Chùa Vẽ": ("AREA_HP_CORE", "HP_QD11_2026;HP_QD18_2020"),
    "Đình Vũ": ("AREA_HP_CORE", "HP_QD11_2026"),
    "Đặng Kinh": ("AREA_HP_CORE", "HP_QD11_2026"),
    "Bùi Viện": ("AREA_HP_CORE", "HP_QD11_2026"),
    "Nguyễn Trường Tộ": ("AREA_HP_CORE", "HP_QD11_2026"),
    "Trường Chinh": ("AREA_HP_CORE", "HP_QD11_2026;HP_QD18_2020"),
    "Nguyễn Văn Linh": ("AREA_HP_CORE", "HP_QD11_2026;HP_QD18_2020"),
    "Tôn Đức Thắng": ("AREA_HP_CORE", "HP_QD11_2026;HP_QD18_2020"),
    "Võ Nguyên Giáp": ("AREA_HD_CORE", "HP_QD11_2026"),
    "An Định": ("AREA_HD_CORE", "HP_QD11_2026"),
    "Thanh Niên": ("AREA_HD_CORE", "HP_QD11_2026"),
    "Lê Thanh Nghị": ("AREA_HD_CORE", "HP_QD11_2026"),
    "Cầu Hồ": ("AREA_CAU_HO", "BN_CAU_HO_2024_BAN;BN_CAU_HO_2025_REOPEN"),
    "Khả Lễ": ("AREA_KHA_LE", "NONE_FOUND"),
}
S1_NAMES = ("Cầu Lạc Long", "Bạch Đằng", "Nguyễn Tri Phương")
SCENARIOS = ("S1_AVOID_LACLONG_BACHDANG_NTP", "S2_AVOID_CENTRAL_AREA_BOUNDARY", "S3_S2_PLUS_VEHICLE_LIMITS")


def norm(s):
    return unicodedata.normalize("NFC", s or "").casefold()


def in_area(area, lat, lon):
    a = AREAS[area]
    return a[0] <= lat <= a[1] and a[2] <= lon <= a[3]


def edge_mid(g, u, v):
    return ((g.nodes[u]["y"] + g.nodes[v]["y"]) / 2, (g.nodes[u]["x"] + g.nodes[v]["x"]) / 2)


def edge_names(ways, osmid):
    ws = rf.way_summary(ways, osmid)
    return sorted({w.get("name", "") for w in ws} - {""}), sorted({w.get("highway", "") for w in ws}), \
        sorted({w.get("ref", "") for w in ws} - {""}), any(w.get("bridge") not in (None, "no") for w in ws)


def legal_matches(names, lat, lon):
    """(legal_name, area, sources, in_area) for every legal name contained in an edge name."""
    out = []
    for ln, (area, src) in LEGAL_NAMES.items():
        if any(norm(ln) in norm(n) for n in names):
            out.append((ln, area, src, in_area(area, lat, lon)))
    return out


def legal_edges(g, ways, edge_ids, graph_tags):
    rows = []
    for seq, (u, v, k) in enumerate(edge_ids):
        attr = g[u][v][k]
        lat, lon = edge_mid(g, u, v)
        names, hw, refs, bridge = edge_names(ways, attr["osmid"])
        for ln, area, src, inside in legal_matches(names, lat, lon):
            rows.append({"seq": seq, "edge_id": f"{u}-{v}-{k}", "osmid": str(attr["osmid"]), "road_name": "/".join(names),
                         "legal_name": ln, "area": area, "in_area": inside, "highway": hw, "ref": refs, "bridge": bridge,
                         "length_m": round(attr["length"], 3), "mid_lat": round(lat, 6), "mid_lon": round(lon, 6),
                         "oneway": sorted({rf.oneway_kind(w) for w in rf.way_summary(ways, attr["osmid"])}),
                         "direction_legal": rf.edge_direction(ways, u, v, attr["osmid"]),
                         "graph_tags": graph_tags(attr), "sources": src})
    return rows


def named_sequence(g, ways, edge_ids, area):
    """Ordered named roads (with km) of a path inside one area box, for manual review."""
    seq, last = [], None
    for u, v, k in edge_ids:
        attr = g[u][v][k]
        lat, lon = edge_mid(g, u, v)
        if not in_area(area, lat, lon):
            continue
        names, hw, refs, _b = edge_names(ways, attr["osmid"])
        label = "/".join(names) or ("ref:" + "/".join(refs) if refs else "(unnamed " + ",".join(hw) + ")")
        if seq and seq[-1]["road"] == label:
            seq[-1]["length_m"] += attr["length"]
        else:
            seq.append({"road": label, "highway": hw, "length_m": attr["length"]})
        last = label
    for s in seq:
        s["length_m"] = round(s["length_m"], 1)
    return seq if last is not None else []


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--external-root", action="append", default=[])
    ap.add_argument("--pbf", required=True)
    args = ap.parse_args()

    final = json.loads(FINAL_JSON.read_text(encoding="utf-8"))
    _protected, graph_path = ra.verify_inputs(args.external_root)
    meta = ra.read_json(rr.GRAPH_META)
    graph_sha = rf.sha(graph_path)
    rf.require(graph_sha == meta["graph_sha256"] == final["graph_sha256"], "graph hash")
    pbf_sha = rf.sha(args.pbf)
    rf.require(pbf_sha == meta["pbf"]["sha256"] == final["pbf_sha256"], "PBF hash")
    print("loading graph", flush=True)
    g, _, _ = rr.load_graph(graph_path)
    rf.require(g.number_of_nodes() == meta["graph_nodes"] and g.number_of_edges() == meta["graph_edges"], "graph counts")
    print("reading PBF way tags", flush=True)
    ways = rf.Ways([])
    ways.apply_file(args.pbf, locations=True)

    profiles = ra.read_json(rf.ACC / "vehicle_profiles.json")
    turn_src = ra.read_json(rf.ACC / "evidence/pbf-turn-relations.json")
    rf.require(turn_src["source_sha256"] == pbf_sha, "turn relations PBF hash")
    turns, _ = ra.turn_index(turn_src["relations"])
    pid0 = profiles[0]["profile_id"]
    ei, ni, blocked_e, blocked_n = ra.screen_graph(g, profiles[0])
    unknown_e = {k for k, r in ei.items() if r["state"] == "UNKNOWN"}
    graph_tags = lambda attr: attr.get("tags", {})  # noqa: E731

    out = {"version": "road-legal-review-v1-2026-12-10", "graph_sha256": graph_sha, "pbf_sha256": pbf_sha,
           "osm_data_timestamp": final["osm_data_timestamp"], "areas": AREAS, "legal_names": LEGAL_NAMES,
           "profile_for_screening": pid0, "routes": {}, "kcn006_trials": {}, "alternatives": {}}

    # ------------------------------------------------------------------ 1. legal-name edges on every route
    def norm_ids(ids):
        out_ids = []
        for u, v, k in ids:
            keys = g[u][v]
            kk = int(k) if str(k).isdigit() and int(k) in keys else k
            rf.require(kk in keys, f"edge {u}-{v}-{k} missing from locked graph")
            out_ids.append((u, v, kk))
        return out_ids

    for rid, r in final["routes"].items():
        cand = r["profiles"][pid0]["candidate"]
        ids = norm_ids(cand["edge_ids"])
        out["routes"][rid] = {
            "origin_id": r["origin_id"], "dest_id": r["dest_id"], "distance_km": cand["distance_km"],
            "edge_count": cand["edge_count"], "legal_edges": legal_edges(g, ways, ids, graph_tags),
            "hp_core_sequence": named_sequence(g, ways, ids, "AREA_HP_CORE"),
            "hd_core_sequence": named_sequence(g, ways, ids, "AREA_HD_CORE"),
        }
    for rid, t in final["kcn006"]["trials"].items():
        p = t["profiles"][pid0]
        ids = norm_ids(p["edge_ids"])
        out["kcn006_trials"][rid] = {"origin_osm_node": KCN006_CONNECTOR, "distance_km": p["distance_km"],
                                     "edge_count": p["edge_count"], "legal_edges": legal_edges(g, ways, ids, graph_tags),
                                     "hp_core_sequence": named_sequence(g, ways, ids, "AREA_HP_CORE")}
    print("legal edge mapping done", flush=True)

    # ------------------------------------------------------------------ 2. scenario edge exclusions (whole graph)
    excl = {s: set() for s in SCENARIOS}
    excl_ways = {s: set() for s in SCENARIOS}
    name_cache = {}
    for u, v, k, attr in g.edges(keys=True, data=True):
        key = str(attr["osmid"])
        if key not in name_cache:
            name_cache[key] = edge_names(ways, attr["osmid"])[0]
        names = name_cache[key]
        if not names:
            continue
        lat, lon = edge_mid(g, u, v)
        for ln, area, _src, inside in legal_matches(names, lat, lon):
            if not inside or area not in ("AREA_HP_CORE", "AREA_HD_CORE"):
                continue
            if ln in S1_NAMES:
                excl["S1_AVOID_LACLONG_BACHDANG_NTP"].add((u, v, k))
                excl_ways["S1_AVOID_LACLONG_BACHDANG_NTP"].add(key)
            excl["S2_AVOID_CENTRAL_AREA_BOUNDARY"].add((u, v, k))
            excl_ways["S2_AVOID_CENTRAL_AREA_BOUNDARY"].add(key)
    excl["S2_AVOID_CENTRAL_AREA_BOUNDARY"] |= excl["S1_AVOID_LACLONG_BACHDANG_NTP"]
    excl["S3_S2_PLUS_VEHICLE_LIMITS"] = excl["S2_AVOID_CENTRAL_AREA_BOUNDARY"] | unknown_e
    excl_ways["S3_S2_PLUS_VEHICLE_LIMITS"] = excl_ways["S2_AVOID_CENTRAL_AREA_BOUNDARY"]

    snaps = final["snaps"]
    target = snaps["PORT001_GATE"]["osm_node"]
    origins = {f"KCN00{i}": snaps[f"KCN00{i}"]["osm_node"] for i in range(1, 9)}
    origins["KCN006_CONNECTOR_CANDIDATE"] = KCN006_CONNECTOR
    for s in SCENARIOS:
        blocked = blocked_e | excl[s]
        found, tree = ra.turn_candidate_tree(g, target, list(set(origins.values())), blocked, blocked_n, turns)
        res = {"excluded_edge_count": len(excl[s]), "excluded_unknown_edge_count": len(unknown_e) if s.startswith("S3") else 0,
               "excluded_named_way_groups": sorted(excl_ways[s]), "routes": {}}
        for oid, node in origins.items():
            if node not in found:
                res["routes"][oid] = {"routing_status": "UNROUTABLE", "reason": "no path to PORT001_GATE under policy " + s}
                continue
            edges = ra.turn_path(g, found[node][1], tree)
            rev = rf.path_review(g, ways, edges, ei, ni, turns)
            ids = [(e["u"], e["v"], e["key"]) for e in edges]
            rf.require(not rev["oneway_against_direction"], f"{s} {oid}: wrong-way edge")
            rf.require(rev["contract_screen"]["blocked_edge_count"] == 0, f"{s} {oid}: blocked edge used")
            res["routes"][oid] = {
                "routing_status": "CANDIDATE_FOUND", "origin_osm_node": node,
                **{k: rev[k] for k in ("distance_km", "edge_count", "contract_screen", "oneway_against_direction",
                                       "direction_unchecked", "motorway_edges", "tag_groups", "restricted_edges",
                                       "edge_ids")},
                "legal_edges": legal_edges(g, ways, ids, graph_tags),
                "hp_core_sequence": named_sequence(g, ways, ids, "AREA_HP_CORE"),
                "hd_core_sequence": named_sequence(g, ways, ids, "AREA_HD_CORE"),
            }
        out["alternatives"][s] = res
        print("scenario", s, {o: (v.get("distance_km"), v["routing_status"]) for o, v in res["routes"].items()}, flush=True)

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print("wrote", OUT_JSON.relative_to(ROOT).as_posix(), flush=True)


if __name__ == "__main__":
    main()
