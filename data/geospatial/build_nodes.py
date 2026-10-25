"""Offline build: separate PENDING geospatial candidates from official nodes.
Requires saved fetch_manifest.json; never mutates crawler/locations inputs.
"""
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent
sys.path.insert(0, str(BASE.parent))
import normalize_locations as n

COLS = ('node_id', 'name', 'type', 'latitude', 'longitude', 'coordinate_type',
        'source_url', 'accessed_at', 'verification_status', 'osm_url', 'evidence_file',
        'identity_status', 'barge_status', 'route_status', 'note')
ALIASES = {
    'KCN001': {'kcn que vo', 'kcn que vo i', 'que vo industrial park', 'que vo i industrial park'},
    'KCN002': {'kcn que vo ii', 'kcn que vo 2', 'que vo ii industrial park', 'que vo 2 industrial park'},
    'KCN003': {'kcn que vo iii', 'kcn que vo 3', 'que vo iii industrial park'},
    'KCN004': {'kcn yen phong', 'kcn yen phong i', 'yen phong industrial park'},
    'KCN005': {'kcn yen phong ii', 'kcn yen phong 2', 'yen phong ii industrial park'},
    'KCN006': {'kcn tien son', 'tien son industrial park'},
    'KCN007': {'kcn dai dong hoan son', 'dai dong hoan son industrial park'},
    'KCN008': {'kcn nam son hap linh', 'nam son hap linh industrial park'},
    'ICD001': {'icd tan cang que vo', 'tan cang que vo', 'tan cang que vo icd'},
    'TER001': {'hict', 'tan cang hict', 'hai phong international container terminal'},
    'TER002': {'htit', 'haiphong port til international terminal', 'cang quoc te til cang hai phong'},
    'TER003': {'vip green port', 'cang vip green', 'cang xanh vip'},
    'TER004': {'tan cang 128', 'cang tan cang 128'},
    'TER005': {'tan cang 189', 'cang tan cang 189'},
}


def classify(element):
    tags = element.get('tags', {})
    if element['type'] == 'node' and ('entrance' in tags or tags.get('barrier') == 'gate'):
        return 'GATE'
    if 'center' in element:
        return 'CENTROID'  # Overpass bbox center, NOT geometric centroid or access gate.
    return 'UNKNOWN'


def validate(rows, official=False):
    ids = [r['node_id'] for r in rows]
    if len(ids) != len(set(ids)):
        raise ValueError('Duplicate node IDs')
    for r in rows:
        if not re.fullmatch(r'(KCN\d{3}|ICD\d{3}(?:_GATE|_BERTH)?|PORT\d{3}_(?:GATE|BERTH)|BERTH\d{3}|TER\d{3})', r['node_id']):
            raise ValueError('Invalid node ID')
        if r['type'] not in ('KCN', 'ICD', 'BERTH', 'TERMINAL'):
            raise ValueError('Invalid node type')
        if r['coordinate_type'] not in ('GATE', 'CENTROID', 'UNKNOWN'):
            raise ValueError('Invalid coordinate type')
        if r['verification_status'] not in ('PENDING', 'VERIFIED'):
            raise ValueError('Invalid verification status')
        n.validate_coordinates(r['latitude'], r['longitude'])
        if official and (r['verification_status'] != 'VERIFIED' or not r['latitude'] or r['coordinate_type'] != 'GATE'):
            raise ValueError('Unverified/centroid points prohibited in official nodes')
        if r['latitude']:
            manual_pending = (r['identity_status'] == 'USER_PROVIDED' and r['verification_status'] == 'PENDING'
                              and (r['node_id'] in ('ICD001_GATE', 'ICD001_BERTH', 'PORT001_GATE', 'PORT001_BERTH') or re.fullmatch(r'KCN00[1-8]', r['node_id'])))
            if not manual_pending and (not n.url_valid(r['source_url']) or not r['accessed_at'] or not r['evidence_file']):
                raise ValueError('Coordinate missing provenance')
            if r['source_url'] and not n.url_valid(r['source_url']):
                raise ValueError('Invalid source URL')
            if r['accessed_at']:
                n.utc(r['accessed_at'])
            evidence = n.safe_evidence(r['evidence_file']).read_text(encoding='utf-8')
            if manual_pending and (r['coordinate_type'] != 'UNKNOWN' or not all(n.number_in_quote(r[f], evidence, vietnamese_grouping=False) for f in ('latitude', 'longitude'))):
                raise ValueError('Manual pending point must have UNKNOWN role and quoted coordinates')
        elif r['coordinate_type'] != 'UNKNOWN':
            raise ValueError('No coordinate must have UNKNOWN type')
        if official and (r['verification_status'] != 'VERIFIED' or not r['latitude'] or r['coordinate_type'] != 'GATE'):
            raise ValueError('Unverified/centroid points prohibited in official nodes')


def manual_logistics(existing_ids):
    path = n.COLLECTION / 'manual_logistics_nodes.csv'
    rows = n.read_csv(path) if path.exists() else []
    seen = set(existing_ids)
    expected = {'ICD001_GATE': 'ICD_GATE', 'ICD001_BERTH': 'BARGE_TERMINAL', 'PORT001_GATE': 'PORT_GATE', 'PORT001_BERTH': 'PORT_BERTH'}
    for row in rows:
        node = row['node_id']
        if node in seen or node not in expected:
            raise ValueError('Duplicate/unexpected logistics node ID')
        seen.add(node)
        facility = node.split('_')[0]
        parent = 'TER001' if facility == 'PORT001' else facility
        if row['facility_id'] != facility or parent not in existing_ids or row['node_type'] != expected[node]:
            raise ValueError('Facility/type mismatch')
        n.validate_coordinates(row['latitude'], row['longitude'])
        if not row['latitude'] or row['coordinate_crs'] != 'EPSG:4326':
            raise ValueError('Missing WGS84 coordinates')
        if row['verification_status'] != 'PENDING' or row['logistics_ready'] != 'false' or row['source_provider'] != 'user_provided':
            raise ValueError('Manual logistics nodes must remain PENDING and not ready')
        n.utc(row['recorded_at'])
        if row['accessed_at']:
            n.utc(row['accessed_at'])
        if row['source_url'] and not n.url_valid(row['source_url']):
            raise ValueError('Invalid source URL')
        evidence = n.text(n.safe_evidence(row['evidence_file']).read_text(encoding='utf-8'))
        if not row['quote'] or n.text(row['quote']) not in evidence or not all(n.number_in_quote(row[f], row['quote'], vietnamese_grouping=False) for f in ('latitude', 'longitude')):
            raise ValueError('Logistics coordinate quote mismatch')
    return rows


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--check', action='store_true')
    args = p.parse_args()
    protected = n.inventory()
    location_path = n.PROCESSED / 'locations.csv'
    location_hash = hashlib.sha256(location_path.read_bytes()).hexdigest()
    manifest = json.loads((BASE / 'fetch_manifest.json').read_text(encoding='utf-8'))
    successful = {}
    for req in manifest['requests']:
        path = n.safe_evidence(req['evidence_file'])
        if hashlib.sha256(path.read_bytes()).hexdigest() != req['sha256']:
            raise ValueError('Geospatial evidence hash mismatch')
        if req['kind'] == 'source' and req['http_status'] == 200:
            successful[req['url']] = req

    def source(fragment):
        return next(r for u, r in successful.items() if fragment in u)

    def passage(req, contains):
        soup = n.BeautifulSoup(n.safe_evidence(req['evidence_file']).read_text(encoding='utf-8'), 'html.parser')
        for p in soup.select('p, li, h2, span'):
            value = n.text(p.get_text(' ', strip=True))
            if contains in value:
                return value
        raise ValueError('Source passage not found: ' + contains)

    icd = source('/cang-cong-ty/tan-cang-que-vo-icd')
    voyage = source('/chuyen-sa-lan-dau-tien')
    hict = source('/barging-transport')
    hict_old = source('/hict-the-first')
    htit = source('/chinh-thuc-cong-bo')
    rows = []
    for location in n.read_csv(location_path):
        rows.append(dict(node_id=location['node_id'], name=location['name'], type='KCN', latitude='', longitude='',
            coordinate_type='UNKNOWN', source_url='', accessed_at='', verification_status='PENDING', osm_url='',
            evidence_file='', identity_status='SOURCE_MATCHED', barge_status='NOT_APPLICABLE',
            route_status='NOT_ASSESSED', note='Chưa có bằng chứng tọa độ/cổng; nguồn mô tả: ' + location['source_url']))
    facts = []
    definitions = [
        ('ICD001', 'ICD Tân Cảng - Quế Võ', 'ICD', icd, 'nằm trên hạ lưu sông Đuống', 'SOURCE_DOCUMENTED', 'Chưa đối chiếu địa danh Đức Long/Châu Phong; không đồng nhất ICD 20 ha trong bài KCN'),
        ('BERTH001', 'Bến thủy tại ICD Tân Cảng - Quế Võ (chưa định vị riêng)', 'BERTH', voyage, 'Sà lan Newport 18', 'HISTORICAL_CALL_DOCUMENTED', 'Nguồn chuyến hàng 31/08/2020; điểm bến chưa có tọa độ/ranh giới riêng; không dùng điểm ICD làm điểm bến'),
        ('TER001', 'Tân Cảng HICT - Lạch Huyện', 'TERMINAL', hict, 'HICT provides barging services', 'SOURCE_DOCUMENTED', 'Dịch vụ sà lan do đơn vị khai thác nêu; chưa xác nhận tuyến riêng ICD001→TER001'),
        ('TER002', 'Bến cảng số 4 và bến sà lan Lạch Huyện (khu bến 3–4)', 'TERMINAL', htit, 'Bến số 4 có chiều dài', 'SOURCE_DOCUMENTED_2025', 'Bài 2025 nêu bến sà lan; chưa xác nhận điều kiện tiếp nhận/lịch khai thác hiện tại'),
        ('TER003', 'VIP Green Port', 'TERMINAL', voyage, 'Sà lan Newport 18', 'HISTORICAL_CALL_DOCUMENTED', 'Chuyến sà lan 31/08/2020 VIP Green→ICD; không suy ra chiều xuất khẩu hoặc tuyến hiện tại'),
        ('TER004', 'Tân Cảng - 128 Hải Phòng', 'TERMINAL', hict_old, 'HICT is connected', 'PENDING', 'Nguồn HICT năm 2018 nêu mạng kết nối; chưa đủ xác nhận tiếp nhận sà lan tại terminal'),
        ('TER005', 'Tân Cảng - 189 Hải Phòng', 'TERMINAL', hict_old, 'HICT is connected', 'PENDING', 'Nguồn HICT năm 2018 nêu mạng kết nối; chưa đủ xác nhận tiếp nhận sà lan tại terminal'),
    ]
    for node, name, kind, req, fragment, barge_status, note in definitions:
        quote = passage(req, fragment)
        row = dict(node_id=node, name=name, type=kind, latitude='', longitude='', coordinate_type='UNKNOWN',
            source_url=req['url'], accessed_at=req['accessed_at'], verification_status='PENDING',
            osm_url='', evidence_file=req['evidence_file'], identity_status='SOURCE_DOCUMENTED',
            barge_status=barge_status, route_status='PENDING', note=note)
        rows.append(row)
        facts.append(dict(node_id=node, name=name, type=kind, source_url=req['url'], accessed_at=req['accessed_at'],
            quote=quote, evidence_file=req['evidence_file'], barge_status=barge_status,
            verification_status='PENDING', route_status='PENDING', note=note))

    osm_requests = [r for r in manifest['requests'] if r['kind'] == 'overpass' and r['http_status'] == 200]
    osm_candidates = []
    for req in osm_requests:
        data = json.loads(n.safe_evidence(req['evidence_file']).read_text(encoding='utf-8'))
        if data.get('remark'):
            continue
        for element in data.get('elements', []):
            tags = element.get('tags', {})
            names = [v for k, v in tags.items() if k in ('name', 'name:vi', 'name:en', 'alt_name', 'official_name')]
            matches = [node for node, aliases in ALIASES.items() if any(n.key(name) in aliases for name in names)]
            if not matches:
                continue
            point = element.get('center', element)
            if 'lat' not in point or 'lon' not in point:
                continue
            for node in matches:
                osm_candidates.append(dict(node_id=node, osm_type=element['type'], osm_id=str(element['id']),
                    osm_name=tags.get('name', ''), latitude=str(point['lat']), longitude=str(point['lon']),
                    coordinate_type=classify(element), source_url=req['url'], accessed_at=req['accessed_at'],
                    osm_url=f"https://www.openstreetmap.org/{element['type']}/{element['id']}",
                    evidence_file=req['evidence_file'], verification_status='PENDING',
                    quote=json.dumps(element, ensure_ascii=False, sort_keys=True),
                    note='Overpass center là bounding-box center, không phải cổng; OSM gate chưa chứng minh xe container tiếp cận'))
    # A single unambiguous OSM match can populate staging, never the official dataset.
    for row in rows:
        options = [c for c in osm_candidates if c['node_id'] == row['node_id']]
        if len(options) == 1:
            candidate = options[0]
            for field in ('latitude', 'longitude', 'coordinate_type', 'source_url', 'accessed_at', 'osm_url', 'evidence_file'):
                row[field] = candidate[field]
            row['note'] += '; ' + candidate['note']
        elif len(options) > 1:
            row['note'] += '; Nhiều đối tượng OSM/phân khu: cần chọn thủ công'
    details = manual_logistics({r['node_id'] for r in rows})
    for detail in details:
        rows.append(dict(node_id=detail['node_id'], name=detail['name'],
            type={'ICD_GATE': 'ICD', 'BARGE_TERMINAL': 'BERTH', 'PORT_GATE': 'TERMINAL', 'PORT_BERTH': 'BERTH'}[detail['node_type']],
            latitude=detail['latitude'], longitude=detail['longitude'], coordinate_type='UNKNOWN',
            source_url=detail['source_url'], accessed_at=detail['accessed_at'], verification_status='PENDING',
            osm_url='', evidence_file=detail['evidence_file'], identity_status='USER_PROVIDED',
            barge_status='PENDING', route_status='PENDING',
            note=f"facility_id={detail['facility_id']}; node_type={detail['node_type']}; EPSG:4326; logistics_ready=false; user-selected point, not verified gate/berth; see logistics_node_details.csv"))
    official_path = n.PROCESSED / 'nodes.csv'
    official = n.read_csv(official_path) if official_path.exists() else []
    validate(rows)
    validate(official, official=True)

    # Focused MVP view, separate from historical facility/research staging.
    manual_kcn = {r['node_id']: r for r in n.read_csv(n.COLLECTION / 'manual_coordinates.csv')}
    mvp = []
    for location in n.read_csv(location_path):
        row = dict(next(r for r in rows if r['node_id'] == location['node_id']))
        evidence = manual_kcn[row['node_id']]
        row.update(latitude=location['latitude'], longitude=location['longitude'], coordinate_type='UNKNOWN',
            verification_status='PENDING', identity_status='USER_PROVIDED', source_url=evidence['source_url'],
            accessed_at=evidence['accessed_at'], evidence_file=evidence['evidence_file'],
            note='Coordinates manually selected by user; representative KCN point, gate accuracy pending verification; role=' + location['coordinate_role'] + '; logistics_ready=false')
        mvp.append(row)
    mvp.extend(dict(r) for r in rows if r['node_id'] in {d['node_id'] for d in details})
    if len(mvp) != 12 or not all(r['latitude'] and r['longitude'] for r in mvp):
        raise ValueError('MVP requires 12 complete candidate coordinate pairs')
    validate(mvp)

    registry = []
    catalog = []
    template = n.read_csv(n.DATA / 'source_registry.csv')[0]
    for detail in details:
        for field in ('latitude', 'longitude'):
            param_id = f"GEO.{detail['node_id']}.{field}"
            item = {k: '' for k in template}
            item.update(source_id=f"GEO_MANUAL_{detail['node_id']}_{field}", param_id=param_id,
                node_id=detail['node_id'], field=field, value=detail[field], unit='degree',
                source_url=detail['source_url'], accessed_at=detail['accessed_at'], quote=detail['quote'],
                evidence_file=detail['evidence_file'], source_type='derived', status='estimated', confidence_level='low',
                owner='TV2', note=f"PENDING; user-selected point; map URL/access time missing; facility_id={detail['facility_id']}; not verified logistics access")
            registry.append(item)
            catalog.append(dict(param_id=param_id, name=field, node_id=detail['node_id'], unit='degree', data_type='decimal', priority='P0', owner='TV2'))
    for fact in facts:
        param_id = 'GEO.' + fact['node_id'] + '.barge_evidence'
        item = {k: '' for k in template}
        item.update(source_id='GEO_SRC_' + fact['node_id'], param_id=param_id, node_id=fact['node_id'], field='barge_evidence',
            value=fact['barge_status'], unit='text', source_url=fact['source_url'], accessed_at=fact['accessed_at'],
            quote=fact['quote'], evidence_file=fact['evidence_file'], source_type='company_web', status='estimated',
            published_at='2020-08-31' if fact['source_url'] == voyage['url'] else '2018-05-13' if fact['source_url'] == hict_old['url'] else '',
            confidence_level='medium', owner='TV2', note=fact['note'])
        registry.append(item)
        catalog.append(dict(param_id=param_id, name='barge_evidence', node_id=fact['node_id'], unit='text', data_type='text', priority='P0', owner='TV2'))
    # Every numeric candidate coordinate receives its own source-registry entry.
    for i, candidate in enumerate(osm_candidates, 1):
        for field in ('latitude', 'longitude'):
            param_id = f"GEO.{candidate['node_id']}.candidate_{i}.{field}"
            item = {k: '' for k in template}
            item.update(source_id=f'GEO_OSM_{i}_{field}', param_id=param_id, node_id=candidate['node_id'], field=field,
                value=candidate[field], unit='degree', source_url=candidate['source_url'], accessed_at=candidate['accessed_at'],
                quote=candidate['quote'], evidence_file=candidate['evidence_file'], source_type='derived', status='estimated',
                confidence_level='medium', owner='TV2', note='OSM contributor data; PENDING, không official; bbox center không phải cổng')
            registry.append(item)
            catalog.append(dict(param_id=param_id, name=field, node_id=candidate['node_id'], unit='degree', data_type='decimal', priority='P0', owner='TV2'))
    gaps = []
    for row in rows:
        for field in ('latitude', 'longitude', 'coordinate_type', 'gate_or_berth_access'):
            gaps.append(dict(gap_id=f"GEO_GAP_{row['node_id']}_{field}", node_id=row['node_id'], field=field,
                reason='Chưa có tọa độ/cổng/bến được xác minh', action='Tra OSM khi API khả dụng; đối chiếu nguồn đơn vị khai thác, lưu bằng chứng duyệt', status='OPEN'))
    for detail in details:
        for field in ('source_url', 'accessed_at'):
            if not detail[field]:
                gaps.append(dict(gap_id=f"GEO_GAP_{detail['node_id']}_{field}", node_id=detail['node_id'], field=field,
                    reason='Tọa độ người dùng chọn chưa có nguồn bản đồ/thời gian truy cập', action='Bổ sung nguồn thực và duyệt cổng/bến riêng', status='OPEN'))
    def combine(path, additions, idfield, prefix):
        existing = n.read_csv(path)
        # Preserve other stages' rows AND ordering when replacing this namespace.
        pending = {r[idfield]: r for r in additions}
        result = []
        for row in existing:
            if not row[idfield].startswith(prefix):
                result.append(row)
            elif row[idfield] in pending:
                result.append(pending.pop(row[idfield]))
        return result + list(pending.values())
    outputs = [(n.PROCESSED / 'nodes.csv', official, COLS), (n.PROCESSED / 'nodes_pending.csv', rows, COLS),
        (n.PROCESSED / 'nodes_candidates.csv', mvp, COLS),
        (n.PROCESSED / 'logistics_node_details.csv', details, tuple(details[0]) if details else ('node_id', 'facility_id')),
        (n.PROCESSED / 'terminal_barge_validation.csv', facts, tuple(facts[0])),
        (n.PROCESSED / 'osm_coordinate_candidates.csv', osm_candidates, ('node_id', 'osm_type', 'osm_id', 'osm_name', 'latitude', 'longitude', 'coordinate_type', 'source_url', 'accessed_at', 'osm_url', 'evidence_file', 'verification_status', 'quote', 'note')),
        (n.DATA / 'source_registry.csv', combine(n.DATA / 'source_registry.csv', registry, 'source_id', 'GEO_'), tuple(template)),
        (n.DATA / 'param_catalog.csv', combine(n.DATA / 'param_catalog.csv', catalog, 'param_id', 'GEO.'), tuple(catalog[0])),
        (n.DATA / 'data_gaps.csv', combine(n.DATA / 'data_gaps.csv', gaps, 'gap_id', 'GEO_'), tuple(gaps[0]))]
    if n.inventory() != protected or hashlib.sha256(location_path.read_bytes()).hexdigest() != location_hash:
        raise ValueError('Original data changed')
    count = sum(bool(r['latitude']) for r in rows)
    report = ['# Geospatial data collection & validation', '',
        f'Kết quả: **12/12 tọa độ ứng viên MVP** trong nodes_candidates.csv (8 KCN + 2 ICD + 2 TC-HICT). {len(rows)} điểm nghiên cứu/staging cũ và mới giữ riêng trong nodes_pending.csv. **0 tọa độ mới VERIFIED**; nodes.csv giữ {len(official)} điểm đã có.', '',
        '8/8 KCN ban đầu thiếu tọa độ. nodes_pending.csv giữ PENDING; nodes.csv chỉ có header cho đến khi có cổng/bến đủ bằng chứng. Không tạo tọa độ hoặc chọn tâm KCN làm cổng.', '',
        '## Nguồn và giới hạn truy cập', '',
        'Đã thử Overpass private.coffee và kumi qua GET, private.coffee tối thiểu qua POST: timeout. overpass-api.de có robots Disallow /api/: đã bỏ qua. Photon có Disallow /: không dùng. API OSM chính bị từ chối kết nối; mirror nchc không phân giải DNS, osm.jp lỗi chứng chỉ nên không dùng. Không tắt xác minh TLS, không bỏ qua robots. Nhật ký HTTP/timeout chính được lưu fetch_manifest.json; các thử nghiệm chẩn đoán bổ sung ở access_diagnostics.json.', '',
        'Chưa có kết quả Overpass thành công. Không có kết quả không đồng nghĩa các KCN không tồn tại trong OSM. Cần chạy lại truy vấn khi API khả dụng hoặc lưu export OSM được phép bằng thao tác thủ công.', '',
        '## ICD và terminal', '', '| ID | Điểm | Bằng chứng sà lan | Tuyến |', '|---|---|---|---|']
    for fact in facts:
        report.append(f"| {fact['node_id']} | {fact['name']} | {fact['barge_status']} | PENDING |")
    report += ['', 'ICD Tân Cảng–Quế Võ được đơn vị khai thác mô tả ở hạ lưu sông Đuống. Trang có cả Đức Long và Châu Phong: chưa chuẩn hóa địa danh hiện hành. Bến thủy là thành phần liên quan nhưng chưa có tọa độ riêng; không sao chép tọa độ ICD sang bến.', '',
        'HICT có trang dịch vụ sà lan; bài Cảng Hải Phòng 2025 nêu bến sà lan tại bến số 4 Lạch Huyện. VIP Green có bằng chứng chuyến sà lan năm 2020 về ICD. Tân Cảng 128/189 có bằng chứng mạng kết nối từ HICT năm 2018, chưa xác nhận khả năng tiếp nhận sà lan cụ thể. Những bằng chứng này không xác nhận tuyến xuất khẩu, lịch chạy, hạn chế luồng, phương tiện hoặc điều kiện khai thác hiện tại.', '',
        '## Kiểm tra /check-data', '',
        '- PASS cấu trúc: ID duy nhất; type/coordinate_type/status đúng enum; hai điểm ICD cùng facility_id, EPSG:4326. Tọa độ thủ công đúng định dạng/khung, không xác nhận đúng cổng/bến.',
        '- FAIL độ đầy đủ nguồn tọa độ ICD/PORT: thiếu URL bản đồ/thời gian truy cập; chỉ có lời cung cấp của người dùng, giữ PENDING và logistics_ready=false.',
        '- PASS: SHA-256 nguồn HTML và đầu vào gốc; source_id/param_id liên kết và quote đối chiếu nguồn. Company_web→estimated, confidence tối đa medium.',
        '- WARN: phạm vi số của 4 tọa độ ICD/PORT đạt; vị trí thực tế/cổng xe/cầu tàu chưa xác minh. 8 tọa độ KCN được sao chép vào view MVP từ locations.csv, không bị builder ghi đè.',
        '- FAIL gate đầu vào địa lý: chưa có cổng KCN và điểm bến/terminal đủ bằng chứng. Toàn bộ tọa độ và điều kiện tiếp cận còn thiếu; data_gaps.csv ghi từng điểm.',
        '- FAIL cấu trúc check-data toàn dự án: data/raw/nodes.csv và data/raw/routes.csv vẫn chưa có; processed/nodes.csv không thay thế hai file này.',
        '- TODO: tiếp nhận sà lan hiện hành ở 128/189; chọn terminal đại diện Đình Vũ; đối chiếu địa chỉ ICD; ranh giới/cổng KCN; các phân khu Yên Phong II; bến thủy ICD chính xác.', '',
        '**Không tính ma trận khoảng cách, không tạo routes và không đưa PENDING/CENTROID vào dataset chính thức.**', '',
        'Chạy offline: `python data/geospatial/build_nodes.py`; kiểm tra không ghi: thêm `--check`. Thu nguồn mạng: `python data/geospatial/collect_sources.py --direct`. Mỗi lần thu cần xem robots/log và đối chiếu thủ công đối tượng OSM, không tự chọn theo gần nhất.', '',
        'Phân loại: GATE = node OSM có entrance/barrier=gate (vẫn PENDING nếu chưa xác minh xe container); CENTROID = center do Overpass trả về (thực chất bounding-box center, không dùng định tuyến); UNKNOWN = chưa có dữ liệu hoặc điểm POI chưa xác định vai trò. Không trường hợp nào tự VERIFIED từ khớp tên.']
    report_text = '\n'.join(report) + '\n'
    report_text += '\n## Phase 1 MVP – 20/10/2026\n\nCoordinate collection: COMPLETE. Coordinate verification: PENDING. Kiểm tra cấu trúc bằng --check và các test dữ liệu; không coi thiếu nguồn là PASS truy vết.\n\n'
    report_text += '| node_id | latitude | longitude | status |\n|---|---:|---:|---|\n'
    for row in mvp:
        report_text += f"| {row['node_id']} | {row['latitude']} | {row['longitude']} | PENDING |\n"
    report_text += '\nCả 12 điểm chưa có URL bản đồ/thời gian truy cập nguồn và chưa xác minh cổng/bến. Các điểm đại diện KCN không bảo đảm tiếp cận xe container. Bằng chứng HICT có dịch vụ/bến sà lan nằm ở terminal_barge_validation.csv; đó không phải bằng chứng tọa độ hoặc tuyến ICD→HICT đang hoạt động. PORT001 là facility ID nội bộ cho TC-HICT, tham chiếu mục nghiên cứu TER001; không tạo terminal vật lý thứ hai. Không thêm node/route giả, khoảng cách, chi phí hoặc lịch. Hai điểm PORT có facility_id=PORT001 trong logistics_node_details.csv.\n'
    if not args.check:
        for path, items, columns in outputs:
            n.write_csv(path, items, columns)
        (n.DATA / 'geospatial_data_quality_report.md').write_text(report_text, encoding='utf-8')
    else:
        for path, expected, _ in outputs:
            if n.read_csv(path) != expected:
                raise ValueError('Output differs: ' + str(path))
        if (n.DATA / 'geospatial_data_quality_report.md').read_text(encoding='utf-8') != report_text:
            raise ValueError('Report differs')
    print(json.dumps(dict(pending_nodes=len(rows), mvp_candidate_nodes=len(mvp), coordinates_found=len(mvp), osm_candidates=len(osm_candidates),
                          verified_coordinates=0, official_nodes=0, source_facts=len(facts)), indent=2))


if __name__ == '__main__':
    main()
