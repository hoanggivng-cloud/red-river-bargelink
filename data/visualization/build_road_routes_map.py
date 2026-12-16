"""Build an offline-generated Leaflet map of the 16 stored road routes.

Geometry comes only from the stored OSM graph edges listed in each route evidence
JSON (edge `geometry`, or the single OSM segment between two adjacent nodes).
No straight origin-destination lines, no Haversine distance fallback, no new
segments. Run with the isolated .tools/road-routing Python:

    .tools/road-routing/Scripts/python.exe data/visualization/build_road_routes_map.py
    .tools/road-routing/Scripts/python.exe data/visualization/build_road_routes_map.py --check
"""
import argparse
import hashlib
import json
import math
import re
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE.parent))
import normalize_locations as n  # noqa: E402

OUT = BASE / 'road_routes_map.html'
RESTRICTION_TAGS = ('access', 'hgv', 'hgv:conditional', 'maxweight', 'maxheight', 'maxwidth', 'motor_vehicle')
RESTRICTIVE_VALUES = {'no', 'private', 'destination', 'delivery', 'permit', 'agricultural', 'forestry', 'customers', 'military'}
LOW_CLASSES =('residential', 'service', 'unclassified', 'living_street')
LENGTH_TOL_M = 0.5  # rendering QC tolerance per route, not a logistics value
WARNING = 'Calculated from OSM road network. Not yet verified for container-truck access.'


def first(v):
    return v[0] if isinstance(v, list) else v


def restriction(d):
    """Flag only restrictive values; permissive/yes tags are kept for display but not flagged."""
    tags = {t: d[t] for t in RESTRICTION_TAGS if t in d}
    def values(t):
        return [str(v) for v in (d[t] if isinstance(d.get(t), list) else [d.get(t)])]

    if 'no' in values('access'):
        return tags, 'ACCESS_NO'
    if any(v in RESTRICTIVE_VALUES for t in ('access', 'hgv', 'motor_vehicle') if t in d for v in values(t)) \
            or any(t in d for t in ('hgv:conditional', 'maxweight', 'maxheight', 'maxwidth')):
        return tags, 'TRUCK_TAG'
    return tags, None


def edge_coords(G, u, v, data):
    """Return [(lat, lon), ...] oriented u→v from the stored edge; never synthesise."""
    for node in (u, v):
        if 'x' not in G.nodes[node] or 'y' not in G.nodes[node]:
            raise ValueError(f'Graph node {node} has no coordinates')
    pu = (G.nodes[u]['x'], G.nodes[u]['y'])
    pv = (G.nodes[v]['x'], G.nodes[v]['y'])
    geom = data.get('geometry')
    pts = list(geom.coords) if geom is not None else [pu, pv]
    if pts[0] == pv and pts[-1] == pu:
        pts.reverse()
    if pts[0] != pu or pts[-1] != pv:
        raise ValueError(f'Edge {u}->{v} geometry endpoints do not match graph nodes')
    return [(lat, lon) for lon, lat in pts]


def polyline_length_m(coords):
    from osmnx.distance import great_circle
    # Same great-circle formula OSMnx used for edge `length`; consistency check only.
    return sum(great_circle(a[0], a[1], b[0], b[1]) for a, b in zip(coords[:-1], coords[1:]))


def build():
    import osmnx as ox
    nodes = n.read_csv(n.PROCESSED / 'nodes_candidates.csv')
    routes = n.read_csv(n.PROCESSED / 'routes.csv')
    manifest = json.loads((n.DATA / 'road_routing/evidence/graph_manifest.json').read_text(encoding='utf-8'))
    diag = json.loads((n.DATA / 'road_routing/evidence/graph_diagnostics.json').read_text(encoding='utf-8'))
    graph_file = n.safe_evidence(manifest['graph_file'])
    sha = hashlib.sha256()
    with open(graph_file, 'rb') as fh:
        for chunk in iter(lambda: fh.read(1 << 24), b''):
            sha.update(chunk)
    if sha.hexdigest() != manifest['graph_sha256']:
        raise ValueError('road.graphml hash differs from graph_manifest; rebuild routes first')
    G = ox.load_graphml(graph_file)
    out_routes, problems = [], []
    for r in routes:
        item = dict(route_id=r['route_id'], origin_id=r['origin_id'], dest_id=r['dest_id'],
                    group='ICD' if r['dest_id'].startswith('ICD') else 'PORT',
                    distance_km=r['distance_km'] or None, duration_h=r['duration_h'] or None,
                    calculation_status=r['calculation_status'], verification_status=r['verification_status'],
                    truck_access_status=r['truck_access_status'], method=r['method'], source_url=r['source_url'],
                    accessed_at=r['accessed_at'], graph_sha256=r['graph_sha256'], evidence_file=r['evidence_file'],
                    error=r['error'], segments=[], geometry_status='MISSING')
        if r['graph_sha256'] and r['graph_sha256'] != manifest['graph_sha256']:
            item['geometry_error'] = 'Route graph hash differs from current graph; geometry not drawn'
        elif r['calculation_status'] == 'SUCCESS' and r['evidence_file']:
            proof = json.loads(n.safe_evidence(r['evidence_file']).read_text(encoding='utf-8'))
            classes, segs, evidence_m, drawn_m = {}, [], 0.0, 0.0
            try:
                for e in proof['edges']:
                    d = G[e['u']][e['v']][e['key']]
                    if not math.isclose(d['length'], e['length_m'], abs_tol=1e-6):
                        raise ValueError(f"Edge {e['u']}->{e['v']} length differs from evidence")
                    coords = edge_coords(G, e['u'], e['v'], d)
                    tags, flag = restriction(d)
                    hw = str(first(d.get('highway')))
                    classes[hw] = classes.get(hw, 0) + e['length_m']
                    evidence_m += e['length_m']
                    drawn_m += polyline_length_m(coords)
                    segs.append(dict(c=[[round(a, 7), round(b, 7)] for a, b in coords], hw=hw,
                                     osmid=d.get('osmid'), name=d.get('name'), len_m=round(e['length_m'], 1),
                                     tags=tags, flag=flag))
                item.update(segments=segs, geometry_status='OSM_EDGES',
                            road_classes_km={k: round(v / 1000, 3) for k, v in sorted(classes.items(), key=lambda kv: -kv[1])},
                            evidence_length_km=round(evidence_m / 1000, 6), drawn_length_km=round(drawn_m / 1000, 6),
                            length_diff_m=round(drawn_m - float(r['distance_km']) * 1000, 3),
                            origin_snap=proof['origin_snap'], dest_snap=proof['dest_snap'],
                            access_no_m=round(sum(s['len_m'] for s in segs if s['flag'] == 'ACCESS_NO'), 1),
                            truck_tag_segments=sum(1 for s in segs if s['flag']),
                            low_class_km=round(sum(v for k, v in classes.items() if k in LOW_CLASSES) / 1000, 3))
                if abs(item['length_diff_m']) > LENGTH_TOL_M:
                    problems.append(f"{r['route_id']}: drawn length differs by {item['length_diff_m']} m")
            except (KeyError, ValueError) as exc:
                item.update(segments=[], geometry_status='MISSING', geometry_error=str(exc))
        if item['geometry_status'] != 'OSM_EDGES':
            problems.append(f"{r['route_id']}: geometry missing ({item.get('geometry_error') or r['error']})")
        out_routes.append(item)
    snapped = {}
    for k, v in diag['endpoints'].items():
        node = G.nodes[v['osm_node']]
        snapped[k] = dict(osm_node=v['osm_node'], lat=node['y'], lon=node['x'], snap_distance_m=round(v['snap_distance_m'], 1),
                          in_largest_scc=v['scc_rank'] == 0)
    data = dict(warning=WARNING, nodes=[dict(node_id=x['node_id'], name=x['name'], type=x['type'],
                                             latitude=x['latitude'], longitude=x['longitude'],
                                             verification_status=x['verification_status'], identity_status=x['identity_status'],
                                             evidence_file=x['evidence_file'], note=x['note']) for x in nodes],
                routes=out_routes, snapped=snapped, problems=problems,
                graph=dict(source=manifest['source_url'], osm_timestamp=manifest['pbf']['osm_data_timestamp'],
                           pbf_sha256=manifest['pbf']['sha256'], graph_sha256=manifest['graph_sha256'],
                           accessed_at=manifest['accessed_at'], accessed_at_basis=manifest['accessed_at_basis'],
                           method=manifest['method']))
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    OUT.write_text(TEMPLATE.replace('__DATA__', payload), encoding='utf-8')
    print(f'Wrote {OUT.relative_to(n.ROOT)}: {len(nodes)} nodes, {sum(r["geometry_status"] == "OSM_EDGES" for r in out_routes)}/{len(out_routes)} routes with OSM geometry, {OUT.stat().st_size} bytes')
    for p in problems:
        print('PROBLEM', p)
    check()


def check():
    """Validate the generated HTML against current CSVs; no graph needed."""
    html = OUT.read_text(encoding='utf-8')
    m = re.search(r'const DATA = (\{.*?\});\n', html, re.S)
    if not m:
        raise ValueError('Embedded map data not found')
    data = json.loads(m.group(1).replace('<\\/', '</'))
    nodes = {x['node_id']: x for x in n.read_csv(n.PROCESSED / 'nodes_candidates.csv')}
    routes = {x['route_id']: x for x in n.read_csv(n.PROCESSED / 'routes.csv')}
    shown = {x['node_id']: x for x in data['nodes']}
    if set(shown) != set(nodes) or len(shown) != 12:
        raise ValueError('Map must show exactly the 12 candidate nodes')
    for k, x in shown.items():
        if (x['latitude'], x['longitude']) != (nodes[k]['latitude'], nodes[k]['longitude']):
            raise ValueError(f'Coordinates changed for {k}')
    if {r['route_id'] for r in data['routes']} != set(routes) or len(data['routes']) != 16:
        raise ValueError('Map must contain the 16 route IDs from routes.csv')
    for r in data['routes']:
        src = routes[r['route_id']]
        for f in ('origin_id', 'dest_id', 'verification_status', 'truck_access_status', 'calculation_status'):
            if r[f] != src[f]:
                raise ValueError(f"{r['route_id']}: {f} differs from routes.csv")
        if (r['distance_km'] or '') != src['distance_km'] or (r['duration_h'] or '') != src['duration_h']:
            raise ValueError(f"{r['route_id']}: distance/duration differs from routes.csv")
        if r['duration_h'] is not None:
            raise ValueError('Travel time must stay NULL')
        if r['geometry_status'] == 'OSM_EDGES':
            pts = [p for s in r['segments'] for p in s['c']]
            if len(r['segments']) < 1 or len(pts) < 2:
                raise ValueError(f"{r['route_id']}: empty geometry")
            for a, b in zip(r['segments'][:-1], r['segments'][1:]):
                if a['c'][-1] != b['c'][0]:
                    raise ValueError(f"{r['route_id']}: geometry gap between consecutive OSM edges")
            if abs(r['length_diff_m']) > LENGTH_TOL_M:
                raise ValueError(f"{r['route_id']}: drawn length differs from distance_km by {r['length_diff_m']} m")
        elif r['segments']:
            raise ValueError(f"{r['route_id']}: segments present without OSM geometry")
    if WARNING not in html:
        raise ValueError('Verification warning missing')
    print(f"PASS map check: 12 nodes, 16 routes, {sum(r['geometry_status'] == 'OSM_EDGES' for r in data['routes'])} with OSM geometry, "
          f"max |drawn-distance| {max(abs(r.get('length_diff_m') or 0) for r in data['routes']):.3f} m")


TEMPLATE = r'''<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Road Routes Map</title>
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css">
<script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>
<style>
:root{--bg:#fff;--fg:#1d1d1f;--muted:#5f6368;--line:#d0d4da;--panel:#f6f7f9;--warn-bg:#fff4e5;--warn-fg:#7a4100;--icd:#1f6fd1;--port:#1a8f3c;--flag:#d0021b;--kcn:#1f6fd1;--icdnode:#f08c00;--portnode:#c92a2a}
@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--bg:#15171a;--fg:#e8eaed;--muted:#a0a6ad;--line:#33373d;--panel:#1d2024;--warn-bg:#3a2a12;--warn-fg:#ffd59e}}
:root[data-theme="dark"]{--bg:#15171a;--fg:#e8eaed;--muted:#a0a6ad;--line:#33373d;--panel:#1d2024;--warn-bg:#3a2a12;--warn-fg:#ffd59e}
*{box-sizing:border-box}html,body{margin:0;height:100%;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
#app{display:grid;grid-template-columns:360px 1fr;grid-template-rows:auto 1fr;height:100%}
#warn{grid-column:1/-1;background:var(--warn-bg);color:var(--warn-fg);padding:8px 16px;border-bottom:1px solid var(--line);font-weight:600}
#warn small{display:block;font-weight:400}
#side{overflow:auto;border-right:1px solid var(--line);background:var(--panel);padding:12px 16px}
#map{min-height:300px}
h1{font-size:16px;margin:0 0 8px}h2{font-size:13px;margin:16px 0 6px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}
label{display:flex;gap:8px;align-items:center;margin:4px 0;cursor:pointer}
table{width:100%;border-collapse:collapse;font-size:12.5px}td,th{padding:4px 4px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
tr.r{cursor:pointer}tr.r:hover,tr.r.sel{background:color-mix(in srgb,var(--icd) 14%,transparent)}
td.num{text-align:right;font-variant-numeric:tabular-nums}
.sw{display:inline-block;width:22px;height:4px;border-radius:2px;vertical-align:middle;margin-right:6px}
.dot{display:inline-block;width:12px;height:12px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #0005;vertical-align:middle;margin-right:6px}
.sq{border-radius:2px}
.badge{display:inline-block;padding:0 6px;border-radius:9px;font-size:11px;background:var(--flag);color:#fff;margin-left:4px}
.leaflet-popup-content{font-size:12.5px;min-width:260px}.leaflet-popup-content table td{border-color:#ddd}
.mk{width:16px;height:16px;border:2px solid #fff;box-shadow:0 0 0 1px #0007}
#info{font-size:12.5px}
@media (max-width:760px){#app{grid-template-columns:1fr;grid-template-rows:auto 45vh 1fr}#side{border-right:0;border-bottom:1px solid var(--line);order:3}}
</style>
</head>
<body>
<div id="app">
  <div id="warn">⚠ <span id="warntext"></span>
    <small>Vị trí 12 node: ứng viên do người dùng chọn, PENDING. distance_km = tổng chiều dài cạnh OSM (snapped-node → snapped-node, không gồm đoạn nối). Thời gian chạy xe: NULL (không có dữ liệu có nguồn).</small></div>
  <aside id="side">
    <h1>Red River BargeLink – 16 tuyến đường bộ</h1>
    <h2>Lớp hiển thị</h2>
    <label><input type="checkbox" id="tICD" checked><span class="sw" style="background:var(--icd)"></span>KCN → ICD001_GATE (8)</label>
    <label><input type="checkbox" id="tPORT" checked><span class="sw" style="background:var(--port)"></span>KCN → PORT001_GATE (8)</label>
    <label><input type="checkbox" id="tFLAG" checked><span class="sw" style="background:var(--flag)"></span>Đoạn cần rà soát (access=no / tag xe tải)</label>
    <label><input type="checkbox" id="tSNAP" checked><span class="dot" style="background:#777;width:8px;height:8px"></span>Node graph đã snap</label>
    <h2>Chú giải node</h2>
    <div><span class="dot" style="background:var(--kcn)"></span>KCN (điểm đại diện, chưa phải cổng)</div>
    <div><span class="dot" style="background:var(--icdnode)"></span>ICD Quế Võ: cổng xe (tròn) · bến sà lan (vuông)</div>
    <div><span class="dot" style="background:var(--portnode)"></span>TC-HICT: cổng xe (tròn) · bến sà lan (vuông)</div>
    <h2>Tuyến (bấm để chọn)</h2>
    <table><thead><tr><th>route_id</th><th class="num">km</th><th>Rà soát</th></tr></thead><tbody id="rows"></tbody></table>
    <h2>Chi tiết</h2><div id="info">Chọn một tuyến trên bảng hoặc bản đồ.</div>
    <h2>Nguồn graph</h2><div id="src" style="font-size:12px;color:var(--muted)"></div>
    <div id="problems"></div>
  </aside>
  <div id="map"></div>
</div>
<script>
const DATA = __DATA__;
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const nul = v => (v === null || v === undefined || v === '') ? '<i>NULL</i>' : esc(v);
document.getElementById('warntext').textContent = DATA.warning;
const map = L.map('map', {preferCanvas: false});
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19,
  attribution: '&copy; OpenStreetMap contributors (nền bản đồ trực tuyến; tuyến vẽ từ PBF cục bộ)'}).addTo(map);
const groups = {ICD: L.layerGroup().addTo(map), PORT: L.layerGroup().addTo(map), FLAG: L.layerGroup().addTo(map), SNAP: L.layerGroup().addTo(map)};
const nodeLayer = L.layerGroup().addTo(map);
const nodeColor = t => t.startsWith('ICD') ? css('--icdnode') : t.startsWith('PORT') ? css('--portnode') : css('--kcn');
const bounds = L.latLngBounds([]);
for (const nd of DATA.nodes) {
  const ll = [parseFloat(nd.latitude), parseFloat(nd.longitude)]; bounds.extend(ll);
  const berth = nd.type === 'BERTH';
  const icon = L.divIcon({className: '', iconSize: [16, 16], iconAnchor: [8, 8],
    html: `<div class="mk" style="background:${nodeColor(nd.node_id)};border-radius:${berth ? '3px' : '50%'}"></div>`});
  L.marker(ll, {icon, title: nd.node_id}).bindPopup(`<b>${esc(nd.node_id)}</b> – ${esc(nd.name)}<table>
    <tr><td>Loại</td><td>${esc(nd.type)}</td></tr><tr><td>Tọa độ (gốc)</td><td>${esc(nd.latitude)}, ${esc(nd.longitude)}</td></tr>
    <tr><td>verification_status</td><td>${esc(nd.verification_status)}</td></tr><tr><td>identity_status</td><td>${esc(nd.identity_status)}</td></tr>
    <tr><td>Bằng chứng</td><td>${esc(nd.evidence_file)}</td></tr></table><div style="margin-top:4px;color:#666">${esc(nd.note)}</div>`).addTo(nodeLayer);
}
for (const [id, s] of Object.entries(DATA.snapped)) {
  L.circleMarker([s.lat, s.lon], {radius: 4, color: '#555', weight: 1, fillColor: '#999', fillOpacity: 1})
    .bindTooltip(`${id} → node graph ${s.osm_node}<br>snap ${s.snap_distance_m} m (không cộng vào km)<br>SCC lớn nhất: ${s.in_largest_scc ? 'có' : 'KHÔNG'}`)
    .addTo(groups.SNAP);
}
const lines = {}; let selected = null;
function detail(r) {
  if (r.geometry_status !== 'OSM_EDGES') return `<b>${esc(r.route_id)}</b><p style="color:var(--flag)">⚠ Không có geometry OSM: ${esc(r.geometry_error || r.error || 'MISSING')}. Không vẽ đường thay thế.</p>`;
  const cls = Object.entries(r.road_classes_km).map(([k, v]) => `${esc(k)}: ${v.toFixed(2)} km`).join('<br>');
  const flagged = r.segments.filter(s => s.flag).map(s => `${s.flag === 'ACCESS_NO' ? '<b>access=no</b>' : 'tag xe tải'} · way ${esc(JSON.stringify(s.osmid))} · ${esc(s.hw)}${s.name ? ' “' + esc(s.name) + '”' : ''} · ${s.len_m} m · ${esc(Object.entries(s.tags).map(([k, v]) => k + '=' + v).join(', '))}`);
  return `<b>${esc(r.route_id)}</b><table>
  <tr><td>origin_id → dest_id</td><td>${esc(r.origin_id)} → ${esc(r.dest_id)}</td></tr>
  <tr><td>distance_km</td><td><b>${Number(r.distance_km).toFixed(3)}</b> (vẽ: ${r.drawn_length_km.toFixed(3)}; lệch ${r.length_diff_m} m)</td></tr>
  <tr><td>duration_h</td><td>${nul(r.duration_h)}</td></tr>
  <tr><td>calculation_status</td><td>${esc(r.calculation_status)}</td></tr>
  <tr><td>verification_status</td><td>${esc(r.verification_status)}</td></tr>
  <tr><td>truck_access_status</td><td>${esc(r.truck_access_status)}</td></tr>
  <tr><td>Phương pháp</td><td>${esc(r.method)}</td></tr>
  <tr><td>Nguồn OSM</td><td>${esc(r.source_url)} · accessed_at ${esc(r.accessed_at)}</td></tr>
  <tr><td>Snap đầu / cuối</td><td>${r.origin_snap.snap_distance_m.toFixed(1)} m / ${r.dest_snap.snap_distance_m.toFixed(1)} m (${esc(r.origin_snap.status)} / ${esc(r.dest_snap.status)})</td></tr>
  <tr><td>Lớp đường</td><td>${cls}</td></tr>
  <tr><td>Đường nhỏ (residential/service/unclassified)</td><td>${r.low_class_km.toFixed(2)} km</td></tr>
  <tr><td>Evidence</td><td>${esc(r.evidence_file)}</td></tr></table>
  ${flagged.length ? `<p style="color:var(--flag);margin:6px 0 2px"><b>Đoạn cần rà soát (${flagged.length}):</b></p><div style="max-height:160px;overflow:auto">${flagged.join('<br>')}</div>` : '<p>Không có tag hạn chế trong OSM trên tuyến (không có tag ≠ được phép).</p>'}`;
}
function select(id, zoom) {
  if (selected && lines[selected]) lines[selected].setStyle({weight: 4, opacity: .75});
  document.querySelectorAll('tr.r').forEach(tr => tr.classList.toggle('sel', tr.dataset.id === id));
  selected = id; const r = DATA.routes.find(x => x.route_id === id);
  document.getElementById('info').innerHTML = detail(r);
  if (lines[id]) { lines[id].setStyle({weight: 8, opacity: 1}).bringToFront(); if (zoom) map.fitBounds(lines[id].getBounds(), {padding: [30, 30]}); }
}
const rows = document.getElementById('rows');
for (const r of DATA.routes) {
  const color = r.group === 'ICD' ? css('--icd') : css('--port');
  if (r.geometry_status === 'OSM_EDGES') {
    const latlngs = r.segments.map(s => s.c);
    const pl = L.polyline(latlngs, {color, weight: 4, opacity: .75}).addTo(groups[r.group]);
    pl.bindPopup(() => detail(r), {maxWidth: 420}); pl.on('click', () => select(r.route_id, false));
    pl.bindTooltip(`${r.route_id} · ${Number(r.distance_km).toFixed(1)} km`, {sticky: true});
    lines[r.route_id] = pl; latlngs.flat().forEach(p => bounds.extend(p));
    for (const s of r.segments.filter(s => s.flag))
      L.polyline(s.c, {color: css('--flag'), weight: 9, opacity: .55, dashArray: s.flag === 'ACCESS_NO' ? null : '6 6'})
        .bindTooltip(`${s.flag === 'ACCESS_NO' ? 'access=no' : 'tag xe tải'} · ${r.route_id} · way ${JSON.stringify(s.osmid)}`).addTo(groups.FLAG);
  }
  const nAccess = r.segments.filter(s => s.flag === 'ACCESS_NO').length, nTruck = r.segments.filter(s => s.flag === 'TRUCK_TAG').length;
  const tr = document.createElement('tr'); tr.className = 'r'; tr.dataset.id = r.route_id;
  tr.innerHTML = `<td><span class="sw" style="background:${color}"></span>${esc(r.route_id.replace('ROAD_', ''))}</td>
    <td class="num">${r.distance_km ? Number(r.distance_km).toFixed(3) : 'NULL'}</td>
    <td>${r.geometry_status !== 'OSM_EDGES' ? '<span class="badge">no geometry</span>' : ''}${nAccess ? '<span class="badge">access=no</span>' : ''}${nTruck ? `<span class="badge" style="background:#b26a00">${nTruck} tag</span>` : ''}</td>`;
  tr.onclick = () => select(r.route_id, true); rows.appendChild(tr);
}
for (const [k, el] of [['ICD', 'tICD'], ['PORT', 'tPORT'], ['FLAG', 'tFLAG'], ['SNAP', 'tSNAP']])
  document.getElementById(el).onchange = e => e.target.checked ? groups[k].addTo(map) : map.removeLayer(groups[k]);
map.fitBounds(bounds, {padding: [20, 20]});
const g = DATA.graph;
document.getElementById('src').innerHTML = `${esc(g.source)} · dữ liệu OSM ${esc(g.osm_timestamp)}<br>PBF SHA256 ${esc(g.pbf_sha256.slice(0, 16))}…<br>graph SHA256 ${esc(g.graph_sha256.slice(0, 16))}…<br>accessed_at ${esc(g.accessed_at)} (${esc(g.accessed_at_basis)})`;
if (DATA.problems.length) document.getElementById('problems').innerHTML = '<h2>Vấn đề</h2>' + DATA.problems.map(esc).join('<br>');
</script>
</body>
</html>
'''

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='validate an existing map HTML only')
    args = parser.parse_args()
    check() if args.check else build()
