"""Versioned offline research routing. Never calls legacy routing writers or APIs.

--build writes only the named research version; --check recomputes every output
from the original graph and compares bytes, including path evidence and hashes.
"""

import argparse
import ast
import csv
import hashlib
import heapq
import importlib.metadata
import importlib.util
import io
import json
import math
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from datetime import UTC, datetime
from pathlib import Path

import networkx as nx
import numpy as np
from pyproj import Transformer

ROOT = Path(__file__).resolve().parents[2]
VERSION = "identity-routing-v1-2026-11-22"
OUT = ROOT / "data/research" / VERSION
GRAPH = ROOT / "data/road_routing/evidence/road.graphml"
GRAPH_META = ROOT / "data/road_routing/evidence/graph_manifest.json"
BASELINE = ROOT / "data/processed/routes.csv"
BASE_NODES = ROOT / "data/processed/nodes_candidates.csv"
NS = "{http://graphml.graphdrawing.org/xmlns}"
ORIGINS = tuple(f"KCN{i:03}" for i in range(1, 9))
DESTS = ("ICD001_GATE", "PORT001_GATE")
SCENARIOS = ("raw_shortest", "exclude_explicit_no_private")
RESTRICTION_PREFIXES = (
    "access",
    "vehicle",
    "motor_vehicle",
    "motorcar",
    "hgv",
    "goods",
    "maxweight",
    "maxheight",
    "maxwidth",
    "maxlength",
    "maxaxleload",
    "maxweightrating",
    "hazmat",
    "except",
    "barrier",
    "restriction",
    "width",
    "est_width",
)


def read_csv(path):
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        if len(reader.fieldnames or []) != len(set(reader.fieldnames or [])):
            raise ValueError(f"Duplicate CSV columns: {path}")
        rows = list(reader)
    if any(None in row or any(v is None for v in row.values()) for row in rows):
        raise ValueError(f"Malformed CSV: {path}")
    return rows


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def jbytes(value):
    return (
        json.dumps(value, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    ).encode("utf-8")


def csvbytes(rows, fields=None):
    stream = io.StringIO(newline="")
    writer = csv.DictWriter(
        stream, fieldnames=fields or list(rows[0]), lineterminator="\n"
    )
    writer.writeheader()
    writer.writerows(rows)
    return stream.getvalue().encode("utf-8-sig")


def decimals(value, places):
    result = f"{value:.{places}f}"
    return result.removeprefix("-") if float(result) == 0 else result


def verify_protected():
    """Source Lock v2 (TV2-DATA-13L): the historical snapshot is verified by data/source_lock.py."""
    spec = importlib.util.spec_from_file_location("source_lock", ROOT / "data/source_lock.py")
    lock = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(lock)
    return lock.verify_historical_lock(OUT / "protected_inputs.json", ROOT)


def relative(path):
    return path.relative_to(ROOT).as_posix()


def tag_values(value):
    if value is None:
        return []
    try:
        parsed = ast.literal_eval(value)
    except (ValueError, SyntaxError, TypeError):
        parsed = value
    items = parsed if isinstance(parsed, (tuple, list)) else [parsed]
    return [str(v).strip().lower() for v in items]


def forbidden(tags):
    return [
        f"{key}={v}"
        for key in ("access", "vehicle", "motor_vehicle", "hgv")
        for v in tag_values(tags.get(key))
        if v in {"no", "private"}
    ]


def relevant(key):
    return "conditional" in key or any(
        key == p or key.startswith(p + ":") for p in RESTRICTION_PREFIXES
    )


def validate_nodes(nodes):
    expected = set(ORIGINS + DESTS + ("ICD001_BERTH", "PORT001_BERTH"))
    if len(nodes) != 12 or {n["node_id"] for n in nodes} != expected:
        raise ValueError("Need exactly the approved twelve IDs")
    for row in nodes:
        lat, lon = float(row["latitude"]), float(row["longitude"])
        if not (
            math.isfinite(lat)
            and math.isfinite(lon)
            and 20.6 <= lat <= 21.4
            and 105.8 <= lon <= 107.1
        ):
            raise ValueError("Invalid coordinate or outside research corridor")
        if (
            row["research_approval_status"],
            row["verification_status"],
            row["logistics_ready"],
        ) != ("RESEARCH_APPROVED", "PENDING", "false"):
            raise ValueError(
                "Research approval must not promote operational verification"
            )
        if row["node_id"] == "KCN005" and row["spatial_scope"] != "YEN_PHONG_II_C_ONLY":
            raise ValueError("KCN005 must be restricted to II-C")


def load_selection():
    config = json.loads((OUT / "selection.json").read_text(encoding="utf-8"))
    schema = json.loads((OUT / "schema.json").read_text(encoding="utf-8"))
    base = {r["node_id"]: r for r in read_csv(BASE_NODES)}
    nodes, originals = [], []
    inputs = {
        OUT / "selection.json",
        OUT / "schema.json",
        ROOT / config["approval_file"],
        GRAPH_META,
        BASELINE,
        BASE_NODES,
        Path(__file__).resolve(),
        ROOT / "data/road_routing/requirements.lock.txt",
    }
    for selection in config["nodes"]:
        node_id = selection["node_id"]
        registry = ROOT / selection["registry"]
        identity = ROOT / selection["identity_file"]
        rows = [
            r
            for r in read_csv(registry)
            if r["node_id"] == node_id and r["field"] in {"latitude", "longitude"}
        ]
        if len(rows) != 2 or {r["field"] for r in rows} != {"latitude", "longitude"}:
            raise ValueError(f"Ambiguous selected coordinate source: {node_id}")
        coords = {r["field"]: r for r in rows}
        role = (
            "REFERENCE_ACCESS_POINT"
            if node_id.startswith("KCN")
            else "PROPOSED_BARGE_BERTH"
            if node_id.endswith("BERTH")
            else "PROPOSED_TRUCK_GATE"
        )
        row = {
            "node_id": node_id,
            "name": selection.get("name", base[node_id]["name"]),
            "type": base[node_id]["type"],
            "latitude": coords["latitude"]["value"],
            "longitude": coords["longitude"]["value"],
            "coordinate_crs": "EPSG:4326",
            "coordinate_role": role,
            "research_approval_status": "RESEARCH_APPROVED",
            "verification_status": "PENDING",
            "logistics_ready": "false",
            "spatial_scope": selection.get("spatial_scope", "SELECTED_POINT_ONLY"),
            "decision_date": config["decision_date"],
            "source_url": rows[0]["source_url"],
            "accessed_at": rows[0]["accessed_at"],
            "identity_file": relative(identity),
            "coordinate_registry": relative(registry),
            "approval_file": config["approval_file"],
        }
        for original in rows:
            evidence = ROOT / original["evidence_file"]
            if original["quote"] not in evidence.read_text(encoding="utf-8"):
                raise ValueError(f"Selected coordinate quote missing: {node_id}")
            if original["value"] not in original["quote"]:
                raise ValueError(f"Coordinate absent in source quote: {node_id}")
            inputs.add(evidence)
            originals.append(original)
        if not identity.is_file():
            raise ValueError(f"Missing IDENTITY: {identity}")
        nodes.append(row)
        inputs.update((registry, identity))
    validate_nodes(nodes)
    for row in nodes:
        for key in (
            "coordinate_role",
            "research_approval_status",
            "verification_status",
            "logistics_ready",
        ):
            if row[key] not in schema[key]:
                raise ValueError(f"Value outside research schema: {key}")
    return nodes, originals, inputs, schema


def load_graph(path):
    """Stream GraphML, keep directed parallel edges and raw restriction values."""
    keys, domains = {}, {"node": set(), "edge": set(), "graph": set()}
    g, inventory = nx.MultiDiGraph(), Counter()
    parent = None
    for event, element in ET.iterparse(path, events=("start", "end")):
        if event == "start" and element.tag == NS + "graph":
            if element.attrib.get("edgedefault") != "directed":
                raise ValueError("Graph must be directed")
            parent = element
        if event != "end":
            continue
        if element.tag == NS + "key":
            keys[element.attrib["id"]] = element.attrib["attr.name"]
            domains[element.attrib.get("for", "graph")].add(element.attrib["attr.name"])
        elif element.tag in {NS + "node", NS + "edge"}:
            data = {
                keys[e.attrib["key"]]: e.text or ""
                for e in element.findall(NS + "data")
            }
            tags = {k: v for k, v in data.items() if relevant(k)}
            for tag, value in tags.items():
                inventory[
                    ("node" if element.tag == NS + "node" else "edge", tag, value)
                ] += 1
            if element.tag == NS + "node":
                attrs = {"x": float(data["x"]), "y": float(data["y"])}
                if tags:
                    attrs["tags"] = tags
                g.add_node(element.attrib["id"], **attrs)
            else:
                length = float(data["length"])
                if not math.isfinite(length) or length <= 0 or "osmid" not in data:
                    raise ValueError("Missing/invalid length or OSM identity")
                attrs = {"length": length, "osmid": data["osmid"]}
                if tags:
                    attrs["tags"] = tags
                if forbidden(tags):
                    attrs["blocked"] = True
                u, v, key = (
                    element.attrib["source"],
                    element.attrib["target"],
                    element.attrib.get("id", "0"),
                )
                if g.has_edge(u, v, key):
                    raise ValueError("Duplicate directed edge identity")
                g.add_edge(u, v, key=key, **attrs)
            parent.remove(element)
            element.clear()
    if not len(g) or any("x" not in d or "y" not in d for _, d in g.nodes(data=True)):
        raise ValueError("Graph missing endpoint node coordinates")
    return g, domains, inventory


def snap_nodes(g, nodes, max_snap):
    ids = sorted(g.nodes)
    transform = Transformer.from_crs("EPSG:4326", "EPSG:32648", always_xy=True)
    xs, ys = transform.transform(
        [g.nodes[k]["x"] for k in ids], [g.nodes[k]["y"] for k in ids]
    )
    xs, ys = np.asarray(xs), np.asarray(ys)
    result = []
    for row in nodes:
        if row["node_id"].endswith("BERTH"):
            continue
        x, y = transform.transform(float(row["longitude"]), float(row["latitude"]))
        squared = (xs - x) ** 2 + (ys - y) ** 2
        index = int(np.argmin(squared))
        distance = float(math.sqrt(squared[index]))
        result.append(
            {
                "node_id": row["node_id"],
                "osm_node": ids[index],
                "snap_distance_m": f"{distance:.9f}",
                "snap_crs": "EPSG:32648",
                "status": "SNAPPED" if distance <= max_snap else "SNAP_TOO_FAR",
                "connector_included": "false",
                "access_verified": "false",
            }
        )
    return result


def reverse_tree(g, target, origins, exclude=False):
    """Deterministic reverse Dijkstra; retain exact parallel edge key in tree."""
    distances, next_edge, settled = {target: 0.0}, {}, set()
    heap, remaining = [(0.0, target)], set(origins)
    while heap and remaining:
        distance, v = heapq.heappop(heap)
        if v in settled:
            continue
        settled.add(v)
        remaining.discard(v)
        for u, parallel in g.pred[v].items():
            for key, edge in parallel.items():
                if exclude and edge.get("blocked"):
                    continue
                candidate = distance + edge["length"]
                if candidate < distances.get(u, math.inf):
                    distances[u] = candidate
                    next_edge[u] = (v, key)
                    heapq.heappush(heap, (candidate, u))
    return distances, next_edge


def path_edges(g, origin, target, tree):
    path, edges, seen = [origin], [], {origin}
    while path[-1] != target:
        u = path[-1]
        if u not in tree:
            raise nx.NetworkXNoPath
        v, key = tree[u]
        if v in seen:
            raise ValueError("Cycle in routing tree")
        seen.add(v)
        edge = g[u][v][key]
        edges.append(
            {
                "u": u,
                "v": v,
                "key": key,
                "osmid": edge["osmid"],
                "length_m": edge["length"],
                "tags": edge.get("tags", {}),
            }
        )
        path.append(v)
    return path, edges


def compute_routes(g, snaps, baseline, schema, graph_hash):
    smap = {r["node_id"]: r for r in snaps}
    rows, evidence, restrictions = [], {}, []
    for scenario in SCENARIOS:
        for dest in DESTS:
            target = smap[dest]["osm_node"]
            distances, tree = reverse_tree(
                g,
                target,
                [smap[k]["osm_node"] for k in ORIGINS],
                exclude=scenario != "raw_shortest",
            )
            for origin in ORIGINS:
                route_id = f"ROAD_{origin}_{dest}"
                row = {
                    "scenario": scenario,
                    "route_id": route_id,
                    "origin_id": origin,
                    "dest_id": dest,
                    "distance_km": "",
                    "baseline_distance_km": baseline[route_id]["distance_km"],
                    "delta_km": "",
                    "delta_percent": "",
                    "changed_from_baseline": "",
                    "calculation_status": "NO_DIRECTED_PATH",
                    "research_approval_status": "RESEARCH_APPROVED",
                    "verification_status": "PENDING",
                    "logistics_ready": "false",
                    "truck_access_status": "UNVERIFIED",
                    "restricted_edge_count": 0,
                    "no_private_edge_count": 0,
                    "conditional_edge_count": 0,
                    "maxweight_edge_count": 0,
                    "maxheight_edge_count": 0,
                    "restriction_summary": "",
                    "duration_h": "",
                    "evidence_file": "",
                    "error": "No directed path on this graph/policy",
                }
                if any(smap[k]["status"] != "SNAPPED" for k in (origin, dest)):
                    row.update(
                        calculation_status="SNAP_TOO_FAR",
                        error="Nearest road node exceeds configured QC threshold",
                    )
                    rows.append(row)
                    continue
                start = smap[origin]["osm_node"]
                if start not in distances:
                    rows.append(row)
                    continue
                path, edges = path_edges(g, start, target, tree)
                total = math.fsum(e["length_m"] for e in edges)
                if not edges or not math.isclose(
                    total, distances[start], abs_tol=1e-6, rel_tol=0
                ):
                    raise ValueError("Path length does not match Dijkstra")
                counts = Counter()
                tagged = [e for e in edges if e["tags"]]
                bad = [e for e in edges if forbidden(e["tags"])]
                if scenario != "raw_shortest" and bad:
                    raise ValueError("Explicitly prohibited edge survived exclusion")
                for edge in tagged:
                    for tag, value in edge["tags"].items():
                        counts[f"{tag}={value}"] += 1
                        restrictions.append(
                            {
                                "scenario": scenario,
                                "route_id": route_id,
                                "u": edge["u"],
                                "v": edge["v"],
                                "key": edge["key"],
                                "osmid": edge["osmid"],
                                "length_m": edge["length_m"],
                                "tag": tag,
                                "value": value,
                                "assessment": "PROHIBITED_BY_SCENARIO_POLICY"
                                if forbidden({tag: value})
                                else "REQUIRES_REVIEW",
                            }
                        )
                km = total / 1000
                previous = float(row["baseline_distance_km"])
                delta = km - previous
                proof_path = f"evidence/{scenario}/{route_id}.json"
                row.update(
                    distance_km=f"{km:.9f}",
                    delta_km=decimals(delta, 9),
                    delta_percent=decimals(100 * delta / previous, 6),
                    changed_from_baseline=str(
                        abs(delta) > schema["policy"]["changed_threshold_km"]
                    ).lower(),
                    calculation_status="SUCCESS",
                    truck_access_status="KNOWN_PROHIBITION" if bad else "UNVERIFIED",
                    restricted_edge_count=len(tagged),
                    no_private_edge_count=len(bad),
                    conditional_edge_count=sum(
                        any("conditional" in k for k in e["tags"]) for e in edges
                    ),
                    maxweight_edge_count=sum("maxweight" in e["tags"] for e in edges),
                    maxheight_edge_count=sum("maxheight" in e["tags"] for e in edges),
                    restriction_summary=json.dumps(
                        dict(sorted(counts.items())), ensure_ascii=False
                    ),
                    evidence_file=f"data/research/{VERSION}/{proof_path}",
                    error="",
                )
                proof = {
                    "version": VERSION,
                    "scenario": scenario,
                    "route_id": route_id,
                    "graph_sha256": graph_hash,
                    "distance_km": row["distance_km"],
                    "origin_snap": smap[origin],
                    "dest_snap": smap[dest],
                    "path": path,
                    "edges": edges,
                    "restricted_nodes": [
                        {"osm_node": k, "tags": g.nodes[k]["tags"]}
                        for k in path
                        if g.nodes[k].get("tags")
                    ],
                    "verification_status": "PENDING",
                    "logistics_ready": False,
                    "restriction_summary": dict(sorted(counts.items())),
                    "limitations": "Graph-node to graph-node; connectors, turn restrictions, vehicle/time feasibility unverified",
                }
                evidence[proof_path] = jbytes(proof)
                rows.append(row)
            print(f"Dijkstra complete: {scenario} -> {dest}", flush=True)
    return (
        sorted(rows, key=lambda r: (r["scenario"], r["route_id"])),
        evidence,
        restrictions,
    )


def baseline_check(g, baseline_nodes, baseline, max_snap):
    snaps = {r["node_id"]: r for r in snap_nodes(g, baseline_nodes, max_snap)}
    result = []
    for dest in DESTS:
        target = snaps[dest]["osm_node"]
        distances, _ = reverse_tree(g, target, [snaps[k]["osm_node"] for k in ORIGINS])
        for origin in ORIGINS:
            route_id = f"ROAD_{origin}_{dest}"
            actual = distances[snaps[origin]["osm_node"]] / 1000
            expected = float(baseline[route_id]["distance_km"])
            if abs(actual - expected) > 0.000001:
                raise ValueError(
                    f"Original graph does not reproduce baseline: {route_id}"
                )
            result.append(
                {
                    "route_id": route_id,
                    "baseline_distance_km": baseline[route_id]["distance_km"],
                    "recomputed_old_km": f"{actual:.9f}",
                    "match": "true",
                }
            )
    return sorted(result, key=lambda r: r["route_id"])


def make_report(nodes, routes, snaps, graph_info):
    lines = [
        "# Tọa độ và định tuyến nghiên cứu phiên bản mới",
        "",
        (
            "12 điểm RESEARCH_APPROVED, đồng thời PENDING và logistics_ready=false. "
            "Không có tuyến nào được duyệt hợp lệ cho xe container. "
            "KCN005 chỉ đại diện Yên Phong II-C (Viglacera)."
        ),
        "",
        "## Tọa độ cuối cùng",
        "",
        "| Node | Điểm nghiên cứu | Latitude | Longitude | Vai trò |",
        "|---|---|---:|---:|---|",
    ]
    lines += [
        f"| {n['node_id']} | {n['name']} | {n['latitude']} | {n['longitude']} | {n['coordinate_role']} |"
        for n in nodes
    ]
    lines += [
        "",
        "## Mười sáu tuyến mới trên graph gốc",
        "",
        (
            "Đơn vị km; độ dài giữa hai node snap, không cộng đường nối từ tọa độ tới graph. "
            "Dấu thay đổi dùng ngưỡng số học trong schema, không phải ngưỡng ý nghĩa vận hành."
        ),
        "",
        "| Tuyến | Baseline | Mới | Chênh km | Cạnh no/private | Trạng thái |",
        "|---|---:|---:|---:|---:|---|",
    ]
    raw = [r for r in routes if r["scenario"] == "raw_shortest"]
    changed = [r for r in raw if r["changed_from_baseline"] == "true"]
    for r in raw:
        lines.append(
            f"| {r['route_id']} | {r['baseline_distance_km']} | {r['distance_km'] or 'NULL'} | "
            f"{r['delta_km']} | {r['no_private_edge_count']} | {r['truck_access_status']} |"
        )
    lines += [
        "",
        f"Tổng hợp: {len(changed)}/16 tuyến đổi khoảng cách; "
        + "không đổi: "
        + ", ".join(r["route_id"] for r in raw if r["changed_from_baseline"] == "false")
        + ".",
        "",
        "## Đối chiếu loại cạnh cấm rõ ràng",
        "",
        (
            "Chính sách bảo thủ loại cạnh có bất kỳ access/vehicle/motor_vehicle/hgv=no/private, "
            "kể cả list. Không suy ngoại lệ quyền từ tag cụ thể hơn. Đây là thử độ nhạy; "
            "maxweight/maxheight và conditional vẫn phải review theo xe và thời điểm."
        ),
        "",
        "| Tuyến | Km sau lọc | Chênh baseline km | Trạng thái |",
        "|---|---:|---:|---|",
    ]
    lines += [
        f"| {r['route_id']} | {r['distance_km'] or 'NULL'} | {r['delta_km']} | {r['truck_access_status']} |"
        for r in routes
        if r["scenario"] != "raw_shortest"
    ]
    lines += [
        "",
        "## Hạn chế trên từng tuyến graph gốc",
        "",
        "Số trong ngoặc là số cạnh có hướng mang tag trên đường đi, không phải số biển báo/OSM way duy nhất.",
        "",
        "| Tuyến | Tag và số cạnh |",
        "|---|---|",
    ]
    lines += [
        f"| {r['route_id']} | {r['restriction_summary'] or 'Không có đường tính được'} |"
        for r in raw
    ]
    lines += [
        "",
        "## Snap endpoint",
        "",
        "| Điểm | OSM node | Khoảng snap m | Trạng thái |",
        "|---|---|---:|---|",
    ]
    lines += [
        f"| {s['node_id']} | {s['osm_node']} | {s['snap_distance_m']} | {s['status']} |"
        for s in snaps
    ]
    lines += [
        "",
        (
            "Nearest node được tính lại theo EPSG:32648; ngưỡng QC 500 m kế thừa baseline. "
            "Không re-snap tới điểm xa hơn chỉ để tránh tag hạn chế. Hai điểm bến không tham gia tuyến đường bộ."
        ),
        "",
        "## Nguồn và tái lập",
        "",
        f"Graph gốc: {graph_info['nodes']} node, {graph_info['edges']} cạnh; SHA-256 `{graph_info['sha256']}`.",
        (
            "Snapshot OSM ngày 23/10/2026; miền graph nằm trong bbox PBF [105.8, 20.6, 107.1, 21.4]. "
            "Tối ưu độ dài chỉ trong graph này, không chứng minh tối ưu toàn mạng hoặc phù hợp quy định hiện hành."
        ),
        (
            "PORT001_GATE đổi tọa độ nhưng snap vẫn cùng OSM node như baseline; "
            "KCN004/007/008 giữ tọa độ nên ba tuyến của chúng tới PORT giữ khoảng cách. "
            "ICD001_GATE snap sang node khác nên tuyến ICD thay đổi cả khi KCN giữ nguyên. "
            "Xem endpoint_comparison.csv; các đường nối ngoài graph chưa được cộng."
        ),
        "",
        (
            "Dijkstra có hướng, giữ parallel edge key và OSM way ID; chỉ cập nhật khi chi phí nhỏ hơn, "
            "heap phá hòa bằng ID node, thứ tự cạnh gắn với hash graph. Tái lập đủ 16 baseline cũ "
            "bằng snap tọa độ cũ trước khi chấp nhận bộ kết quả mới."
        ),
        "",
        (
            "Manifest lưu hash nguồn/tất cả output; --check đọc lại graph và tính lại mọi tuyến, "
            "đối chiếu byte CSV/JSON/evidence/report. Không sửa manifest/expected hash cũ. "
            "Input hash processed trong manifest lịch sử có drift EOL đã ghi ở memory; "
            "phiên bản này ghi hash byte thực hiện tại, kiểm graph theo hash gốc, không tuyên bố đã sửa drift."
        ),
        "",
        "## Dữ liệu còn thiếu để dùng thực tế",
        "",
        (
            "URL/UTC nguồn tọa độ phần lớn còn thiếu; phê duyệt nghiên cứu không sửa provenance. "
            "Cần xác minh cổng/bến, đường nối điểm tới graph, ranh giới KCN005 II-C, quyền vào cảng/ICD; "
            "khối lượng toàn bộ xe, tải trục, chiều cao/rộng/dài, quyền giao nhận và giờ chạy để đánh giá tag. "
            "Cần đối chiếu hạn chế rẽ và quy định hiện hành; GraphML không lưu đủ quan hệ/tag OSM."
        ),
        "",
        (
            "Tag không có trong GraphML không chứng minh không có hạn chế trong OSM gốc. "
            f"Các edge key được lưu: {', '.join(graph_info['edge_keys'])}."
        ),
        "Các tag cần có nhưng không được lưu: "
        + ", ".join(graph_info["absent_expected_edge_tags"])
        + ".",
        "",
        (
            "Không tính thời gian/cước/CO2e hoặc hải trình. Chiều dài bến 150 m do người dùng nêu "
            "không được dùng làm dữ liệu định tuyến. Không có đường thẳng thay thế khi không tìm được đường graph."
        ),
        "",
        (
            "Xem routes.csv (graph gốc), routes_exclude_explicit_no_private.csv (đối chiếu), "
            "restrictions.csv (từng cạnh/tag), evidence/ và source_registry.csv/param_catalog.csv riêng. "
            "Không nhập dữ liệu này vào baseline hoặc F4/F5."
        ),
        "",
    ]
    return "\n".join(lines).encode("utf-8")


def build_artifacts(created_at, graph_read_at=None):
    protected = verify_protected()
    nodes, originals, inputs, schema = load_selection()
    inputs.update(
        (OUT / "protected_inputs.json", ROOT / "data/tests/test_research_routes.py")
    )
    before = {relative(p): digest(p) for p in sorted(inputs)}
    meta = json.loads(GRAPH_META.read_text(encoding="utf-8"))
    graph_hash = digest(GRAPH)
    if graph_hash != meta["graph_sha256"]:
        raise ValueError("Original graph hash mismatch; do not change expected hash")
    print("Streaming original GraphML...", flush=True)
    g, domains, inventory = load_graph(GRAPH)
    if graph_read_at is None:
        graph_read_at = (
            datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")
        )
    if (len(g), g.number_of_edges()) != (meta["graph_nodes"], meta["graph_edges"]):
        raise ValueError("Graph inventory mismatch")
    print(f"Loaded {len(g)} nodes / {g.number_of_edges()} directed edges", flush=True)
    baseline_rows = read_csv(BASELINE)
    baseline = {r["route_id"]: r for r in baseline_rows}
    if len(baseline) != 16 or len(baseline_rows) != 16:
        raise ValueError("Missing or duplicate baseline routes")
    old_check = baseline_check(
        g, read_csv(BASE_NODES), baseline, schema["policy"]["max_snap_m"]
    )
    print("Original baseline reproduced: 16/16", flush=True)
    snaps = snap_nodes(g, nodes, schema["policy"]["max_snap_m"])
    routes, artifacts, restrictions = compute_routes(
        g, snaps, baseline, schema, graph_hash
    )
    graph_info = {
        "nodes": len(g),
        "edges": g.number_of_edges(),
        "sha256": graph_hash,
        "edge_keys": sorted(domains["edge"]),
        "node_keys": sorted(domains["node"]),
        "absent_expected_edge_tags": sorted(
            {
                "vehicle",
                "access:conditional",
                "motor_vehicle:conditional",
                "restriction",
                "maxaxleload",
                "maxlength",
            }
            - domains["edge"]
        ),
    }
    old_nodes = {r["node_id"]: r for r in read_csv(BASE_NODES)}
    old_snaps = {
        s["node_id"]: s
        for s in snap_nodes(g, list(old_nodes.values()), schema["policy"]["max_snap_m"])
    }
    new_snaps = {s["node_id"]: s for s in snaps}
    endpoint_comparison = []
    for node in nodes:
        key = node["node_id"]
        old = old_nodes[key]
        endpoint_comparison.append(
            {
                "node_id": key,
                "old_latitude": old["latitude"],
                "old_longitude": old["longitude"],
                "new_latitude": node["latitude"],
                "new_longitude": node["longitude"],
                "coordinate_changed": str(
                    (node["latitude"], node["longitude"])
                    != (old["latitude"], old["longitude"])
                ).lower(),
                "old_osm_node": old_snaps.get(key, {}).get("osm_node", ""),
                "new_osm_node": new_snaps.get(key, {}).get("osm_node", ""),
                "snap_changed": str(
                    old_snaps.get(key, {}).get("osm_node")
                    != new_snaps.get(key, {}).get("osm_node")
                ).lower(),
            }
        )
    artifacts.update(
        {
            "nodes.csv": csvbytes(nodes),
            "snaps.csv": csvbytes(snaps),
            "endpoint_comparison.csv": csvbytes(endpoint_comparison),
            "routes.csv": csvbytes(
                [r for r in routes if r["scenario"] == "raw_shortest"]
            ),
            "routes_exclude_explicit_no_private.csv": csvbytes(
                [r for r in routes if r["scenario"] != "raw_shortest"]
            ),
            "baseline_check.csv": csvbytes(old_check),
            "restrictions.csv": csvbytes(
                restrictions,
                [
                    "scenario",
                    "route_id",
                    "u",
                    "v",
                    "key",
                    "osmid",
                    "length_m",
                    "tag",
                    "value",
                    "assessment",
                ],
            ),
            "graph_tag_inventory.csv": csvbytes(
                [
                    {"domain": d, "tag": t, "value": v, "directed_records": c}
                    for (d, t, v), c in sorted(inventory.items())
                ]
            ),
            "report.md": make_report(nodes, routes, snaps, graph_info),
        }
    )
    # Separate registry/catalog preserve baseline namespace and numerical provenance.
    fields = list(originals[0])
    sources, catalog = [], []

    def add_source(param, node, field, value, unit, quote, evidence, original=None):
        source = dict.fromkeys(fields, "")
        source.update(
            source_id=param,
            param_id=param,
            node_id=node,
            field=field,
            value=value,
            unit=unit,
            quote=quote,
            evidence_file=evidence,
            source_url="repo://data/road_routing/evidence/road.graphml",
            accessed_at=graph_read_at,
            source_type="derived",
            status="estimated",
            confidence_level="low",
            owner="TV2",
            note="RESEARCH_APPROVED; verification PENDING; logistics_ready=false; local derived research artifact; accessed_at is frozen actual local graph-read completion UTC, not a website visit; signed deltas allowed; not operational proof",
        )
        if original:
            source.update(
                source_url=original["source_url"],
                accessed_at=original["accessed_at"],
                quote=original["quote"],
                evidence_file=original["evidence_file"],
                note=source["note"] + "; original_source_id=" + original["source_id"],
            )
        sources.append(source)
        catalog.append(
            {
                "param_id": param,
                "name": field,
                "node_id": node,
                "unit": unit,
                "data_type": "decimal",
                "priority": "P0",
                "owner": "TV2",
            }
        )

    for original in originals:
        param = f"RESEARCH_V1.{original['node_id']}.{original['field']}"
        add_source(
            param,
            original["node_id"],
            original["field"],
            original["value"],
            "degree",
            "",
            "",
            original,
        )
    for route in routes:
        if route["calculation_status"] != "SUCCESS":
            continue
        for field, unit in (
            ("distance_km", "km"),
            ("delta_km", "km"),
            ("delta_percent", "%"),
        ):
            param = f"RESEARCH_V1.{route['scenario']}.{route['route_id']}.{field}"
            evidence = (
                route["evidence_file"]
                if field == "distance_km"
                else f"data/research/{VERSION}/comparison.json"
            )
            quote = f'"{field}": "{route[field]}"'
            add_source(
                param, route["origin_id"], field, route[field], unit, quote, evidence
            )
    for snap in snaps:
        param = f"RESEARCH_V1.{snap['node_id']}.snap_distance_m"
        add_source(
            param,
            snap["node_id"],
            "snap_distance_m",
            snap["snap_distance_m"],
            "m",
            f'"snap_distance_m": "{snap["snap_distance_m"]}"',
            f"data/research/{VERSION}/comparison.json",
        )
    artifacts.update(
        {
            "source_registry.csv": csvbytes(sources, fields),
            "param_catalog.csv": csvbytes(catalog),
            "comparison.json": jbytes(
                {"routes": routes, "snaps": snaps, "endpoints": endpoint_comparison}
            ),
        }
    )
    after = {relative(p): digest(p) for p in sorted(inputs)}
    if before != after or digest(GRAPH) != graph_hash:
        raise ValueError("Input changed during routing")
    if verify_protected() != protected:
        raise ValueError("Protected input inventory changed")
    manifest = {
        "version": VERSION,
        "schema_version": "research-routing.1",
        "created_at_utc": created_at,
        "local_graph_read_at_utc": graph_read_at,
        "protected_input_count": len(protected),
        "graph": graph_info,
        "graph_source_metadata": meta,
        "input_sha256": {**before, relative(GRAPH): graph_hash},
        "output_sha256": {
            name: hashlib.sha256(data).hexdigest()
            for name, data in sorted(artifacts.items())
        },
        "dependency_versions": {
            p: importlib.metadata.version(p) for p in ("networkx", "numpy", "pyproj")
        },
        "python_version": sys.version,
        "policy": schema["policy"],
        "baseline_reproduced": 16,
        "nodes_research_approved": 12,
        "nodes_verified": 0,
        "route_counts": dict(Counter(r["scenario"] for r in routes)),
        "calculation_counts": dict(
            Counter(r["scenario"] + "/" + r["calculation_status"] for r in routes)
        ),
        "missing_coordinate_url": sum(not n["source_url"] for n in nodes),
        "missing_coordinate_accessed_at": sum(not n["accessed_at"] for n in nodes),
        "historical_nodes_manifest_hash_matches": (
            digest(BASE_NODES) == meta["input_sha256"]
        ),
        "operational_ready": False,
        "source_unchanged": True,
    }
    artifacts["manifest.json"] = jbytes(manifest)
    return artifacts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--build", action="store_true")
    group.add_argument("--check", action="store_true")
    args = parser.parse_args()
    manifest_path = OUT / "manifest.json"
    if manifest_path.is_file():
        previous = json.loads(manifest_path.read_text(encoding="utf-8"))
        created_at = previous["created_at_utc"]
        graph_read_at = previous.get("local_graph_read_at_utc")
    else:
        if args.check:
            raise SystemExit("No manifest to verify; run --build first")
        created_at = (
            datetime.now(UTC).isoformat(timespec="seconds").replace("+00:00", "Z")
        )
        graph_read_at = None
    artifacts = build_artifacts(created_at, graph_read_at)
    for name, data in artifacts.items():
        path = (OUT / name).resolve()
        if not path.is_relative_to(OUT.resolve()) or path.name in {
            "selection.json",
            "schema.json",
            "approval.md",
        }:
            raise ValueError("Output must remain inside versioned generated artifacts")
        if args.check:
            if not path.is_file() or path.read_bytes() != data:
                raise ValueError(f"Not reproducible or changed artifact: {name}")
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    print(
        f"PASS: {'recomputed and byte-verified' if args.check else 'wrote'} {len(artifacts)} artifacts. Operational readiness: NOT READY.",
        flush=True,
    )


if __name__ == "__main__":
    main()
