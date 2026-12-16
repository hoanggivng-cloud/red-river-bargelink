"""TV2-DATA-ROAD-FINAL: research review of the 16 road routes on the locked graph. Read-only on all inputs.

Re-uses the road-access contract code (data/road_routing/road_access.py: classify, screen_graph, turn rules,
turn_candidate_tree) on the exact locked road.graphml, adds way tags (highway/oneway/name/bridge) from the locked
corridor.osm.pbf, and writes ONE analysis JSON into this package's evidence folder:

  * per route (16): original raw path (identity-routing-v1) and contract candidate (road-access-v1), each with
    oneway direction check against PBF node order, access/hgv/maxweight/maxheight edges and turn checks;
  * KCN006: origin-connector candidates around the locked point, eligibility per criterion, trial routes
    (contract policy, both vehicle profiles) from the selected candidate, compared with the original;
  * KCN005 / KCN004: park-to-snap connectivity and restriction tags around the access point.

Nothing in data/processed, identity-routing, road-access, road.graphml or the PBF is written.

usage: road-routing python road_final_review.py --external-root E:/DATTSM --pbf E:/BargeLink_OSM/corridor.osm.pbf
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import sys
from collections import deque
from pathlib import Path

PKG = Path(__file__).resolve().parent
ROOT = PKG.parents[2]
sys.path.insert(0, str(ROOT / "data/road_routing"))
import research_routes as rr  # noqa: E402
import road_access as ra  # noqa: E402

import osmium  # noqa: E402
from pyproj import Transformer  # noqa: E402
from shapely.geometry import Point, Polygon  # noqa: E402

OLD = ROOT / "data/research/identity-routing-v1-2026-11-22"
ACC = ROOT / "data/research/road-access-v1-2026-11-23"
DEC = ROOT / "data/research/node-coordinate-review-v1-2026-12-10/coordinate_decisions.csv"
OUT_JSON = PKG / "evidence/road_final_analysis.json"
TRIAL_DIR = PKG / "evidence/trial_routes"
TF = Transformer.from_crs(4326, 32648, always_xy=True)
WAY_KEYS = ("highway", "oneway", "junction", "name", "ref", "bridge", "layer", "tunnel", "destination",
            "destination:ref", "access", "vehicle", "motor_vehicle", "hgv", "hgv:conditional", "maxweight",
            "maxheight", "maxwidth", "maxaxleload", "service")
MOTORWAY = {"motorway", "motorway_link"}
MAIN_ROADS = {"trunk", "primary", "secondary", "tertiary"}
PARKS = {"KCN006": 28473576, "KCN005": 1257183934, "KCN004": 598146230}
RADIUS_M = {"KCN006": 400.0}
LOCAL_BOX_M = 4000.0


def require(ok, msg):
    if not ok:
        raise SystemExit("ROAD_FINAL FAIL: " + msg)


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def xy(lon, lat):
    return TF.transform(lon, lat)


# ------------------------------------------------------------------------------------------------ PBF way tags
class Ways(osmium.SimpleHandler):
    def __init__(self, park_ids):
        super().__init__()
        self.tags, self.refs, self.parks, self.park_ids = {}, {}, {}, set(park_ids)

    def way(self, w):
        if w.id in self.park_ids:
            self.parks[w.id] = {"tags": dict(w.tags),
                                "coords": [(n.location.lon, n.location.lat) for n in w.nodes if n.location.valid()]}
        if "highway" not in w.tags:
            return
        self.tags[w.id] = {k: w.tags[k] for k in WAY_KEYS if k in w.tags}
        self.refs[w.id] = [n.ref for n in w.nodes]


def oneway_kind(t):
    ow = t.get("oneway", "")
    if ow == "-1":
        return "reverse"
    if ow in ("yes", "true", "1") or t.get("junction") in ("roundabout", "circular") or (
            t.get("highway") in MOTORWAY and ow != "no"):
        return "forward"
    return "both"


def way_ids(osmid):
    return [int(x) for x in re.findall(r"\d+", str(osmid))]


def edge_direction(ways, u, v, osmid):
    """True legal / False against a oneway / None when not decidable from the PBF node order."""
    u, v = int(u), int(v)
    legs = [(w, ways.refs[w], oneway_kind(ways.tags[w])) for w in way_ids(osmid) if w in ways.refs]
    if not legs:
        return None
    if len(legs) == 1:
        _, refs, kind = legs[0]
        if u not in refs or v not in refs:
            return None
        iu, iv = refs.index(u), refs.index(v)
        if kind == "both" or refs[0] == refs[-1]:
            return True
        return iu < iv if kind == "forward" else iu > iv

    def leave(refs, kind, n):
        return kind == "both" or any((kind == "forward" and k < len(refs) - 1) or (kind == "reverse" and k > 0)
                                     for k, x in enumerate(refs) if x == n)

    def reach(refs, kind, n):
        return kind == "both" or any((kind == "forward" and k > 0) or (kind == "reverse" and k < len(refs) - 1)
                                     for k, x in enumerate(refs) if x == n)

    lu = [(r, k) for _, r, k in legs if u in r]
    lv = [(r, k) for _, r, k in legs if v in r]
    if not lu or not lv:
        return None
    return any(leave(r, k, u) for r, k in lu) and any(reach(r, k, v) for r, k in lv)


def way_summary(ways, osmid):
    out = []
    for w in way_ids(osmid):
        t = ways.tags.get(w, {})
        out.append({"way": w, **t})
    return out


def edge_record(g, ways, e, assessment):
    ws = way_summary(ways, e["osmid"])
    return {
        "u": e["u"], "v": e["v"], "key": e["key"], "osmid": e["osmid"], "length_m": round(e["length_m"], 3),
        "graph_tags": e.get("tags", {}), "assessment_state": (assessment or {}).get("state", "NO_RESTRICTION_FOUND"),
        "assessment_reasons": (assessment or {}).get("blocked_reasons", []) + (assessment or {}).get("unknown_reasons", []),
        "highway": sorted({w.get("highway", "") for w in ws}), "names": sorted({w.get("name", "") for w in ws} - {""}),
        "oneway": sorted({oneway_kind(w) for w in ws}), "bridge": any(w.get("bridge") not in (None, "no") for w in ws),
        "pbf_restriction_tags": {f"way/{w['way']}": {k: w[k] for k in ("access", "vehicle", "motor_vehicle", "hgv",
                                                                     "hgv:conditional", "maxweight", "maxheight",
                                                                     "maxwidth", "maxaxleload") if k in w}
                                 for w in ws if any(k in w for k in ("access", "vehicle", "motor_vehicle", "hgv",
                                                                     "hgv:conditional", "maxweight", "maxheight",
                                                                     "maxwidth", "maxaxleload"))},
        "direction_legal": edge_direction(ways, e["u"], e["v"], e["osmid"]),
        "reverse_edge_in_graph": g.has_edge(e["v"], e["u"]),
    }


TAG_GROUPS = {
    "access_no": lambda t: any(t.get(k) == "no" for k in ("access", "vehicle", "motor_vehicle")),
    "access_private_or_permit": lambda t: any(t.get(k) in ("private", "permit", "destination", "delivery", "customers")
                                              for k in ("access", "vehicle", "motor_vehicle", "hgv")),
    "hgv_no": lambda t: t.get("hgv") == "no",
    "hgv_conditional": lambda t: "hgv:conditional" in t,
    "maxweight": lambda t: "maxweight" in t,
    "maxheight": lambda t: "maxheight" in t,
    "other_limit": lambda t: any(k in t for k in ("maxwidth", "maxlength", "maxaxleload", "maxweightrating")),
}


def path_review(g, ways, edges, ei, ni, turns):
    screen = ra.add_turn_summary(ra.path_screen(edges, ei, ni), ra.turns_on_path(edges, turns))
    recs = [edge_record(g, ways, e, ei.get((e["u"], e["v"], e["key"]))) for e in edges]
    groups = {k: sum(1 for e in edges if f(e.get("tags", {}))) for k, f in TAG_GROUPS.items()}
    restricted = [r for r in recs if r["graph_tags"]]
    return {
        "distance_km": round(math.fsum(e["length_m"] for e in edges) / 1000, 9), "edge_count": len(edges),
        "contract_screen": screen,
        "oneway_against_direction": [r for r in recs if r["direction_legal"] is False],
        "direction_unchecked": sum(r["direction_legal"] is None for r in recs),
        "motorway_edges": sum(bool(set(r["highway"]) & MOTORWAY) for r in recs),
        "tag_groups": groups, "restricted_edges": restricted, "first_edges": recs[:4],
        "edge_ids": [[e["u"], e["v"], e["key"]] for e in edges],
    }


def contract_route(g, target, origin, ei_blocked, ni_blocked, turns):
    found, tree = ra.turn_candidate_tree(g, target, [origin], ei_blocked, ni_blocked, turns)
    if origin not in found:
        return None
    return ra.turn_path(g, found[origin][1], tree)


_PROJ = {}


def local_nodes(g, centre, radius):
    """Graph nodes in a square box around centre (EPSG:32648), projected once for the whole graph."""
    import numpy as np
    if not _PROJ:
        ids = list(g.nodes)
        xs, ys = TF.transform([g.nodes[n]["x"] for n in ids], [g.nodes[n]["y"] for n in ids])
        _PROJ.update(ids=ids, xs=np.asarray(xs), ys=np.asarray(ys))
    cx, cy = centre
    xs, ys, ids = _PROJ["xs"], _PROJ["ys"], _PROJ["ids"]
    sel = np.nonzero((np.abs(xs - cx) <= radius) & (np.abs(ys - cy) <= radius))[0]
    return {ids[i]: (float(xs[i]), float(ys[i])) for i in sel}


def bfs(g, start, allowed, reverse, edge_ok):
    seen, q = {start}, deque([start])
    while q:
        a = q.popleft()
        nbrs = g.pred[a] if reverse else g.succ[a]
        for b, par in nbrs.items():
            if b in seen or b not in allowed:
                continue
            for key, attr in par.items():
                e = (b, a, key) if reverse else (a, b, key)
                if edge_ok(e, attr):
                    seen.add(b)
                    q.append(b)
                    break
    return seen


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--external-root", action="append", default=[])
    ap.add_argument("--pbf", required=True)
    args = ap.parse_args()

    _protected, graph_path = ra.verify_inputs(args.external_root)
    meta = ra.read_json(rr.GRAPH_META)
    graph_sha = sha(graph_path)
    require(graph_sha == meta["graph_sha256"] == ra.read_json(OLD / "manifest.json")["graph"]["sha256"], "graph hash")
    pbf_sha = sha(args.pbf)
    require(pbf_sha == meta["pbf"]["sha256"], "PBF hash differs from graph_manifest")
    print("loading graph", flush=True)
    g, _, _ = rr.load_graph(graph_path)
    require(g.number_of_nodes() == meta["graph_nodes"] and g.number_of_edges() == meta["graph_edges"], "graph counts")

    nodes = rr.read_csv(OLD / "nodes.csv")
    decided = {r["node_id"]: r for r in rr.read_csv(DEC)}
    for n in nodes:
        d = decided[n["node_id"]]
        require((float(n["latitude"]), float(n["longitude"])) == (float(d["decided_lat"]), float(d["decided_lon"])) or
                n["node_id"] == "PORT001_BERTH", "locked coordinate drift " + n["node_id"])
    snaps = {s["node_id"]: s for s in rr.snap_nodes(g, nodes, 500)}
    old_snaps = {r["node_id"]: r for r in rr.read_csv(OLD / "snaps.csv")}
    require(all(snaps[k] == old_snaps[k] for k in snaps), "snap drift")
    routes = rr.read_csv(OLD / "routes.csv")
    routes = [r for r in routes if r.get("scenario", "raw_shortest") == "raw_shortest"] or routes
    require(len(routes) == 16, "need 16 routes")

    print("reading PBF way tags", flush=True)
    ways = Ways(PARKS.values())
    ways.apply_file(args.pbf, locations=True)

    profiles = ra.read_json(ACC / "vehicle_profiles.json")
    turn_src = ra.read_json(ACC / "evidence/pbf-turn-relations.json")
    require(turn_src["source_sha256"] == pbf_sha, "turn relations PBF hash")
    turns, _unsupported = ra.turn_index(turn_src["relations"])
    screens = {p["profile_id"]: ra.screen_graph(g, p) for p in profiles}
    pid0 = profiles[0]["profile_id"]

    out = {"version": "road-final-review-v1-2026-12-10", "graph_sha256": graph_sha, "pbf_sha256": pbf_sha,
           "osm_data_timestamp": meta["pbf"]["osm_data_timestamp"], "graph_source_url": meta["source_url"],
           "graph_accessed_at": meta["accessed_at"], "graph_method": meta["method"],
           "policy": "road-access-v1 contract code re-used unchanged (classify, screen_graph, turn rules); "
                     "UNKNOWN stays undecided; no edge or tag is removed or reversed",
           "snaps": snaps, "routes": {}, "kcn006": {}, "kcn005": {}, "kcn004": {}}

    # ------------------------------------------------------------------ 16 routes: original + contract candidate
    for route in routes:
        rid = route["route_id"]
        proof = ra.verify_old_path(g, route, snaps)
        rec = {"origin_id": route["origin_id"], "dest_id": route["dest_id"],
               "origin_snap": snaps[route["origin_id"]], "dest_snap": snaps[route["dest_id"]],
               "original_evidence": route["evidence_file"], "profiles": {}}
        ei, ni, _be, _bn = screens[pid0]
        rec["original"] = path_review(g, ways, proof["edges"], ei, ni, turns)
        for p in profiles:
            pid = p["profile_id"]
            ev = ACC / "evidence" / pid / f"{rid}.json"
            cand = ra.read_json(ev)
            ei, ni, _be, _bn = screens[pid]
            rec["profiles"][pid] = {"contract_evidence": ev.relative_to(ROOT).as_posix(),
                                    "routing_status": cand["routing_status"],
                                    "candidate": path_review(g, ways, cand["edges"], ei, ni, turns)
                                    if cand["edges"] else None}
        out["routes"][rid] = rec
        print("route", rid, flush=True)

    # ------------------------------------------------------------------ park polygons
    def park_info(nid):
        p = ways.parks[PARKS[nid]]
        poly = Polygon([xy(lo, la) for lo, la in p["coords"]])
        return p["tags"].get("name"), poly

    # ------------------------------------------------------------------ KCN006 connector candidates
    k = "KCN006"
    lat, lon = float(decided[k]["decided_lat"]), float(decided[k]["decided_lon"])
    P = xy(lon, lat)
    pname, poly = park_info(k)
    local = local_nodes(g, P, LOCAL_BOX_M)
    park_nodes = [n for n, c in local.items() if poly.contains(Point(c))]
    no_mw = {}

    def is_mw(attr):
        key = attr["osmid"]
        if key not in no_mw:
            no_mw[key] = any(ways.tags.get(w, {}).get("highway") in MOTORWAY for w in way_ids(key))
        return no_mw[key]

    _ei, _ni, blocked_e, blocked_n = screens[pid0]
    allowed = set(local)
    cands = []
    for n, c in local.items():
        dist = math.dist(c, P)
        if dist > RADIUS_M[k]:
            continue
        inc = []
        for a, b, kk, attr in list(g.in_edges(n, keys=True, data=True)) + list(g.out_edges(n, keys=True, data=True)):
            ws = way_summary(ways, attr["osmid"])
            inc.append({"edge": [a, b, kk], "dir": "out" if a == n else "in", "osmid": attr["osmid"],
                        "highway": sorted({w.get("highway", "") for w in ws}),
                        "names": sorted({w.get("name", "") for w in ws} - {""}),
                        "bridge": any(w.get("bridge") not in (None, "no") or int(re.sub(r"[^0-9-]", "", w.get("layer", "0")) or 0) > 0
                                      for w in ws),
                        "motorway": bool({w.get("highway") for w in ws} & MOTORWAY),
                        "contract_blocked": (a, b, kk) in blocked_e})
        ground = [e for e in inc if not e["motorway"] and not e["bridge"] and not e["contract_blocked"]]
        main = [e for e in ground if set(e["highway"]) & MAIN_ROADS]
        out_ground = [e for e in ground if e["dir"] == "out"]
        in_ground = [e for e in ground if e["dir"] == "in"]
        d_poly = 0.0 if poly.contains(Point(c)) else poly.exterior.distance(Point(c))
        cands.append({"osm_node": n, "lat": g.nodes[n]["y"], "lon": g.nodes[n]["x"], "dist_to_locked_point_m": round(dist, 1),
                      "dist_to_park_polygon_m": round(d_poly, 1), "incident_edges": inc,
                      "c1_not_motorway_or_link_only": bool([e for e in inc if not e["motorway"]]),
                      "c2_ground_level_edge": bool(ground), "c3_main_road_edge": bool(main),
                      "c4_in_or_at_park_le_50m": d_poly <= 50.0,
                      "c5_has_legal_entry_and_exit": bool(in_ground) and bool(out_ground)})
    for c in cands:
        if c["c1_not_motorway_or_link_only"] and c["c2_ground_level_edge"] and c["c4_in_or_at_park_le_50m"] and c["c5_has_legal_entry_and_exit"]:
            ok = lambda e, attr: e not in blocked_e and not is_mw(attr)  # noqa: E731
            reach_in = bfs(g, c["osm_node"], allowed, True, ok)
            reach_out = bfs(g, c["osm_node"], allowed, False, ok)
            c["park_nodes"] = len(park_nodes)
            c["park_nodes_reaching_without_motorway"] = sum(n in reach_in for n in park_nodes)
            c["park_nodes_reached_without_motorway"] = sum(n in reach_out for n in park_nodes)
            c["c6_park_reach_ge_95pct"] = (c["park_nodes_reaching_without_motorway"] >= 0.95 * len(park_nodes))
        else:
            c["c6_park_reach_ge_95pct"] = False
        c["eligible"] = all(c[x] for x in ("c1_not_motorway_or_link_only", "c2_ground_level_edge",
                                           "c4_in_or_at_park_le_50m", "c5_has_legal_entry_and_exit",
                                           "c6_park_reach_ge_95pct"))
    cands.sort(key=lambda c: (not c["eligible"], not c["c3_main_road_edge"], c["dist_to_locked_point_m"]))
    selected = cands[0] if cands and cands[0]["eligible"] and cands[0]["c3_main_road_edge"] else None
    out["kcn006"] = {"locked_point": [lat, lon], "park_polygon": f"way/{PARKS[k]}", "park_name": pname,
              "original_snap": snaps[k], "search_radius_m": RADIUS_M[k],
              "selection_rule": "eligible (c1,c2,c4,c5,c6) -> on a main road (c3) -> nearest to locked point; "
                                "geometric distance is only the last tie-breaker",
              "candidates": cands, "selected": selected["osm_node"] if selected else None, "trials": {}}
    if selected:
        sel = selected["osm_node"]
        for dest in rr.DESTS:
            rid = f"ROAD_{k}_{dest}"
            target = snaps[dest]["osm_node"]
            trial = {"raw_shortest": None, "profiles": {}}
            dist, tree = rr.reverse_tree(g, target, [sel])
            if sel in dist:
                _path, raw = rr.path_edges(g, sel, target, tree)
                ei, ni, _b, _n = screens[pid0]
                trial["raw_shortest"] = path_review(g, ways, raw, ei, ni, turns)
            for p in profiles:
                pid = p["profile_id"]
                ei, ni, be, bn = screens[pid]
                edges = contract_route(g, target, sel, be, bn, turns)
                if edges is None:
                    trial["profiles"][pid] = {"routing_status": "UNROUTABLE"}
                    continue
                review = path_review(g, ways, edges, ei, ni, turns)
                require(review["contract_screen"]["blocked_edge_count"] == 0, "blocked edge survived")
                require(not review["oneway_against_direction"], "trial uses a oneway against its direction")
                trial["profiles"][pid] = {"routing_status": "CANDIDATE_FOUND", **review,
                                          "passes_original_snap": snaps[k]["osm_node"] in {x for e in edges for x in (e["u"], e["v"])}}
                TRIAL_DIR.mkdir(parents=True, exist_ok=True)
                proof = {"route_id": rid, "scenario": "TRIAL_KCN006_CONNECTOR_CANDIDATE", "profile": p,
                         "graph_sha256": graph_sha, "origin_connector_osm_node": sel, "dest_snap": snaps[dest],
                         "policy": "REMOVE_CERTAIN_OSM_PROHIBITIONS_AND_KNOWN_PBF_NODE_TURNS_ONLY (road-access-v1)",
                         "routing_status": "CANDIDATE_FOUND", "operational_status": "NEEDS_VERIFICATION",
                         "logistics_ready": False, "field_verified": False,
                         "distance_km": review["distance_km"], "edges": edges}
                (TRIAL_DIR / f"{rid}__{pid}.json").write_text(json.dumps(proof, ensure_ascii=False, indent=1) + "\n",
                                                              encoding="utf-8", newline="\n")
            out["kcn006"]["trials"][rid] = trial

    # ------------------------------------------------------------------ KCN005 / KCN004 access checks
    for k in ("KCN005", "KCN004"):
        lat, lon = float(decided[k]["decided_lat"]), float(decided[k]["decided_lon"])
        P = xy(lon, lat)
        pname, poly = park_info(k)
        local = local_nodes(g, P, LOCAL_BOX_M)
        park_nodes = [n for n, c in local.items() if poly.contains(Point(c))]
        snap = snaps[k]["osm_node"]
        res = {"locked_point": [lat, lon], "park_polygon": f"way/{PARKS[k]}", "park_name": pname,
               "point_inside_park": poly.contains(Point(P)),
               "point_to_park_m": round(0.0 if poly.contains(Point(P)) else poly.exterior.distance(Point(P)), 1),
               "snap": snaps[k], "park_nodes": len(park_nodes), "profiles": {}}
        for p in profiles:
            pid = p["profile_id"]
            _ei, _ni, be, _bn = screens[pid]
            ok = lambda e, attr, be=be: e not in be  # noqa: E731
            r_in = bfs(g, snap, set(local), True, ok)
            r_out = bfs(g, snap, set(local), False, ok)
            res["profiles"][pid] = {"park_nodes_reaching_snap": sum(n in r_in for n in park_nodes),
                                    "park_nodes_reached_from_snap": sum(n in r_out for n in park_nodes)}
        near = []
        for a, b, kk, attr in g.edges(keys=True, data=True):
            if a not in local or b not in local or not attr.get("tags"):
                continue
            mid = ((local[a][0] + local[b][0]) / 2, (local[a][1] + local[b][1]) / 2)
            d = math.dist(mid, P)
            if d <= 1500 or poly.contains(Point(mid)):
                st = screens[pid0][0].get((a, b, kk), {})
                near.append({"edge": [a, b, kk], "osmid": attr["osmid"], "dist_m": round(d, 1),
                             "in_park": poly.contains(Point(mid)), "graph_tags": attr["tags"],
                             "state": st.get("state"), "reasons": st.get("blocked_reasons", []) + st.get("unknown_reasons", []),
                             "ways": way_summary(ways, attr["osmid"])})
        res["restriction_tags_within_1500m_or_in_park"] = sorted(near, key=lambda r: r["dist_m"])
        out[k.lower()] = res

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(out, ensure_ascii=False, indent=1, default=str) + "\n", encoding="utf-8", newline="\n")
    print("ROAD_FINAL analysis written", OUT_JSON.relative_to(ROOT).as_posix(), "selected KCN006 connector:",
          out["kcn006"]["selected"] if "kcn006" in out else None, flush=True)


if __name__ == "__main__":
    main()
