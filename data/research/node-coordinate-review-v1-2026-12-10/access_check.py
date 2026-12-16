"""DATA-18C local access check for KCN005 / KCN006 on the locked OSM extract. Read-only.

Builds a small directed drive graph (OSMnx drive_service-like filter, oneway honoured) in a
box around each node and reports: the snapped OSM node's incident ways and their direction,
nearest drivable ways to the 2026-11-22 point, gates, truck-restriction tags, and whether the
snapped node is reachable from road nodes inside the mapped industrial-park polygon.

usage: python access_check.py PBF OUT.json   (needs osmium, shapely, pyproj)
"""
import json
import re
import sys
from pathlib import Path
from collections import defaultdict, deque

import osmium
from pyproj import Transformer
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import transform

PBF, OUT = sys.argv[1], sys.argv[2]
TF = Transformer.from_crs(4326, 32648, always_xy=True).transform

CASES = {
    "KCN005": {"point": (21.209353, 105.963097), "snap": 11688125505, "park_way": 1257183934},
    "KCN006": {"point": (21.119255, 105.999263), "snap": 8831708687, "park_way": 28473576},
}
BOX = 0.03  # degrees around each point
EXCL_HW = {"abandoned", "bridleway", "bus_guideway", "construction", "corridor", "cycleway", "elevator",
           "escalator", "footway", "no", "path", "pedestrian", "planned", "platform", "proposed", "raceway",
           "razed", "steps", "track", "busway"}
EXCL_SERVICE = {"emergency_access", "parking", "parking_aisle", "private"}
TRUCK_KEYS = ("access", "motor_vehicle", "hgv", "hgv:conditional", "maxweight", "maxheight", "maxwidth",
              "maxaxleload", "maxlength", "motor_vehicle:conditional", "access:conditional")


def in_box(lat, lon):
    return any(abs(lat - c["point"][0]) < BOX and abs(lon - c["point"][1]) < BOX for c in CASES.values())


class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__()
        self.ways, self.gates, self.parks = {}, [], {}

    def node(self, n):
        if n.location.valid() and "barrier" in n.tags and in_box(n.location.lat, n.location.lon):
            self.gates.append({"osm": f"node/{n.id}", "lat": n.location.lat, "lon": n.location.lon,
                               "tags": dict(n.tags)})

    def way(self, w):
        if w.id in ROUTE_WAYS:
            self.route_ways[w.id] = {"tags": dict(w.tags), "refs": [nd.ref for nd in w.nodes]}
        pts = [(nd.ref, nd.location.lat, nd.location.lon) for nd in w.nodes if nd.location.valid()]
        if not pts:
            return
        if any(w.id == c["park_way"] for c in CASES.values()):
            self.parks[w.id] = {"tags": dict(w.tags), "coords": [(p[2], p[1]) for p in pts]}
        hw = w.tags.get("highway")
        if not hw or hw in EXCL_HW or w.tags.get("area") == "yes":
            return
        if w.tags.get("service") in EXCL_SERVICE or w.tags.get("access") == "private":
            return
        if not any(in_box(p[1], p[2]) for p in pts):
            return
        self.ways[w.id] = {"tags": dict(w.tags), "nodes": pts}


ROUTE_DIR = Path(__file__).resolve().parents[1] / "identity-routing-v1-2026-11-22/evidence/raw_shortest"
ROUTES = {}
for nid in CASES:
    for f in sorted(ROUTE_DIR.glob(f"ROAD_{nid}_*.json")):
        ROUTES[f.stem] = json.loads(f.read_text(encoding="utf-8"))


def edge_way_ids(e):
    o = e["osmid"]
    return [int(x) for x in re.findall(r"\d+", str(o))]


ROUTE_WAYS = {w for r in ROUTES.values() for e in r["edges"] for w in edge_way_ids(e)}

h = H()
h.route_ways = {}
h.apply_file(PBF, locations=True)

adj, radj = defaultdict(set), defaultdict(set)
node_xy = {}
for wid, w in h.ways.items():
    t = w["tags"]
    ow = t.get("oneway", "")
    oneway = ow in ("yes", "true", "1", "-1") or t.get("highway") in ("motorway", "motorway_link") and ow != "no" \
        or t.get("junction") == "roundabout"
    rev = ow == "-1"
    ids = [p[0] for p in w["nodes"]]
    for p in w["nodes"]:
        node_xy[p[0]] = (p[1], p[2])
    for a, b in zip(ids, ids[1:]):
        if rev:
            a, b = b, a
        adj[a].add(b)
        radj[b].add(a)
        if not oneway:
            adj[b].add(a)
            radj[a].add(b)


def reach(start, graph):
    seen, q = {start}, deque([start])
    while q:
        u = q.popleft()
        for v in graph[u]:
            if v not in seen:
                seen.add(v)
                q.append(v)
    return seen


def proj(lat, lon):
    return transform(TF, Point(lon, lat))


out = {"pbf": PBF, "method": __doc__.strip().splitlines()[0], "cases": {}}
for nid, c in CASES.items():
    lat, lon = c["point"]
    P = proj(lat, lon)
    park = h.parks.get(c["park_way"])
    poly = transform(TF, Polygon(park["coords"])) if park else None
    snap = c["snap"]
    incident = []
    for wid, w in h.ways.items():
        ids = [p[0] for p in w["nodes"]]
        if snap in ids:
            i = ids.index(snap)
            incident.append({"way": f"way/{wid}", "highway": w["tags"].get("highway"),
                             "name": w["tags"].get("name", ""), "ref": w["tags"].get("ref", ""),
                             "oneway": w["tags"].get("oneway", ""), "position_in_way": f"{i}/{len(ids) - 1}",
                             "truck_tags": {k: w["tags"][k] for k in TRUCK_KEYS if k in w["tags"]}})
    near = []
    for wid, w in h.ways.items():
        g = transform(TF, LineString([(p[2], p[1]) for p in w["nodes"]])) if len(w["nodes"]) > 1 else None
        if g is None:
            continue
        d = g.distance(P)
        if d <= 150:
            near.append({"way": f"way/{wid}", "dist_m": round(d, 1), "highway": w["tags"].get("highway"),
                         "name": w["tags"].get("name", ""), "ref": w["tags"].get("ref", ""),
                         "oneway": w["tags"].get("oneway", ""),
                         "truck_tags": {k: w["tags"][k] for k in TRUCK_KEYS if k in w["tags"]}})
    near.sort(key=lambda r: r["dist_m"])
    truck_500 = []
    for wid, w in h.ways.items():
        tt = {k: w["tags"][k] for k in TRUCK_KEYS if k in w["tags"]}
        if not tt or len(w["nodes"]) < 2:
            continue
        d = transform(TF, LineString([(p[2], p[1]) for p in w["nodes"]])).distance(P)
        if d <= 500:
            truck_500.append({"way": f"way/{wid}", "dist_m": round(d, 1), "highway": w["tags"].get("highway"),
                              "truck_tags": tt})
    gates = sorted(({**g, "dist_m": round(proj(g["lat"], g["lon"]).distance(P), 1)} for g in h.gates),
                   key=lambda g: g["dist_m"])
    gates = [g for g in gates if g["dist_m"] <= 500]
    inside = [n for n, (la, lo) in node_xy.items() if poly is not None and poly.contains(proj(la, lo)) and adj[n]]
    fwd_from_snap = reach(snap, adj)
    to_snap = reach(snap, radj)
    inside_to_snap = [n for n in inside if n in to_snap]
    inside_from_snap = [n for n in inside if n in fwd_from_snap]
    out["cases"][nid] = {
        "point_2026_11_22": c["point"],
        "park_polygon": f"way/{c['park_way']}", "park_name": park["tags"].get("name") if park else None,
        "point_to_park_polygon_m": round(poly.exterior.distance(P), 1) if poly is not None else None,
        "point_inside_park_polygon": bool(poly.contains(P)) if poly is not None else None,
        "snap_osm_node": snap, "snap_incident_ways": incident,
        "snap_out_degree": len(adj[snap]), "snap_in_degree": len(radj[snap]),
        "drivable_ways_within_150m": near,
        "truck_restriction_tags_within_500m": sorted(truck_500, key=lambda r: r["dist_m"]),
        "barriers_within_500m": gates,
        "park_internal_road_nodes": len(inside),
        "park_nodes_that_can_reach_snap": len(inside_to_snap),
        "park_nodes_reachable_from_snap": len(inside_from_snap),
        "box_deg": BOX,
    }

ONEWAY_TRUE = ("yes", "true", "1")


def oneway_kind(t):
    ow = t.get("oneway", "")
    if ow == "-1":
        return "reverse"
    if ow in ONEWAY_TRUE or t.get("junction") == "roundabout" or (t.get("highway") in ("motorway", "motorway_link") and ow != "no"):
        return "forward"
    return "both"


def edge_legal(e):
    """(legal?, way used for the report, kind, iu, iv); legal is None when the edge's ways are not in the extract."""
    u, v = int(e["u"]), int(e["v"])
    ways = [(wid, h.route_ways[wid]) for wid in edge_way_ids(e) if wid in h.route_ways]
    if not ways:
        return None, None, None, None, None
    if len(ways) == 1:
        wid, w = ways[0]
        refs, kind = w["refs"], oneway_kind(w["tags"])
        if u not in refs or v not in refs:
            return None, wid, kind, None, None
        iu, iv = refs.index(u), refs.index(v)
        closed = refs[0] == refs[-1]
        ok = kind == "both" or closed or (kind == "forward" and iu < iv) or (kind == "reverse" and iu > iv)
        return ok, wid, kind, iu, iv
    # merged edge across several ways: some way must let the vehicle leave u, and some way must let it reach v
    def can_leave(refs, kind, n):
        idx = [k for k, x in enumerate(refs) if x == n]
        return kind == "both" or any((kind == "forward" and k < len(refs) - 1) or (kind == "reverse" and k > 0) for k in idx)

    def can_reach(refs, kind, n):
        idx = [k for k, x in enumerate(refs) if x == n]
        return kind == "both" or any((kind == "forward" and k > 0) or (kind == "reverse" and k < len(refs) - 1) for k in idx)

    legs_u = [(wid, w) for wid, w in ways if u in w["refs"]]
    legs_v = [(wid, w) for wid, w in ways if v in w["refs"]]
    if not legs_u or not legs_v:
        return None, ways[0][0], oneway_kind(ways[0][1]["tags"]), None, None
    ok = any(can_leave(w["refs"], oneway_kind(w["tags"]), u) for _, w in legs_u) and \
        any(can_reach(w["refs"], oneway_kind(w["tags"]), v) for _, w in legs_v)
    wid, w = legs_u[0]
    return ok, wid, oneway_kind(w["tags"]), w["refs"].index(u), None


route_checks = {}
for rid, r in ROUTES.items():
    rows, bad, unchecked = [], [], 0
    for i, e in enumerate(r["edges"]):
        ok, wid, kind, iu, iv = edge_legal(e)
        if ok is None:
            unchecked += 1
            continue
        if not ok:
            bad.append({"edge_index": i, "way": f"way/{wid}", "u": e["u"], "v": e["v"]})
        if i < 6:
            w = h.route_ways[wid]
            rows.append({"edge_index": i, "way": f"way/{wid}", "highway": w["tags"].get("highway"),
                         "name": w["tags"].get("name", ""), "destination": w["tags"].get("destination", ""),
                         "destination:ref": w["tags"].get("destination:ref", ""), "oneway": kind,
                         "u_index": iu, "v_index": iv, "length_m": round(e["length_m"], 1), "legal_direction": ok})
    route_checks[rid] = {"edges": len(r["edges"]), "edges_unchecked": unchecked,
                         "oneway_against_direction": bad, "first_edges": rows, "distance_km": r["distance_km"]}
out["route_direction_checks"] = route_checks

with open(OUT, "w", encoding="utf-8", newline="\n") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
    f.write("\n")
print(json.dumps({k: {kk: v[kk] for kk in ("point_to_park_polygon_m", "point_inside_park_polygon", "snap_out_degree",
                                           "snap_in_degree", "park_internal_road_nodes",
                                           "park_nodes_that_can_reach_snap", "park_nodes_reachable_from_snap")}
                  for k, v in out["cases"].items()}, ensure_ascii=False, indent=1))
