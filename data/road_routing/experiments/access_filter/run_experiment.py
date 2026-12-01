"""Offline, reproducible sensitivity experiment. Never edits source inputs."""
import ast
import csv
import hashlib
import json
import math
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
import xml.etree.ElementTree as ET

import networkx as nx

ROOT = Path(__file__).resolve().parents[4]
OUT = Path(__file__).resolve().parent
GRAPH = ROOT / 'data/road_routing/evidence/road.graphml'
NS = '{http://graphml.graphdrawing.org/xmlns}'
ET.register_namespace('', NS[1:-1])

def read(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))

def write(name, rows, fields=None):
    rows = list(rows)
    with (OUT / name).open('w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=fields or list(rows[0]))
        w.writeheader()
        w.writerows(rows)

def sha(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b''):
            h.update(chunk)
    return h.hexdigest()

def values(v):
    if v is None:
        return []
    try:
        obj = ast.literal_eval(v)
    except (ValueError, SyntaxError):
        obj = v
    return [str(x).strip().lower() for x in (obj if isinstance(obj, list) else [obj])]

def reasons(d):
    result = []
    for tag, forbidden in [('access', {'no', 'private'}), ('vehicle', {'no', 'private'}),
                           ('motor_vehicle', {'no', 'private'}), ('hgv', {'no', 'private'})]:
        for v in values(d.get(tag)):
            if v in forbidden:
                result.append(f'{tag}={v}')
    return result

def exception_candidate(d):
    # Sensitivity only: specific explicit permission overrides general prohibition.
    # Aggregated/list-valued tags cannot establish segment-level precedence.
    for tag in ['hgv', 'motor_vehicle', 'vehicle', 'access']:
        v = values(d.get(tag))
        if len(v) > 1:
            return False
        if v:
            return v[0] in {'yes', 'designated', 'permissive'}
    return False

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    protected = [GRAPH, *sorted((ROOT / 'data/processed').glob('*.csv')),
                 ROOT / 'data/processed/locations_normalization_manifest.json']
    before = {str(p.relative_to(ROOT)): sha(p) for p in protected if p.exists()}
    routes = read(ROOT / 'data/processed/routes.csv')
    snaps = read(ROOT / 'data/processed/road_endpoint_connectivity.csv')
    assert len(routes) == 16 and len({r['route_id'] for r in routes}) == 16
    smap = {r['node_id']: r for r in snaps}
    keys, inventory = {}, Counter()
    g = nx.MultiDiGraph()
    removed, review, excluded, conditional_edges = [], [], set(), set()
    tagkeys = set()
    print('Streaming graph...', flush=True)
    context = ET.iterparse(GRAPH, events=('start', 'end'))
    _, root = next(context)
    graph_element = None
    for event, e in context:
        if event == 'start' and e.tag == NS + 'graph':
            graph_element = e
        if event != 'end':
            continue
        if e.tag == NS + 'key':
            keys[e.attrib['id']] = e.attrib['attr.name']
            if e.attrib.get('for') == 'edge':
                tagkeys.add(e.attrib['attr.name'])
        elif e.tag in {NS + 'node', NS + 'edge'}:
            d = {keys[x.attrib['key']]: x.text or '' for x in e.findall(NS + 'data')}
            if e.tag == NS + 'node':
                g.add_node(e.attrib['id'], x=float(d['x']), y=float(d['y']))
            else:
                u, v, k = e.attrib['source'], e.attrib['target'], e.attrib.get('id', '0')
                length = float(d['length'])
                assert math.isfinite(length) and length >= 0
                relevant = {t: val for t, val in d.items() if any(
                    t == p or t.startswith(p + ':') for p in
                    ['access', 'vehicle', 'motor_vehicle', 'hgv', 'goods', 'except',
                     'maxweight', 'maxheight', 'maxwidth', 'maxlength', 'maxaxleload'])}
                for t, val in relevant.items():
                    inventory[(t, val)] += 1
                rs = reasons(d)
                ident = (u, v, k)
                conditional = any('conditional' in t for t in relevant)
                if conditional:
                    conditional_edges.add(ident)
                row = dict(u=u, v=v, key=k, osmid=d.get('osmid', ''), length_m=length,
                           tags=json.dumps(relevant, ensure_ascii=False),
                           reason='; '.join(rs), exception_candidate=exception_candidate(d))
                if rs:
                    removed.append(row)
                    excluded.add(ident)
                if relevant:
                    review.append(row)
                g.add_edge(u, v, key=k, length=length, osmid=d.get('osmid', ''))
            graph_element.remove(e)
            e.clear()
    print(f'Loaded {len(g)} nodes, {g.number_of_edges()} edges', flush=True)
    write('removed_edges.csv', removed)
    write('tag_review.csv', review)
    write('tag_inventory.csv', [dict(tag=t, value=v, directed_edges=n)
                               for (t, v), n in sorted(inventory.items())])
    allowed_exceptions = {(r['u'], r['v'], r['key']) for r in removed if r['exception_candidate']}
    scenarios = {'baseline': set(), 'strict': excluded,
                 'specific_permission_sensitivity': excluded - allowed_exceptions,
                 'conditional_closed_sensitivity': excluded | conditional_edges}
    results, paths, connectivity = [], {}, []
    for scenario, blocked in scenarios.items():
        view = nx.subgraph_view(g, filter_edge=lambda u, v, k: (u, v, k) not in blocked)
        cache = {}
        for dest in dict.fromkeys(r['dest_id'] for r in routes):
            target = smap[dest]['osm_node']
            cache[dest] = nx.dijkstra_predecessor_and_distance(view.reverse(copy=False), target, weight='length')
        print(f'{scenario}: Dijkstra complete', flush=True)
        for r in routes:
            a, b = smap[r['origin_id']]['osm_node'], smap[r['dest_id']]['osm_node']
            row = dict(scenario=scenario, route_id=r['route_id'], origin_id=r['origin_id'],
                       dest_id=r['dest_id'], origin_osm=a, dest_osm=b,
                       official_km=r['distance_km'], experiment_km='', delta_km='',
                       delta_percent='', status='UNROUTABLE', baseline_match='')
            try:
                pred, distances = cache[r['dest_id']]
                if a not in distances:
                    raise nx.NetworkXNoPath
                dist, path = distances[a], [a]
                while path[-1] != b:
                    candidates = pred[path[-1]]
                    # Lengths in this graph are positive; predecessor distance decreases.
                    nxt = min(candidates, key=lambda n: (distances[n], n))
                    assert nxt not in path, 'Unexpected zero-length predecessor cycle'
                    path.append(nxt)
                edges = []
                for u, v in zip(path, path[1:]):
                    k = min(view[u][v], key=lambda key: (view[u][v][key]['length'], str(key)))
                    assert g.has_edge(u, v, k) and (u, v, k) not in blocked
                    edges.append(dict(u=u, v=v, key=k, **g[u][v][k]))
                assert abs(sum(e['length'] for e in edges) - dist) < 1e-6
                delta = dist / 1000 - float(r['distance_km'])
                row.update(experiment_km=f'{dist / 1000:.9f}', delta_km=f'{delta:.9f}',
                           delta_percent=f'{100 * delta / float(r["distance_km"]):.6f}',
                           status='SUCCESS', baseline_match=abs(delta) < 1e-6 if scenario == 'baseline' else '')
                paths[f'{scenario}/{r["route_id"]}'] = edges
            except nx.NetworkXNoPath:
                paths[f'{scenario}/{r["route_id"]}'] = []
            results.append(row)
        weak = {n: i for i, component in enumerate(nx.weakly_connected_components(view)) for n in component}
        strong = {n: i for i, component in enumerate(nx.strongly_connected_components(view)) for n in component}
        for r in snaps:
            n = r['osm_node']
            connectivity.append(dict(scenario=scenario, **r, node_exists=n in view,
                                     in_degree=view.in_degree(n), out_degree=view.out_degree(n),
                                     weak_component=weak[n], strong_component=strong[n]))
        print(f'{scenario}: done', flush=True)
    write('comparison.csv', results)
    write('endpoint_connectivity.csv', connectivity)
    (OUT / 'paths.json').write_text(json.dumps(paths, ensure_ascii=False), encoding='utf-8')
    # Save strict graph with original attributes/geometries; only remove selected edges.
    print('Writing strict graph...', flush=True)
    with (OUT / 'strict.graphml').open('wb') as f:
        f.write(b'<?xml version="1.0" encoding="utf-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n')
        context = ET.iterparse(GRAPH, events=('start', 'end'))
        _, root = next(context)
        for event, e in context:
            if event == 'start' and e.tag == NS + 'graph':
                f.write(b'<graph edgedefault="directed">\n')
                graph_element = e
            if event != 'end':
                continue
            if e.tag == NS + 'key':
                f.write(ET.tostring(e, encoding='utf-8'))
            elif e.tag in {NS + 'node', NS + 'edge'} or (e.tag == NS + 'data' and e in graph_element):
                ident = (e.attrib.get('source'), e.attrib.get('target'), e.attrib.get('id', '0'))
                if e.tag != NS + 'edge' or ident not in excluded:
                    f.write(ET.tostring(e, encoding='utf-8'))
                graph_element.remove(e)
                e.clear()
        f.write(b'</graph></graphml>')
    after = {p: sha(ROOT / p) for p in before}
    assert before == after, 'Source input changed during experiment'
    summary = dict(created_at=datetime.now(timezone.utc).isoformat(), input_sha256=before,
                   source_unchanged=before == after, nodes=len(g), edges=g.number_of_edges(),
                   removed_directed_edges=len(excluded), conditional_directed_edges=len(conditional_edges),
                   exception_candidates=len(allowed_exceptions), retained_edge_keys=sorted(tagkeys),
                   baseline_matches=all(r['baseline_match'] for r in results if r['scenario'] == 'baseline'),
                   strict_sha256=sha(OUT / 'strict.graphml'),
                   missing_route_evidence=[r['evidence_file'] for r in routes if not (ROOT / r['evidence_file']).exists()])
    (OUT / 'manifest.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding='utf-8')
    write('source_registry.csv', [dict(source_id='ROAD_ACCESS_EXPERIMENT', status='estimated',
          source_type='derived', source_url='https://download.BBBike.org',
          accessed_at=summary['created_at'], quote=json.dumps(summary, ensure_ascii=False),
          evidence_file=str((OUT / 'manifest.json').relative_to(ROOT)),
          note='Offline derived run; accessed_at is local read time, not a new OSM download. Per-route numbers: comparison.csv; source hash recorded in manifest.')])
    print(json.dumps({k: v for k, v in summary.items() if k != 'input_sha256'}, ensure_ascii=False), flush=True)

if __name__ == '__main__':
    main()
