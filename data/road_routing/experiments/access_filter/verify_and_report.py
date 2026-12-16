"""Verify serialized graph, fixed snaps, and produce review report from actual results."""
import csv
import hashlib
import json
import math
from pathlib import Path
import xml.etree.ElementTree as ET

from run_experiment import ROOT, OUT, GRAPH, NS, read, write, sha

def records(path, excluded=()):
    digest, counts, coords = hashlib.sha256(), {'nodes': 0, 'edges': 0}, {}
    keys = {}
    context = ET.iterparse(path, events=('start', 'end'))
    next(context)
    parent = None
    for event, e in context:
        if event == 'start' and e.tag == NS + 'graph':
            parent = e
        if event != 'end':
            continue
        if e.tag == NS + 'key':
            keys[e.attrib['id']] = e.attrib['attr.name']
        elif e.tag in {NS + 'node', NS + 'edge'}:
            d = {keys[x.attrib['key']]: x.text or '' for x in e.findall(NS + 'data')}
            ident = (e.attrib.get('source'), e.attrib.get('target'), e.attrib.get('id', '0'))
            if e.tag == NS + 'node' or ident not in excluded:
                digest.update(json.dumps([e.tag, sorted(e.attrib.items()), sorted(d.items())], ensure_ascii=False).encode())
                counts['nodes' if e.tag == NS + 'node' else 'edges'] += 1
            if e.tag == NS + 'node':
                coords[e.attrib['id']] = (float(d['y']), float(d['x']))
            parent.remove(e)
            e.clear()
    return digest.hexdigest(), counts, coords

def main():
    manifest = json.loads((OUT / 'manifest.json').read_text(encoding='utf-8'))
    removed = read(OUT / 'removed_edges.csv')
    excluded = {(r['u'], r['v'], r['key']) for r in removed}
    a, counts, coords = records(GRAPH, excluded)
    b, actual_counts, _ = records(OUT / 'strict.graphml')
    assert a == b and counts == actual_counts
    assert sha(GRAPH) == manifest['input_sha256'][str(GRAPH.relative_to(ROOT))]
    import numpy as np
    ids = list(coords)
    arr = np.radians(np.array([coords[n] for n in ids]))
    candidates = {r['node_id']: r for r in read(ROOT / 'data/processed/nodes_candidates.csv')}
    candidates.update({r['node_id']: r for r in read(ROOT / 'data/processed/logistics_node_details.csv')})
    snaps = []
    for r in read(ROOT / 'data/processed/road_endpoint_connectivity.csv'):
        point = candidates[r['node_id']]
        lat, lon = math.radians(float(point['latitude'])), math.radians(float(point['longitude']))
        hav = np.sin((arr[:, 0] - lat) / 2) ** 2 + np.cos(lat) * np.cos(arr[:, 0]) * np.sin((arr[:, 1] - lon) / 2) ** 2
        distances = 6371009 * 2 * np.arcsin(np.sqrt(np.clip(hav, 0, 1)))
        index = int(np.argmin(distances))
        current = ids.index(r['osm_node'])
        snaps.append(dict(**r, recomputed_distance_m=float(distances[current]),
                          nearest_existing_osm=ids[index], nearest_distance_m=float(distances[index]),
                          nearest_matches=ids[index] == r['osm_node'],
                          recorded_distance_error_m=float(distances[current]) - float(r['snap_distance_m'])))
    write('snap_audit.csv', snaps)
    comparison = read(OUT / 'comparison.csv')
    paths = json.loads((OUT / 'paths.json').read_text(encoding='utf-8'))
    impacted = []
    for r in comparison:
        if r['scenario'] != 'baseline':
            continue
        bad = [e for e in paths['baseline/' + r['route_id']] if (e['u'], e['v'], e['key']) in excluded]
        impacted.append(dict(route_id=r['route_id'], removed_edges_on_recomputed_baseline=len(bad),
                             osmids=json.dumps([e['osmid'] for e in bad])))
    write('baseline_restricted_edges.csv', impacted)
    verification = dict(serialized_graph_equals_original_minus_excluded=a == b,
                        graph_record_digest=a, graph_counts=counts,
                        original_inputs_still_unchanged=all(sha(ROOT / p) == h for p, h in manifest['input_sha256'].items()),
                        all_fixed_snaps_are_nearest=all(r['nearest_matches'] for r in snaps),
                        all_baselines_match=manifest['baseline_matches'])
    (OUT / 'verification.json').write_text(json.dumps(verification, indent=2), encoding='utf-8')
    strict = [r for r in comparison if r['scenario'] == 'strict']
    lines = ['# Thử nghiệm lọc hạn chế đường bộ — TV2', '',
             'Kết quả ngoại tuyến, chưa xác minh phù hợp xe container. Không commit/push.', '',
             '## Phạm vi và chính sách', '',
             '- Đọc AGENTS.md và .claude/rules/data.md từ stash@{0} vì bản main không có hai file này; không restore stash.',
             '- Giữ nguyên hướng cạnh, cạnh song song, độ dài, tọa độ và đúng OSM node đã snap; không thêm cạnh, không re-snap.',
             '- strict: loại cạnh nếu bất kỳ access/vehicle/motor_vehicle/hgv có giá trị no hoặc private. List tag sau simplification: một phần tử cấm cũng đủ loại toàn cạnh; có thể loại quá mức.',
             '- specific_permission_sensitivity: cho phép lại cạnh bị loại nếu tag cụ thể nhất trong hgv → motor_vehicle → vehicle → access là yes/designated/permissive. Không áp dụng nếu gặp list nhiều phần tử. Đây là giả định thử độ nhạy, không phải quyết định quyền đi hợp pháp.',
             '- conditional_closed_sensitivity: strict cộng đóng mọi cạnh có conditional. Không có lịch khởi hành, tải trọng hay quyền giao nhận nên không suy đoán điều kiện đúng/sai.',
             '- destination/delivery/customers/permit/agricultural/forestry và tag kích thước/tải trọng được liệt kê để duyệt; strict giữ các giá trị này để cô lập tác động bộ lọc no/private, không tự coi là quyền container. Không có dữ liệu phương tiện để đánh giá giới hạn hình học.',
             '- Tag vắng trong GraphML chỉ có nghĩa không được lưu; không chứng minh tag đó vắng trong OSM gốc. Không có PBF gốc tại workspace để phục hồi tag/quan hệ turn restriction.', '',
             '## Kết quả từng OD (km)', '',
             '| Tuyến | Trước (routes.csv) | strict | Chênh km | Chênh % | Kết quả |',
             '|---|---:|---:|---:|---:|---|']
    for r in strict:
        lines.append(f'| {r["route_id"]} | {float(r["official_km"]):.6f} | {r["experiment_km"] or "—"} | {r["delta_km"] or "—"} | {r["delta_percent"] or "—"} | {r["status"]} |')
    lines += ['', '## Tổng hợp thực chạy', '',
              f'- Graph gốc: {manifest["nodes"]} node, {manifest["edges"]} cạnh có hướng; strict loại {manifest["removed_directed_edges"]} cạnh. Số này không phải số OSM way duy nhất.',
              f'- Baseline Dijkstra tái lập đúng khoảng cách cả 16 tuyến trong sai số 0.000001 km: {manifest["baseline_matches"]}. JSON đường gốc không có nên không khẳng định trùng chuỗi cạnh khi có nghiệm đồng hạng.',
              f'- Cạnh ứng viên ngoại lệ quyền cụ thể: {manifest["exception_candidates"]}; cạnh chứa conditional: {manifest["conditional_directed_edges"]}.', '',
              '| Kịch bản | SUCCESS | UNROUTABLE | Tuyến đổi khoảng cách |', '|---|---:|---:|---:|']
    for scenario in dict.fromkeys(r['scenario'] for r in comparison):
        rs = [r for r in comparison if r['scenario'] == scenario]
        lines.append(f'| {scenario} | {sum(r["status"] == "SUCCESS" for r in rs)} | {sum(r["status"] == "UNROUTABLE" for r in rs)} | {sum(r["status"] == "SUCCESS" and abs(float(r["delta_km"])) > 1e-6 for r in rs)} |')
    lines += ['', '### Ảnh hưởng ngoại lệ so với strict', '',
              'Kịch bản quyền cụ thể giữ lại các cạnh ứng viên; đối chiếu chi tiết trong comparison.csv. Bảng dưới chỉ liệt kê OD đổi khoảng cách/trạng thái so với strict.', '',
              '| Kịch bản | Tuyến | strict km/trạng thái | Kịch bản km/trạng thái |', '|---|---|---|---|']
    differences = 0
    strict_by_id = {r['route_id']: r for r in strict}
    for r in comparison:
        if r['scenario'] not in {'specific_permission_sensitivity', 'conditional_closed_sensitivity'}:
            continue
        base = strict_by_id[r['route_id']]
        if r['status'] != base['status'] or r['experiment_km'] != base['experiment_km']:
            differences += 1
            lines.append(f'| {r["scenario"]} | {r["route_id"]} | {base["experiment_km"] or base["status"]} | {r["experiment_km"] or r["status"]} |')
    if not differences:
        lines.append('| Cả hai kịch bản | Không OD nào đổi khoảng cách/trạng thái so với strict | — | — |')
    lines += ['', '## Snapping và connectivity', '',
              '- snap_audit.csv kiểm tra lại nearest node bằng haversine (bán kính 6371009 m, giả định tính toán); không đổi tọa độ nguồn. Chỉ kiểm tra 10 endpoint có trong 16 OD; hai điểm bến còn lại không phải endpoint đường bộ.',
              '- endpoint_connectivity.csv ghi in/out degree và thành phần liên thông yếu/mạnh trước/sau. ID component chỉ có nghĩa trong từng kịch bản. Khả năng đi theo chiều OD được kiểm tra bằng Dijkstra, không suy ra từ liên thông yếu.',
              f'- Toàn bộ snap cố định trùng nearest node: {verification["all_fixed_snaps_are_nearest"]}. Khoảng snap lớn vẫn cần duyệt cổng thực tế, barrier và đường vào; nearest không chứng minh quyền vào.', '',
              f'- Snap tính lại nằm trong khoảng {min(r["recomputed_distance_m"] for r in snaps):.3f}–{max(r["recomputed_distance_m"] for r in snaps):.3f} m; chênh với khoảng snap đã lưu tối đa {max(abs(r["recorded_distance_error_m"]) for r in snaps):.3f} m. Không sửa bảng snap gốc.', '',
              '## Bằng chứng và giới hạn cần duyệt', '',
              '- removed_edges.csv: từng cạnh (u,v,key), OSM way ID hoặc danh sách ID, tag và lý do loại. tag_review.csv/tag_inventory.csv bao gồm ngoại lệ, conditional và giới hạn phương tiện được lưu.',
              '- comparison.csv có đủ cả bốn kịch bản; paths.json lưu từng cạnh sử dụng, chỉ thuộc graph gốc và không bị chặn trong kịch bản tương ứng. baseline_restricted_edges.csv chỉ ra cạnh cấm trên baseline tái tính.',
              '- strict.graphml giữ toàn bộ node/thuộc tính/cạnh gốc ngoại trừ tập cạnh bị loại; verification.json đối chiếu digest từng record với graph gốc sau khi trừ đúng tập loại.',
              '- manifest.json ghi hash nguồn trước/sau; graph, routes.csv và mọi CSV processed hiện có được đối chiếu không đổi, bao gồm tọa độ và verification status.',
              '- Thiếu toàn bộ 16 JSON route evidence được routes.csv tham chiếu; chỉ có GraphML để tái lập. nodes.csv chính thức hiện chỉ có header; nodes_candidates.csv và logistics_node_details.csv dùng cho audit snap, không nâng trạng thái.',
              '- Chưa biết tag vehicle/access conditional/except không xuất hiện là do OSM thiếu hay pipeline bỏ tag; cần PBF và cấu hình useful_tags_way gốc. Cần duyệt thời gian cấm, destination/delivery, quyền vào khu tư nhân, tải trọng/kích thước, rào/cổng, hạn chế rẽ.',
              '- Không sửa data/source_registry.csv vì file không tồn tại trên main; nguồn phái sinh được ghi trong source_registry.csv riêng của thử nghiệm. Việc đăng ký vào registry chuẩn là TODO trước khi nhập kết quả vào dữ liệu chính thức.', '',
              '## Kiểm tra dữ liệu theo /check-data', '',
              '| Mục | Kết quả | Bằng chứng |', '|---|---|---|',
              '| A: cấu trúc dữ liệu chuẩn | FAIL hiện trạng | Thiếu data/param_catalog.csv, data/source_registry.csv, data/raw/nodes.csv, data/raw/routes.csv |',
              '| B: tham chiếu OD chuẩn | FAIL hiện trạng | nodes.csv không có dòng; 10 endpoint của thử nghiệm có trong bảng snap và graph |',
              '| B: tọa độ | Kiểm tra trong snap_audit.csv | Không sửa tọa độ; chưa xác minh cổng thực |',
              '| C: bằng chứng route | FAIL hiện trạng | Thiếu 16 JSON gốc; danh sách tại manifest.json |',
              '| C: nguồn phái sinh | WARN | Registry riêng có quote kết quả thực chạy; chưa tích hợp registry chuẩn |',
              '| D: độ phủ P0 | TODO | Thiếu param_catalog/source_registry chuẩn trên nhánh hiện tại |',
              '| Bất biến đầu vào | ' + ('PASS' if verification['original_inputs_still_unchanged'] else 'FAIL') + ' | SHA-256 trước/sau trong manifest.json |',
              '| Graph thử nghiệm | PASS | Đã đọc lại XML xuất, so digest node/edge/thuộc tính và số lượng |', '',
              'Chưa đủ điều kiện kết luận Gate W1/merge dữ liệu. Không tuyến nào được nâng thành VERIFIED.', '',
              'Chạy lại: `python data/road_routing/experiments/access_filter/run_experiment.py` rồi `python data/road_routing/experiments/access_filter/verify_and_report.py`.']
    (OUT / 'report.md').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    # Each numeric output row has its verbatim evidence registered locally.
    registry, evidence_lines = [], []
    for name in ['comparison.csv', 'removed_edges.csv', 'tag_inventory.csv', 'snap_audit.csv', 'endpoint_connectivity.csv', 'baseline_restricted_edges.csv']:
        for i, row in enumerate(read(OUT / name), 1):
            evidence_lines.append(json.dumps(row, ensure_ascii=False))
            registry.append(dict(source_id=f'{name}:{i}', status='estimated', source_type='derived',
                                 source_url='https://download.BBBike.org', accessed_at=manifest['created_at'],
                                 quote=evidence_lines[-1], evidence_file=str((OUT / 'derived_evidence.jsonl').relative_to(ROOT)),
                                 note=f'Local derived result from {name}; input graph SHA-256 in manifest; not new download or official verification.'))
    for name in ['manifest.json', 'verification.json']:
        quote = json.dumps(json.loads((OUT / name).read_text(encoding='utf-8')), ensure_ascii=False)
        evidence_lines.append(quote)
        registry.append(dict(source_id=name, status='estimated', source_type='derived',
                             source_url='https://download.BBBike.org', accessed_at=manifest['created_at'],
                             quote=quote, evidence_file=str((OUT / 'derived_evidence.jsonl').relative_to(ROOT)),
                             note='Locally computed manifest/verification; not official data.'))
    (OUT / 'derived_evidence.jsonl').write_text('\n'.join(evidence_lines) + '\n', encoding='utf-8')
    write('source_registry.csv', registry)
    print(json.dumps(verification, indent=2))

if __name__ == '__main__':
    main()
