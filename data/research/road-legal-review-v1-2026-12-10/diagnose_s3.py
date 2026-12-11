"""Diagnose why scenario S3 (S2 + exclude every contract UNKNOWN edge) is UNROUTABLE.

Reverse reachability from the PORT001_GATE snap, ignoring turn restrictions and legal-name
exclusions, with only BLOCKED + UNKNOWN edges removed. This is a superset of the S3 search:
if an origin is unreachable here, UNKNOWN edges alone cut it from the gate. The frontier
(UNKNOWN edges entering the reachable set) is the cut that would need verified limits.

Read-only on locked inputs. Writes evidence/s3_diagnosis.json.
"""
from __future__ import annotations

import json
import sys
from collections import Counter, deque
from pathlib import Path

PKG = Path(__file__).resolve().parent
ROOT = PKG.parents[2]
sys.path.insert(0, str(ROOT / "data/research/road-final-review-v1-2026-12-10"))
import road_final_review as rf  # noqa: E402

sys.path.insert(0, str(PKG))
import road_legal_review as rl  # noqa: E402

ra, rr = rf.ra, rf.rr
OUT = PKG / "evidence/s3_diagnosis.json"
PBF = sys.argv[sys.argv.index("--pbf") + 1] if "--pbf" in sys.argv else "E:/BargeLink_OSM/corridor.osm.pbf"


def main():
    final = json.loads((ROOT / "data/research/road-final-review-v1-2026-12-10/evidence/road_final_analysis.json")
                       .read_text(encoding="utf-8"))
    ext = Path(sys.argv[sys.argv.index("--external-root") + 1]) if "--external-root" in sys.argv else ROOT
    graph_path = ext / "data/road_routing/evidence/road.graphml"
    rf.require(rf.sha(graph_path) == final["graph_sha256"], "graph hash")
    rf.require(rf.sha(Path(PBF)) == final["pbf_sha256"], "PBF hash")
    g, _, _ = rr.load_graph(graph_path)
    profiles = ra.read_json(rf.ACC / "vehicle_profiles.json")
    ei, _ni, blocked_e, blocked_n = ra.screen_graph(g, profiles[0])
    unknown_e = {k for k, r in ei.items() if r["state"] == "UNKNOWN"}
    removed = blocked_e | unknown_e
    target = final["snaps"]["PORT001_GATE"]["osm_node"]
    origins = {f"KCN00{i}": final["snaps"][f"KCN00{i}"]["osm_node"] for i in range(1, 9)}
    origins["KCN006_CONNECTOR_CANDIDATE"] = 3328106640

    ways = rf.Ways([])
    ways.apply_file(PBF, locations=True)
    legal_excl, name_cache = set(), {}
    for u, v, k, attr in g.edges(keys=True, data=True):
        key = str(attr["osmid"])
        if key not in name_cache:
            name_cache[key] = rl.edge_names(ways, attr["osmid"])[0]
        if not name_cache[key]:
            continue
        lat, lon = rl.edge_mid(g, u, v)
        if any(inside and area in ("AREA_HP_CORE", "AREA_HD_CORE")
               for _ln, area, _s, inside in rl.legal_matches(name_cache[key], lat, lon)):
            legal_excl.add((u, v, k))

    def reach(removed_set):
        seen, q = {target}, deque([target])
        while q:
            v = q.popleft()
            for u, par in g.pred[v].items():
                if u in seen or u in blocked_n:
                    continue
                if any((u, v, k) not in removed_set for k in par):
                    seen.add(u)
                    q.append(u)
        return seen

    def frontier_of(seen, kinds):
        rows = []
        for v in seen:
            for u, par in g.pred[v].items():
                if u in seen:
                    continue
                for k, attr in par.items():
                    why = [n for n, sset in kinds.items() if (u, v, k) in sset]
                    if not why or (u, v, k) in blocked_e:
                        continue
                    tags = attr.get("tags", {})
                    rows.append({"edge_id": f"{u}-{v}-{k}", "osmid": str(attr.get("osmid")),
                                 "name": "; ".join(name_cache.get(str(attr.get("osmid")), [])) or str(attr.get("name", "")),
                                 "highway": str(attr.get("highway", "")), "excluded_as": why,
                                 "limit_tags": {t: tags[t] for t in sorted(tags)
                                                if t.startswith(("max", "hgv", "motor_vehicle", "access"))},
                                 "lat": g.nodes[v]["y"], "lon": g.nodes[v]["x"]})
        return rows

    passes = {}
    for label, rem in (("UNKNOWN_ONLY", blocked_e | unknown_e), ("LEGAL_ONLY_S2", blocked_e | legal_excl),
                       ("S3_UNKNOWN_PLUS_LEGAL", blocked_e | unknown_e | legal_excl)):
        seen = reach(rem)
        passes[label] = (seen, {o: (n in seen) for o, n in origins.items()})
    seen = passes["S3_UNKNOWN_PLUS_LEGAL"][0]
    frontier = frontier_of(seen, {"CONTRACT_UNKNOWN": unknown_e, "S2_LEGAL_NAME": legal_excl})
    groups = Counter((f["name"] or "(unnamed)") + " | " + "+".join(f["excluded_as"]) + " | "
                     + json.dumps(f["limit_tags"], ensure_ascii=False, sort_keys=True) for f in frontier)
    out = {"version": "road-legal-review-v1-2026-12-10/s3-diagnosis", "graph_sha256": final["graph_sha256"],
           "method": ("reverse BFS from PORT001_GATE without turn restrictions (superset of the turn-aware S3 search); "
                      "three passes: UNKNOWN only, S2 legal-name only, S3 = both; frontier = removed edges entering "
                      "the S3-reachable set"),
           "graph_node_count": g.number_of_nodes(),
           "passes": {k: {"reachable_node_count": len(v[0]), "origins_reachable": v[1]} for k, v in passes.items()},
           "s3_reachable_node_count": len(seen),
           "frontier_edge_count": len(frontier),
           "frontier_groups": [{"group": k, "edges": n} for k, n in groups.most_common()],
           "frontier_edges": sorted(frontier, key=lambda f: f["edge_id"])}
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps({"passes": out["passes"], "frontier": out["frontier_edge_count"]}))
    for gr in out["frontier_groups"][:40]:
        print(gr)


if __name__ == "__main__":
    main()
