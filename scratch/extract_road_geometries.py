import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(r"E:\DATTSM")
GRAPHML = ROOT / "data/road_routing/evidence/road.graphml"
EVIDENCE_DIR = ROOT / "data/research/identity-routing-v1-2026-11-22/evidence/exclude_explicit_no_private"
OUT_JSON = ROOT / "apps/frontend/src/data/roadRouteGeometries.v1.json"

route_files = sorted(EVIDENCE_DIR.glob("ROAD_*.json"))
assert len(route_files) == 16, f"Expected 16 route files, got {len(route_files)}"

routes = {}
needed_nodes = set()
for rf in route_files:
    data = json.loads(rf.read_text(encoding="utf-8"))
    rid = data["route_id"]
    path = [str(n) for n in data["path"]]
    routes[rid] = {
        "routeId": rid,
        "distanceKm": float(data["distance_km"]),
        "path": path,
    }
    needed_nodes.update(path)

print(f"Loaded {len(routes)} routes, {len(needed_nodes)} unique OSM nodes needed.")

# Streaming parse road.graphml for node x (lon) and y (lat)
# Find key ids for x and y first
coords = {}
key_x = None
key_y = None
ns = "{http://graphml.graphdrawing.org/xmlns}"

context = ET.iterparse(GRAPHML, events=("start", "end"))
current_node_id = None
current_x = None
current_y = None

for event, elem in context:
    tag = elem.tag
    if event == "start" and tag == f"{ns}key":
        if elem.attrib.get("for") == "node":
            aname = elem.attrib.get("attr.name")
            if aname == "x":
                key_x = elem.attrib.get("id")
            elif aname == "y":
                key_y = elem.attrib.get("id")
    elif event == "start" and tag == f"{ns}node":
        nid = elem.attrib.get("id")
        if nid in needed_nodes:
            current_node_id = nid
            current_x = None
            current_y = None
    elif event == "end" and tag == f"{ns}data" and current_node_id is not None:
        k = elem.attrib.get("key")
        if k == key_x and elem.text:
            current_x = float(elem.text)
        elif k == key_y and elem.text:
            current_y = float(elem.text)
    elif event == "end" and tag == f"{ns}node":
        if current_node_id is not None:
            if current_x is not None and current_y is not None:
                coords[current_node_id] = (round(current_y, 6), round(current_x, 6))
            current_node_id = None
        elem.clear()
    elif event == "end" and tag == f"{ns}edge":
        elem.clear()

print(f"Extracted coordinates for {len(coords)}/{len(needed_nodes)} nodes.")
assert len(coords) == len(needed_nodes), "Missing coordinates for some OSM nodes!"

def perp_dist(pt, start, end):
    if start == end:
        return math.hypot(pt[0] - start[0], pt[1] - start[1])
    dx = end[0] - start[0]
    dy = end[1] - start[1]
    return abs(dy * pt[0] - dx * pt[1] + end[1] * start[0] - end[0] * start[1]) / math.hypot(dx, dy)

def rdp(points, epsilon):
    if len(points) < 3:
        return points
    dmax = 0.0
    idx = 0
    for i in range(1, len(points) - 1):
        d = perp_dist(points[i], points[0], points[-1])
        if d > dmax:
            idx = i
            dmax = d
    if dmax > epsilon:
        left = rdp(points[: idx + 1], epsilon)
        right = rdp(points[idx:], epsilon)
        return left[:-1] + right
    return [points[0], points[-1]]

output_routes = {}
for rid, rinfo in routes.items():
    raw_pts = [coords[nid] for nid in rinfo["path"]]
    simplified = rdp(raw_pts, 0.00015)  # ~15m tolerance
    # ROAD_KCN001_ICD001_GATE -> from=KCN001, to=ICD001_GATE
    parts = rid.split("_", 2)
    from_code = parts[1]
    to_code = parts[2]
    output_routes[rid] = {
        "routeId": rid,
        "fromCode": from_code,
        "toCode": to_code,
        "distanceKm": round(rinfo["distanceKm"], 3),
        "rawPointCount": len(raw_pts),
        "pointCount": len(simplified),
        "positions": simplified,
    }

payload = {
    "version": "1.0",
    "source": "data/research/identity-routing-v1-2026-11-22/evidence/exclude_explicit_no_private + data/road_routing/evidence/road.graphml",
    "routes": output_routes,
}

OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
OUT_JSON.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"Saved {OUT_JSON} ({OUT_JSON.stat().st_size} bytes)")
