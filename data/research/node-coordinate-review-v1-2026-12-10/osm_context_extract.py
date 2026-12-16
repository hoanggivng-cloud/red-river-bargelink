"""Offline OSM context for the 12 nodes from the locked corridor.osm.pbf. argv: pbf repo_root out.json"""
import csv, hashlib, json, sys
from pathlib import Path
import osmium, shapely
from shapely import wkb
from shapely.geometry import Point
from shapely.ops import transform
from pyproj import Transformer

pbf, root, out = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
tf = Transformer.from_crs(4326, 32648, always_xy=True).transform
def proj(g): return transform(tf, g)
def rows(p): return list(csv.DictReader(open(p, encoding="utf-8-sig", newline="")))
cur = {r["node_id"]: (float(r["latitude"]), float(r["longitude"])) for r in rows(root / "data/processed/nodes_candidates.csv")}
d22 = {r["node_id"]: (float(r["latitude"]), float(r["longitude"])) for r in rows(root / "data/research/identity-routing-v1-2026-11-22/nodes.csv")}
pts = {}
for nid in d22:
    for ver, src in (("baseline", cur), ("2026-11-22", d22)):
        lat, lon = src[nid]; pts[(nid, ver)] = proj(Point(lon, lat))
allp = shapely.MultiPoint([p for p in pts.values()])
NEAR = 3000
KEYW = ("khu công nghiệp", "kcn", "industrial", "tân cảng", "tan cang", "icd", "hict", "lạch huyện", "lach huyen", "cảng", "port", "viglacera", "vsip", "yên phong", "quế võ", "tiên sơn", "đại đồng", "hoàn sơn", "nam sơn", "hạp lĩnh")
def relevant_area(t):
    name = (t.get("name", "") + " " + t.get("name:en", "") + " " + t.get("operator", "")).lower()
    return (t.get("landuse") in ("industrial", "port", "commercial", "railway") or "industrial" in t or t.get("harbour") or t.get("man_made") in ("pier", "quay", "breakwater")
            or t.get("natural") == "water" or t.get("waterway") in ("riverbank", "dock") or t.get("water") in ("river", "canal", "basin", "harbour")
            or any(k in name for k in KEYW))
wkbf = osmium.geom.WKBFactory()
feats = []
def keep(kind, oid, tags, g):
    gp = proj(g)
    if gp.distance(allp) <= NEAR:
        feats.append({"kind": kind, "osm": oid, "tags": tags, "geom": gp})
header = osmium.io.Reader(str(pbf), osmium.osm.osm_entity_bits.NOTHING).header()
meta = {"pbf": pbf.name, "sha256": hashlib.sha256(pbf.read_bytes()).hexdigest(),
        "osmosis_replication_timestamp": header.get("osmosis_replication_timestamp"), "generator": header.get("generator")}
for o in osmium.FileProcessor(str(pbf)).with_locations().with_areas():
    t = dict(o.tags) if len(o.tags) else {}
    try:
        if o.is_area():
            if relevant_area(t):
                kind = "way" if o.from_way() else "relation"
                keep("area", f"{kind}/{o.orig_id()}", t, wkb.loads(wkbf.create_multipolygon(o), hex=True))
        elif o.is_node():
            if t.get("barrier") in ("gate", "lift_gate", "entrance", "toll_booth") or "entrance" in t or t.get("man_made") in ("pier",) or "name" in t and any(k in t["name"].lower() for k in KEYW):
                keep("node", f"node/{o.id}", t, Point(o.lon, o.lat))
        elif o.is_way():
            if "highway" in t or t.get("man_made") in ("pier", "quay") or t.get("waterway") in ("river", "canal") or t.get("natural") == "coastline":
                keep("line", f"way/{o.id}", t, wkb.loads(wkbf.create_linestring(o), hex=True))
    except Exception:
        pass
res = {"meta": meta, "nodes": {}}
for (nid, ver), p in pts.items():
    near = sorted(((f["geom"].distance(p), f) for f in feats), key=lambda x: x[0])
    def pick(pred, n=3, lim=NEAR):
        return [{"osm": f["osm"], "dist_m": round(d, 1), "tags": {k: v for k, v in f["tags"].items() if k in ("name", "name:en", "landuse", "industrial", "highway", "ref", "barrier", "access", "hgv", "man_made", "waterway", "natural", "water", "harbour", "operator", "entrance")}}
                for d, f in near if pred(f) and d <= lim][:n]
    contains = [{"osm": f["osm"], "tags": {k: f["tags"].get(k) for k in ("name", "landuse", "industrial", "natural", "water") if k in f["tags"]}}
                for d, f in near if f["kind"] == "area" and d == 0]
    res["nodes"].setdefault(nid, {})[ver] = {
        "inside_areas": contains,
        "named_industrial_or_port_areas": pick(lambda f: f["kind"] == "area" and "name" in f["tags"] and (f["tags"].get("landuse") in ("industrial", "port") or "industrial" in f["tags"]), 3),
        "nearest_highways": pick(lambda f: f["kind"] == "line" and "highway" in f["tags"], 4, 500),
        "nearest_gates": pick(lambda f: f["kind"] == "node" and (f["tags"].get("barrier") or "entrance" in f["tags"]), 3, 500),
        "nearest_water": pick(lambda f: (f["tags"].get("natural") == "water" or f["tags"].get("waterway") in ("riverbank", "river", "dock")), 2, 3000),
        "nearest_quay_pier": pick(lambda f: f["tags"].get("man_made") in ("pier", "quay"), 3, 3000),
        "named_features_500m": pick(lambda f: "name" in f["tags"] and f["kind"] != "line", 6, 500),
    }
out.write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
print("features kept", len(feats), "meta", meta)
