"""OSMnx acquisition + NetworkX directed road shortest paths; no water routing.
Run with the isolated .tools/road-routing Python. --download attempts OSM;
without it, use only a previously downloaded, hash-verified graph.
"""
import argparse
import hashlib
import json
import math
import os
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.robotparser import RobotFileParser

import networkx as nx
import requests

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE.parent))
import normalize_locations as n

UA = 'RedRiverBargeLink/1.0 (academic logistics research; interactive road routing)'
METHOD = 'OSMnx drive_service, directed NetworkX Dijkstra length; snapped-node to snapped-node, no access connectors'
PBF_METHOD = ('Local BBBike OSM PBF read with pyosmium, OSMnx drive_service filter + OSMnx graph builder, '
              'directed NetworkX Dijkstra length; snapped-node to snapped-node, no access connectors')
MAX_SNAP_M = 500  # analyst QC policy, not observed logistics data
BUFFER_M = 15000  # analyst AOI choice, not route distance
COLS = ('route_id', 'origin_id', 'dest_id', 'mode', 'distance_km', 'duration_h',
        'calculation_status', 'verification_status', 'truck_access_status', 'method',
        'source_url', 'accessed_at', 'calculated_at', 'graph_sha256', 'evidence_file', 'error')


def now():
    return datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_nodes():
    rows = n.read_csv(n.PROCESSED / 'nodes_candidates.csv')
    ids = {r['node_id'] for r in rows}
    expected = {f'KCN{i:03}' for i in range(1, 9)} | {'ICD001_GATE', 'ICD001_BERTH', 'PORT001_GATE', 'PORT001_BERTH'}
    if len(rows) != 12 or ids != expected:
        raise ValueError('Expected exactly 12 unique candidate node IDs')
    for r in rows:
        n.validate_coordinates(r['latitude'], r['longitude'])
        if not r['latitude']:
            raise ValueError('Missing input coordinate')
    return {r['node_id']: r for r in rows}


def download_worker(endpoint):
    import osmnx as ox
    from pyproj import Transformer
    from shapely.geometry import MultiPoint
    from shapely.ops import transform
    nodes = load_nodes()
    # Geometric buffer defines the query domain only, never a transport distance.
    to_m = Transformer.from_crs(4326, 32648, always_xy=True).transform
    to_ll = Transformer.from_crs(32648, 4326, always_xy=True).transform
    points = MultiPoint([(float(r['longitude']), float(r['latitude'])) for r in nodes.values()])
    polygon = transform(to_ll, transform(to_m, points).convex_hull.buffer(BUFFER_M))
    ox.settings.requests_timeout = 25
    ox.settings.http_user_agent = UA
    ox.settings.cache_folder = str(BASE / 'evidence/osmnx_cache')
    ox.settings.overpass_url = endpoint
    ox.settings.log_console = True
    ox.settings.useful_tags_way += ['hgv', 'hgv:conditional', 'maxweight', 'maxheight', 'maxwidth', 'motor_vehicle', 'route']
    G = ox.graph_from_polygon(polygon, network_type='drive_service', retain_all=True, simplify=True)
    # Remove explicit ferry edges; no inferred river crossings.
    G.remove_edges_from([(u, v, k) for u, v, k, d in G.edges(keys=True, data=True) if d.get('route') == 'ferry' or d.get('highway') == 'ferry'])
    ox.save_graphml(G, filepath=BASE / 'evidence/road.graphml')
    meta = dict(source_url=endpoint + '/interpreter', accessed_at=now(), graph_sha256=digest(BASE / 'evidence/road.graphml'),
                graph_file='data/road_routing/evidence/road.graphml', input_sha256=digest(n.PROCESSED / 'nodes_candidates.csv'),
                osmnx=ox.__version__, networkx=nx.__version__, network_type='drive_service', retain_all=True,
                aoi_buffer_m=BUFFER_M, aoi_wkt=polygon.wkt,
                cache_files={p.relative_to(n.ROOT).as_posix(): digest(p) for p in (BASE / 'evidence/osmnx_cache').glob('*.json')})
    (BASE / 'evidence/graph_manifest.json').write_text(json.dumps(meta, indent=2), encoding='utf-8')


def pbf_header(pbf):
    import osmium
    reader = osmium.io.Reader(str(pbf), osmium.osm.osm_entity_bits.NOTHING)
    h = reader.header()
    box = h.box()
    reader.close()
    return dict(generator=h.get('generator'), osm_data_timestamp=h.get('osmosis_replication_timestamp') or h.get('timestamp'),
                bbox_wsen=[box.bottom_left.lon, box.bottom_left.lat, box.top_right.lon, box.top_right.lat])


def drive_service_rules():
    import re
    from osmnx import _overpass
    # Reuse OSMnx's own Overpass filter so PBF and API graphs select the same ways.
    flt = _overpass._get_network_filter('drive_service')
    rules = re.findall(r'\["([^"]+)"(?:!~"([^"]*)")?\]', flt)
    if not rules or ''.join(f'["{k}"' + (f'!~"{p}"' if p else '') + ']' for k, p in rules) != flt:
        raise ValueError('Unrecognised OSMnx drive_service filter; refusing to approximate it')
    return flt, [(k, re.compile(p) if p else None) for k, p in rules]


def keep_way(tags, rules):
    # Overpass ["k"] = key present; ["k"!~"re"] = key absent or value not matching (case-sensitive search).
    for key, pattern in rules:
        value = tags.get(key)
        if pattern is None:
            if value is None:
                return False
        elif value is not None and pattern.search(value):
            return False
    return True


def pbf_worker(pbf):
    """Build the directed drive_service graph from a local OSM PBF; no network access."""
    import osmium
    import osmnx as ox
    from osmnx import graph as oxgraph
    pbf = Path(pbf).resolve()
    if not pbf.is_file():
        raise ValueError(f'PBF not found: {pbf}')
    ox.settings.log_console = True
    ox.settings.useful_tags_way += ['hgv', 'hgv:conditional', 'maxweight', 'maxheight', 'maxwidth', 'motor_vehicle', 'route']
    flt, rules = drive_service_rules()
    node_tags, elements, nodes_seen, clipped = {}, [], {}, []
    for obj in osmium.FileProcessor(str(pbf)).with_locations():
        if obj.is_node():
            tags = {k: obj.tags[k] for k in ox.settings.useful_tags_node if k in obj.tags}
            if tags:
                node_tags[obj.id] = tags
        elif obj.is_way():
            tags = dict(obj.tags)
            if not keep_way(tags, rules):
                continue
            refs = [(nd.ref, nd.location) for nd in obj.nodes]
            if not all(loc.valid() for _, loc in refs):
                # Way clipped by the extract boundary: drop it rather than join non-adjacent nodes.
                clipped.append(obj.id)
                continue
            for ref, loc in refs:
                nodes_seen[ref] = (loc.lat, loc.lon)
            elements.append(dict(type='way', id=obj.id, nodes=[r for r, _ in refs], tags=tags))
    elements += [dict(type='node', id=i, lat=lat, lon=lon, tags=node_tags.get(i, {})) for i, (lat, lon) in nodes_seen.items()]
    # OSMnx graph builder: same one-way/reversed rules and per-segment great-circle lengths as the Overpass path.
    G = oxgraph._create_graph([dict(elements=elements)], bidirectional=False)
    G = ox.simplify_graph(G)
    ferries = [(u, v, k) for u, v, k, d in G.edges(keys=True, data=True) if d.get('route') == 'ferry' or d.get('highway') == 'ferry']
    G.remove_edges_from(ferries)
    graph_file = BASE / 'evidence/road.graphml'
    ox.save_graphml(G, filepath=graph_file)
    header = pbf_header(pbf)
    mtime = datetime.fromtimestamp(pbf.stat().st_mtime, timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')
    meta = dict(source_url=header['generator'], accessed_at=mtime,
                accessed_at_basis='local PBF file mtime (manual download); exact BBBike extract URL not recorded',
                graph_sha256=digest(graph_file), graph_file='data/road_routing/evidence/road.graphml',
                input_sha256=digest(n.PROCESSED / 'nodes_candidates.csv'),
                pbf=dict(path=str(pbf), size_bytes=pbf.stat().st_size, sha256=digest(pbf), **header),
                method=PBF_METHOD, osm_filter=flt, osmium=__import__('importlib.metadata').metadata.version('osmium'),
                osmnx=ox.__version__, networkx=nx.__version__, network_type='drive_service', retain_all=True,
                filtered_ways=sum(e['type'] == 'way' for e in elements), filtered_nodes=len(nodes_seen),
                clipped_ways_dropped=len(clipped), ferry_edges_removed=len(ferries),
                graph_nodes=G.number_of_nodes(), graph_edges=G.number_of_edges())
    (BASE / 'evidence/graph_manifest.json').write_text(json.dumps(meta, indent=2), encoding='utf-8')
    print(f"PBF graph: {meta['graph_nodes']} nodes, {meta['graph_edges']} edges, {len(clipped)} clipped ways dropped")


def connectivity(G, snaps):
    sccs = sorted(nx.strongly_connected_components(G), key=len, reverse=True)
    wccs = sorted(nx.weakly_connected_components(G), key=len, reverse=True)
    scc_of = {v: i for i, c in enumerate(sccs) for v in c}
    wcc_of = {v: i for i, c in enumerate(wccs) for v in c}
    return dict(strongly_connected_components=len(sccs), largest_scc_nodes=len(sccs[0]),
                weakly_connected_components=len(wccs), largest_wcc_nodes=len(wccs[0]),
                endpoints={k: dict(v, scc_rank=scc_of[v['osm_node']], scc_size=len(sccs[scc_of[v['osm_node']]]),
                                   wcc_rank=wcc_of[v['osm_node']], out_degree=G.out_degree(v['osm_node']),
                                   in_degree=G.in_degree(v['osm_node'])) for k, v in snaps.items()})


def acquire():
    session = requests.Session()
    session.trust_env = False
    session.headers['User-Agent'] = UA
    attempts = []
    for endpoint in ('https://overpass.private.coffee/api', 'https://overpass.kumi.systems/api', 'https://overpass-api.de/api'):
        robots_url = endpoint.rsplit('/api', 1)[0] + '/robots.txt'
        attempt = dict(endpoint=endpoint, attempted_at=now())
        try:
            r = session.get(robots_url, timeout=(5, 10))
            path = BASE / 'evidence' / (hashlib.sha256(robots_url.encode()).hexdigest()[:12] + '_robots.txt')
            path.write_bytes(r.content)
            attempt.update(robots_url=robots_url, robots_http=r.status_code, robots_file=path.relative_to(n.ROOT).as_posix())
            if r.status_code != 404:
                if r.status_code != 200:
                    raise ValueError('Robots unavailable; skip acquisition')
                parser = RobotFileParser()
                parser.parse(r.text.splitlines())
                if not parser.can_fetch(UA, endpoint + '/interpreter') or not parser.can_fetch(UA, endpoint + '/status'):
                    raise ValueError('Robots disallow; no API request sent')
            env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}
            result = subprocess.run([sys.executable, str(Path(__file__).resolve()), '--fetch-worker', endpoint],
                                    capture_output=True, text=True, encoding='utf-8', errors='replace', env=env, timeout=55)
            attempt.update(returncode=result.returncode, log=result.stdout + result.stderr)
            if result.returncode == 0:
                attempt['status'] = 'SUCCESS'
                attempts.append(attempt)
                break
            attempt['status'] = 'DOWNLOAD_FAILED'
        except subprocess.TimeoutExpired as exc:
            attempt.update(status='DOWNLOAD_TIMEOUT', error='OSMnx worker exceeded 55s; terminated, no complete graph accepted',
                           log=str(exc.stdout or '') + str(exc.stderr or ''))
        except (requests.RequestException, ValueError) as exc:
            attempt.update(status='UNAVAILABLE', error=str(exc))
        attempts.append(attempt)
        print(endpoint, attempt['status'], flush=True)
    (BASE / 'evidence/acquisition_attempts.json').write_text(json.dumps(attempts, ensure_ascii=False, indent=2), encoding='utf-8')


def edge_path(G, origin, dest):
    # Do not allow NetworkX's implicit weight=1 when a length is absent.
    for _, _, _, data in G.edges(keys=True, data=True):
        length = data.get('length')
        if not isinstance(length, (int, float)) or not math.isfinite(length) or length <= 0:
            raise ValueError('Invalid/missing positive finite OSM edge length')
    path = nx.shortest_path(G, origin, dest, weight='length', method='dijkstra')
    edges = []
    for u, v in zip(path[:-1], path[1:]):
        key, data = min(G[u][v].items(), key=lambda item: item[1]['length'])
        if 'osmid' not in data:
            raise ValueError('Edge has no OSM way identity')
        edges.append(dict(u=u, v=v, key=key, osmid=data['osmid'], length_m=data['length']))
    total = sum(e['length_m'] for e in edges)
    if total <= 0:
        raise ValueError('Zero-length/same-snapped-node route')
    return total / 1000, path, edges


def snap_nodes(G, nodes):
    import osmnx as ox
    from pyproj import Transformer
    from shapely.geometry import Point
    from shapely.strtree import STRtree
    projected = ox.project_graph(G, to_crs='EPSG:32648')
    keys = list(projected.nodes)
    geometries = [Point(projected.nodes[k]['x'], projected.nodes[k]['y']) for k in keys]
    tree = STRtree(geometries)
    transform = Transformer.from_crs(4326, 32648, always_xy=True)
    result = {}
    for node, row in nodes.items():
        if row['type'] == 'BERTH':
            continue
        point = Point(*transform.transform(float(row['longitude']), float(row['latitude'])))
        index = int(tree.nearest(point))
        distance = float(point.distance(geometries[index]))
        result[node] = dict(osm_node=keys[index], snap_distance_m=distance,
                            status='SNAPPED' if distance <= MAX_SNAP_M else 'SNAP_TOO_FAR')
    return result


def validate_routes(rows, node_ids):
    if len(rows) != 16 or len({r['route_id'] for r in rows}) != 16:
        raise ValueError('Expected 16 unique road routes')
    for r in rows:
        if r['mode'] != 'ROAD':
            raise ValueError('Only road routes permitted')
        if r['origin_id'] not in node_ids or r['dest_id'] not in node_ids:
            raise ValueError('Unknown endpoint ID')
        if r['truck_access_status'] != 'UNVERIFIED' or r['verification_status'] != 'PENDING':
            raise ValueError('Premature route/truck verification')
        if r['duration_h']:
            raise ValueError('Real transport duration is not available')
        if r['calculation_status'] == 'SUCCESS':
            if not r['distance_km'] or not math.isfinite(float(r['distance_km'])) or float(r['distance_km']) <= 0:
                raise ValueError('Invalid calculated distance')
            if not r['source_url'] or not r['accessed_at'] or not r['graph_sha256'] or not r['evidence_file']:
                raise ValueError('Calculated distance missing provenance')
        elif r['distance_km'] or not r['error']:
            raise ValueError('Failed routes must have NULL distance and explicit error')


def waterway_audit():
    """Read only existing facility evidence; never infer an operational route."""
    facts = n.read_csv(n.PROCESSED / 'terminal_barge_validation.csv')
    for fact in facts:
        evidence = n.text(n.BeautifulSoup(n.safe_evidence(fact['evidence_file']).read_text(encoding='utf-8'), 'html.parser').get_text(' ', strip=True))
        if n.text(fact['quote']) not in evidence:
            raise ValueError('Existing waterway/facility evidence quote mismatch')
    row = dict(research_id='WATERWAY_ICD001_BERTH_PORT001_BERTH', origin_id='ICD001_BERTH', dest_id='PORT001_BERTH',
               waterway_distance_km='', waterway_duration='', barge_schedule='', operational_status='PENDING_VERIFICATION',
               note='No exact current-route evidence established; no river geometry, straight-line fallback, cost or schedule generated')
    n.write_csv(n.PROCESSED / 'waterway_research.csv', [row])
    lines = ['# Waterway evidence gaps – ICD001_BERTH → PORT001_BERTH', '',
        'Chỉ kiểm tra tài liệu đã lưu trong dự án, không tìm thêm hoặc liên hệ đơn vị khai thác. Distance, duration và barge_schedule đều NULL; operational_status=PENDING_VERIFICATION.', '',
        '| Nguồn đã lưu | Bằng chứng hỗ trợ | Không chứng minh |', '|---|---|---|']
    for fact in facts:
        lines.append(f"| {fact['node_id']}: [{fact['name']}]({fact['source_url']}) — `{fact['evidence_file']}` | {fact['barge_status']} | Tuyến xuất ICD Quế Võ→TC-HICT hiện khai thác, chiều dài/thời gian/lịch chưa xác minh |")
    lines += ['', 'Nguồn chuyến VIP Green→ICD là chuyến lịch sử năm 2020, khác terminal/chiều xuất đang nghiên cứu. Tài liệu mạng kết nối HICT năm 2018 và bài mở bến số 4 Lạch Huyện năm 2025 không xác nhận tuyến trực tiếp ICD→TC-HICT. Bến số 4 không tự đồng nhất TC-HICT. Tọa độ PORT001_BERTH chỉ do người dùng chọn, chưa chứng minh đúng bến sà lan.', '',
        '## Dữ liệu TV2 cần đối chiếu với công bố của đơn vị khai thác', '',
        '- Tên pháp lý, tọa độ/cầu bến thực và khả năng tiếp nhận sà lan tại đúng ICD và TC-HICT; nguồn/ngày hiệu lực.',
        '- Bằng chứng hiện hành tuyến trực tiếp, chiều xuất, điểm trung chuyển nếu có, đơn vị vận hành và tình trạng khai thác.',
        '- Hải trình/luồng được phép và chiều dài tuyến có nguồn đo/công bố; không dùng Haversine hoặc tự nối sông.',
        '- Điều kiện mớn nước, tĩnh không, thủy văn/mùa, phương tiện và tải trọng cho phép của tuyến/luồng.',
        '- Thời gian thực tế có ngày/mùa và phương pháp thống kê, thời gian chờ/bốc dỡ/tập kết, lịch chạy và cut-off có nguồn.',
        '- Biểu phí công khai/điều kiện áp dụng và đơn vị phí nếu bước sau cần; không tự tạo giá hoặc xin báo giá khi dự án chưa cho phép.', '',
        'Danh sách trên là đầu việc xác minh bằng nguồn công khai, không phải yêu cầu đã gửi tới doanh nghiệp. Không tự gán VERIFIED.']
    (n.DATA / 'waterway_evidence_gaps.md').write_text('\n'.join(lines) + '\n', encoding='utf-8')


def run(check=False):
    nodes = load_nodes()
    if check:
        rows = n.read_csv(n.PROCESSED / 'routes.csv')
        validate_routes(rows, nodes)
        for r in rows:
            if r['distance_km']:
                proof = json.loads(n.safe_evidence(r['evidence_file']).read_text(encoding='utf-8'))
                if not math.isclose(sum(e['length_m'] for e in proof['edges']) / 1000, float(r['distance_km']), abs_tol=1e-8):
                    raise ValueError('Distance/evidence mismatch')
        print('PASS route schema/FK/NULL/positive distance/provenance checks')
        return
    stamp = now()
    G, meta, graph_error, snaps = None, {}, 'No complete OSM road graph available', {}
    method = METHOD
    meta_path = BASE / 'evidence/graph_manifest.json'
    if meta_path.exists():
        import osmnx as ox
        meta = json.loads(meta_path.read_text(encoding='utf-8'))
        if meta['input_sha256'] != digest(n.PROCESSED / 'nodes_candidates.csv') or meta['graph_sha256'] != digest(n.safe_evidence(meta['graph_file'])):
            raise ValueError('Graph/input hash mismatch; reacquire rather than reuse stale graph')
        G = ox.load_graphml(n.safe_evidence(meta['graph_file']))
        method = meta.get('method', METHOD)
        if not G.is_directed() or not len(G):
            raise ValueError('Road graph empty or undirected')
        snaps = snap_nodes(G, nodes)
        diag = connectivity(G, snaps)
        (BASE / 'evidence/graph_diagnostics.json').write_text(json.dumps(diag, indent=2, default=str), encoding='utf-8')
    rows, sources, catalog, gaps = [], [], [], []
    source_template = n.read_csv(n.DATA / 'source_registry.csv')[0]
    for i in range(1, 9):
        origin = f'KCN{i:03}'
        for dest in ('ICD001_GATE', 'PORT001_GATE'):
            route_id = f'ROAD_{origin}_{dest}'
            row = dict.fromkeys(COLS, '')
            row.update(route_id=route_id, origin_id=origin, dest_id=dest, mode='ROAD',
                       calculation_status='GRAPH_UNAVAILABLE', verification_status='PENDING', truck_access_status='UNVERIFIED',
                       method=method, calculated_at=stamp, error=graph_error)
            if G is not None:
                row.update(source_url=meta['source_url'], accessed_at=meta['accessed_at'], graph_sha256=meta['graph_sha256'])
                try:
                    if any(snaps[k]['status'] != 'SNAPPED' for k in (origin, dest)):
                        raise ValueError('SNAP_TOO_FAR: endpoint more than analyst QC threshold from road node')
                    distance, path, edges = edge_path(G, snaps[origin]['osm_node'], snaps[dest]['osm_node'])
                    row.update(distance_km=format(distance, '.9f'), calculation_status='SUCCESS', error='')
                    proof = dict(route_id=route_id, distance_km=row['distance_km'], graph=meta, method=method,
                                 calculated_at=stamp, path=path, edges=edges, origin_snap=snaps[origin], dest_snap=snaps[dest])
                    proof_path = BASE / 'evidence' / (route_id + '.json')
                    proof_path.write_text(json.dumps(proof, ensure_ascii=False, indent=2), encoding='utf-8')
                    row['evidence_file'] = proof_path.relative_to(n.ROOT).as_posix()
                except nx.NetworkXNoPath:
                    row.update(calculation_status='NO_DIRECTED_PATH', error='No directed road path between snapped nodes')
                except (ValueError, nx.NodeNotFound) as exc:
                    row.update(calculation_status='ROUTING_FAILED', error=str(exc))
            rows.append(row)
            param = 'ROAD.' + route_id + '.distance_km'
            catalog.append(dict(param_id=param, name='road_distance_km', node_id=origin, unit='km', data_type='decimal', priority='P0', owner='TV2'))
            if row['distance_km']:
                source = dict.fromkeys(source_template, '')
                source.update(source_id=route_id + '_distance', param_id=param, node_id=origin, field='road_distance_km', value=row['distance_km'], unit='km',
                              source_url=row['source_url'], accessed_at=row['accessed_at'], quote='"distance_km": "' + row['distance_km'] + '"',
                              evidence_file=row['evidence_file'], source_type='derived', status='estimated', confidence_level='low', owner='TV2',
                              note='PENDING, truck access UNVERIFIED; sum OSM edge lengths, excludes access connectors; unverified endpoint coordinates')
                sources.append(source)
            else:
                gaps.append(dict(gap_id=route_id + '_gap', node_id=origin, field='road_distance_km', reason=row['calculation_status'] + ': ' + row['error'], action='Obtain complete permitted OSM road graph and rerun; no straight-line fallback', status='OPEN'))
    validate_routes(rows, nodes)
    waterway_audit()
    n.write_csv(n.PROCESSED / 'routes.csv', rows, COLS)
    n.write_csv(n.PROCESSED / 'road_endpoint_connectivity.csv', [dict(node_id=k, osm_node=v.get('osm_node', ''), snap_distance_m=v.get('snap_distance_m', ''), status=v.get('status', 'GRAPH_UNAVAILABLE')) for k in nodes if nodes[k]['type'] != 'BERTH' for v in [snaps.get(k, {})]])
    for path, additions, field, prefix in [(n.DATA / 'source_registry.csv', sources, 'source_id', 'ROAD_'),
            (n.DATA / 'param_catalog.csv', catalog, 'param_id', 'ROAD.'), (n.DATA / 'data_gaps.csv', gaps, 'gap_id', 'ROAD_')]:
        existing = n.read_csv(path)
        n.write_csv(path, [r for r in existing if not r[field].startswith(prefix)] + additions, tuple(existing[0]))
    success = sum(r['calculation_status'] == 'SUCCESS' for r in rows)
    (BASE / 'run_manifest.json').write_text(json.dumps(dict(calculated_at=stamp, inputs={str(p.relative_to(n.ROOT)): digest(p) for p in (n.PROCESSED / 'nodes_candidates.csv', n.PROCESSED / 'locations.csv')},
        attempted_routes=16, successful_routes=success, failed_routes=16-success, graph=meta, snap_qc_m=MAX_SNAP_M,
        osmnx_version=__import__('osmnx').__version__, networkx_version=nx.__version__), indent=2), encoding='utf-8')
    report = ['# Phase 2A – Road routing', '', f'Thời điểm tính/thử tính: {stamp}. Thành công {success}/16; thất bại/chưa tính được {16-success}/16.', '',
        '12 tọa độ ứng viên hiện có đủ, nhưng chưa xác minh cổng và thiếu nguồn bản đồ. Không tuyên bố Phase 1 PASS. Backend/Optimizer chưa có route schema chốt; routes.csv là schema nghiên cứu theo routes_schema.md, không là dữ liệu vận hành.', '',
        'OSMnx drive_service → directed MultiDiGraph (retain_all=True), loại ferry, NetworkX Dijkstra tối thiểu tổng length. Chọn cạnh song song ngắn nhất và lưu từng OSM way/edge. Không dùng khoảng cách thẳng giữa endpoint. Snap chỉ để gắn điểm vào graph, không cộng snap distance vào chiều dài đường.', '',
        (f"Nguồn graph: PBF cục bộ {meta['pbf']['generator']} (OSM data timestamp {meta['pbf']['osm_data_timestamp']}, bbox W/S/E/N {meta['pbf']['bbox_wsen']}, SHA256 {meta['pbf']['sha256']}); đọc bằng pyosmium, lọc đúng filter drive_service của OSMnx, dựng graph bằng OSMnx; không gọi mạng. Graph {meta['graph_nodes']} node / {meta['graph_edges']} cạnh có hướng; {meta['clipped_ways_dropped']} way bị cắt biên bị loại. Tuyến chỉ tối ưu trong bbox PBF. accessed_at = {meta['accessed_at_basis']}." if meta.get('pbf') else 'AOI convex hull + buffer 15 km là chính sách thu graph; tuyến chỉ tối ưu trong miền đã tải, chưa chứng minh tối ưu toàn mạng.'), '',
        'Snap >500 m bị từ chối (ngưỡng QC của người phân tích). Hướng một chiều được giữ; chưa xử lý turn restrictions, hạn chế xe tải/trọng tải/khung giờ/chiều cao. truck_access_status=UNVERIFIED cho cả 16 tuyến. Không tính thời gian thực tế, giá cước hay lịch.', '',
        '| route_id | calculation_status | distance_km | error |', '|---|---|---:|---|']
    report += [f"| {r['route_id']} | {r['calculation_status']} | {r['distance_km'] or 'NULL'} | {r['error']} |" for r in rows]
    report += ['', 'Graph thiếu thì không thể kiểm tra kết nối: không đồng nghĩa endpoint không có đường. Xem road_endpoint_connectivity.csv, evidence/graph_diagnostics.json (SCC/WCC) và evidence/acquisition_attempts.json. Không dùng dữ liệu graph tổng hợp trong test để xuất khoảng cách thật.', '',
        'Validation cấu trúc: kiểm tra 16 ID duy nhất, FK đến nodes_candidates (không đến allowlist VERIFIED rỗng), NULL có lý do, số tính được phải dương/hữu hạn và có graph hash/URL/thời điểm/path evidence. Trạng thái tuyến vẫn PENDING, kể cả khi tính thành công.', '',
        'Gate dữ liệu chưa đạt nếu không có graph/kết quả; không đánh PASS độ phủ. Checklist dự án còn thiếu raw/nodes.csv/raw/routes.csv và các URL nguồn tọa độ; không tạo các file raw giả để làm checklist xanh. P0 road_distance chưa có nguồn được ghi trong data_gaps.', '',
        'Nguồn phương pháp: https://osmnx.readthedocs.io/en/stable/user-reference.html và https://networkx.org/documentation/stable/reference/algorithms/shortest_paths.html . Nguồn mạng/snapshot thực tế chỉ được ghi khi tải graph thành công. Không dùng tài liệu phương pháp làm nguồn số đo.', '',
        'Phần đường thủy: xem waterway_evidence_gaps.md; chỉ dùng tài liệu đã lưu trong repo.']
    (n.DATA / 'road_route_report.md').write_text('\n'.join(report) + '\n', encoding='utf-8')
    print(f'Road calculation: {success}/16 successful; {16-success}/16 pending/failed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--download', action='store_true')
    parser.add_argument('--fetch-worker')
    parser.add_argument('--check', action='store_true')
    parser.add_argument('--pbf', help='local OSM PBF; builds the graph offline, no network access')
    args = parser.parse_args()
    (BASE / 'evidence').mkdir(parents=True, exist_ok=True)
    if args.fetch_worker:
        download_worker(args.fetch_worker)
    else:
        if args.pbf:
            pbf_worker(args.pbf)
        elif args.download:
            acquire()
        run(args.check)
