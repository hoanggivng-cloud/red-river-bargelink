"""Offline, reproducible Role 2 normalization. Never edits collection/ or raw/.

Run: python data/normalize_locations.py
Validate without writing: python data/normalize_locations.py --check
"""
import argparse
import csv
import hashlib
import json
import re
import unicodedata
from collections import Counter
from datetime import datetime
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.parse import urlparse

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
COLLECTION = DATA / 'collection'
PROCESSED = DATA / 'processed'
FIELDS = ('kcn_name', 'address', 'planned_area_ha', 'investor', 'operational_status', 'location_description')
NAMES = ('KCN Quế Võ', 'KCN Quế Võ II', 'KCN Quế Võ III', 'KCN Yên Phong',
         'KCN Yên Phong II', 'KCN Tiên Sơn', 'KCN Đại Đồng - Hoàn Sơn', 'KCN Nam Sơn - Hạp Lĩnh')
OSM_COLUMNS = ('node_id', 'latitude', 'longitude', 'osm_type', 'osm_id', 'osm_url',
               'coordinate_role', 'source_url', 'accessed_at', 'quote', 'evidence_file',
               'reviewer', 'reviewed_at', 'gate_name', 'truck_access_verified', 'review_status')


def text(value):
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFC', value or '')).strip()


def key(value):
    value = unicodedata.normalize('NFD', text(value).lower().replace('đ', 'd'))
    value = ''.join(c for c in value if unicodedata.category(c) != 'Mn')
    return re.sub('[^a-z0-9]+', ' ', value).strip().replace('khu cong nghiep ', 'kcn ', 1)


def read_csv(path):
    with path.open(encoding='utf-8-sig', newline='') as f:
        reader = csv.DictReader(f)
        if len(reader.fieldnames or []) != len(set(reader.fieldnames or [])):
            raise ValueError(f'Duplicate columns: {path}')
        rows = list(reader)
    if any(None in r or any(v is None for v in r.values()) for r in rows):
        raise ValueError(f'Malformed CSV: {path}')
    return rows


def write_csv(path, rows, columns=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=columns or list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)


def utc(value):
    dt = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if dt.utcoffset() is None or dt.utcoffset().total_seconds() != 0:
        raise ValueError('Timestamp must have explicit UTC offset')
    return dt.isoformat(timespec='seconds').replace('+00:00', 'Z')


def url_valid(url):
    return urlparse(url).scheme in ('https', 'http') and bool(urlparse(url).netloc)


def area(value):
    if not re.fullmatch(r'\d+(?:\.\d+)?', value):
        raise ValueError('Area must use decimal dot, no grouping separators')
    number = Decimal(value)
    if not number.is_finite() or number <= 0:
        raise ValueError('Area must be positive and finite')
    return format(number.normalize(), 'f')


def number_in_quote(value, quote, vietnamese_grouping=True):
    pattern = r'\d+(?:[.,]\d+)*' if vietnamese_grouping else r'-?\d+(?:\.\d+)?'
    for token in re.findall(pattern, quote):
        if vietnamese_grouping and re.fullmatch(r'\d{1,3}(?:\.\d{3})+', token):
            token = token.replace('.', '')
        try:
            if Decimal(token.replace(',', '.')) == Decimal(value):
                return True
        except InvalidOperation:
            pass
    return False


def validate_coordinates(lat, lon):
    if bool(lat) != bool(lon):
        raise ValueError('Latitude/longitude must be supplied together')
    if not lat:
        return
    if not re.fullmatch(r'-?\d+(?:\.\d+)?', lat) or not re.fullmatch(r'-?\d+(?:\.\d+)?', lon):
        raise ValueError('Coordinates must use decimal dot')
    a, b = Decimal(lat), Decimal(lon)
    if not (a.is_finite() and b.is_finite() and Decimal('20.6') <= a <= Decimal('21.4')
            and Decimal('105.8') <= b <= Decimal('107.1')):
        raise ValueError('Coordinates outside project validation frame')


def safe_evidence(relative):
    path = (ROOT / relative).resolve()
    if not path.is_relative_to(DATA.resolve()) or not path.is_file():
        raise ValueError('Evidence must be an existing file inside data/')
    return path


def validate_osm(review):
    """Manual gate evidence is mandatory; geocoder results alone are insufficient."""
    validate_coordinates(review['latitude'], review['longitude'])
    if not review['latitude'] or review['coordinate_role'] != 'logistics_gate':
        raise ValueError('Only an explicitly reviewed logistics_gate can be promoted')
    if review['review_status'] != 'APPROVED' or review['truck_access_verified'] != 'true':
        raise ValueError('Human approval and truck access verification are required')
    if not review['reviewer'] or not review['gate_name']:
        raise ValueError('Named reviewer and gate are required')
    utc(review['reviewed_at']); utc(review['accessed_at'])
    if review['osm_type'] not in ('node', 'way', 'relation') or not re.fullmatch(r'[1-9]\d*', review['osm_id']):
        raise ValueError('Invalid OSM identity')
    expected = f"https://www.openstreetmap.org/{review['osm_type']}/{review['osm_id']}"
    if review['osm_url'] != expected or not url_valid(review['source_url']):
        raise ValueError('OSM URL/identity or evidence source mismatch')
    evidence = text(BeautifulSoup(safe_evidence(review['evidence_file']).read_text(encoding='utf-8'), 'html.parser').get_text(' ', strip=True))
    if not review['quote'] or text(review['quote']) not in evidence:
        raise ValueError('OSM evidence quote absent')
    if not all(number_in_quote(review[f], review['quote'], vietnamese_grouping=False) for f in ('latitude', 'longitude')):
        raise ValueError('Coordinates must appear in saved quoted evidence')


def inventory():
    files = [p for p in COLLECTION.rglob('*') if p.is_file() and '__pycache__' not in p.parts]
    files.append(DATA / 'raw/kcn_bac_ninh_cu.csv')
    return {p.relative_to(ROOT).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(files)}


def merge_manual(locations, manual, sources, catalog, gaps):
    """User-authorized staging coordinates; no automatic gate promotion."""
    by_id = {r['node_id']: r for r in locations}
    seen = set()
    for row in manual:
        node = row['node_id']
        if node in seen or node not in by_id:
            raise ValueError('Duplicate/unknown manual node_id: ' + node)
        seen.add(node)
        validate_coordinates(row['latitude'], row['longitude'])
        if not row['latitude'] or row['coordinate_role'] not in ('ROAD_ACCESS_REFERENCE', 'UNKNOWN') or row['verification_status'] not in ('PENDING', 'PENDING_COORDINATE_VERIFICATION'):
            raise ValueError('Manual intake requires pending reference/unknown coordinates')
        if row['source_url'] and not url_valid(row['source_url']):
            raise ValueError('Invalid manual source URL')
        host = urlparse(row['source_url']).hostname or ''
        provider = row['source_provider']
        if provider == 'user_provided' and row['source_url']:
            raise ValueError('Specify map provider when supplying a URL')
        if provider == 'openstreetmap' and not (host == 'openstreetmap.org' or host.endswith('.openstreetmap.org')):
            raise ValueError('OSM provider/URL mismatch')
        if provider == 'google_maps' and not (host in ('maps.app.goo.gl', 'maps.google.com', 'www.google.com', 'google.com') or host.endswith('.google.com')):
            raise ValueError('Google Maps provider/URL mismatch')
        if provider not in ('user_provided', 'openstreetmap', 'google_maps', 'other'):
            raise ValueError('Unknown manual source provider')
        utc(row['recorded_at'])
        if row['accessed_at']:
            utc(row['accessed_at'])
        evidence = text(safe_evidence(row['evidence_file']).read_text(encoding='utf-8'))
        if not row['quote'] or text(row['quote']) not in evidence:
            raise ValueError('Manual quote absent in saved evidence')
        target = by_id[node]
        if target['latitude'] or target['longitude'] or target['representative_gate']:
            raise ValueError('Manual intake cannot overwrite existing coordinate/gate')
        states = json.loads(target['field_verification'])
        refs = json.loads(target['source_ids'])
        for field in ('latitude', 'longitude'):
            if not number_in_quote(row[field], row['quote'], vietnamese_grouping=False):
                raise ValueError('Manual coordinate not present in quote')
            sid = f'MANUAL_{node}_{field}'
            param = f'MANUAL.{node}.{field}'
            target[field] = row[field]
            states[field] = row['verification_status']
            refs[field] = [sid]
            catalog.append(dict(param_id=param, name=field, node_id=node, unit='degree', data_type='decimal', priority='P0', owner='TV2'))
            sources.append(dict(source_id=sid, param_id=param, node_id=node, field=field, value=row[field],
                min='', mode='', max='', unit='degree', source_url=row['source_url'], accessed_at=row['accessed_at'],
                published_at='', effective_at='', quote=row['quote'], evidence_file=row['evidence_file'],
                source_type='derived', status='estimated', confidence_level='low', owner='TV2',
                note=f"{row['verification_status']}; user-provided manual coordinate; provider={provider}; recorded_at={row['recorded_at']}; source URL/access time may be missing; not a verified gate"))
        target['coordinate_role'] = row['coordinate_role']
        target['logistics_ready'] = 'false'
        target['field_verification'] = json.dumps(states, ensure_ascii=False, sort_keys=True)
        target['source_ids'] = json.dumps(refs, ensure_ascii=False, sort_keys=True)
        target['note'] += f" Manual {row['verification_status']} {row['coordinate_role']}: " + text(row['location_description']) + '; nguồn bản đồ chưa xác minh.'
        for field in ('latitude', 'longitude'):
            for gap in gaps:
                if gap['node_id'] == node and gap['field'] == field:
                    gap['reason'] = 'Đã có tọa độ thủ công PENDING, chưa xác minh nguồn và cổng'
        for field in ('coordinate_source_url', 'coordinate_accessed_at'):
            if not row['source_url' if field == 'coordinate_source_url' else 'accessed_at']:
                gaps.append(dict(gap_id=f'MANUAL_GAP_{node}_{field}', node_id=node, field=field,
                    reason='Người dùng chưa cung cấp', action='Bổ sung nguồn bản đồ gốc và thời gian truy cập thực; không suy đoán nền tảng', status='OPEN'))


def build():
    before = inventory()
    report = json.loads((COLLECTION / 'kcn_bac_ninh_cu_report.json').read_text(encoding='utf-8'))
    raw = read_csv(DATA / 'raw/kcn_bac_ninh_cu.csv')
    legacy = read_csv(COLLECTION / 'kcn_bac_ninh_cu_raw.csv')
    old_osm = read_csv(COLLECTION / 'kcn_bac_ninh_cu_osm_queue.csv')
    if len(raw) != 8 or len({r['node_id'] for r in raw}) != 8 or len({key(r['kcn_name']) for r in raw}) != 8:
        raise ValueError('Expected eight unique KCN records')
    if len({r['source_url'] for r in raw}) != len(raw):
        raise ValueError('Duplicate source article URLs')
    if len(old_osm) != 8 or {r['node_id'] for r in old_osm} != {r['node_id'] for r in raw}:
        raise ValueError('Original OSM queue does not match raw node IDs')
    requests = {r['url']: r for r in report['requests']}
    texts = {}
    for request in requests.values():
        path = COLLECTION / 'kcn_bac_ninh_cu_evidence' / request['snapshot']
        if hashlib.sha256(path.read_bytes()).hexdigest() != request['sha256']:
            raise ValueError('Source snapshot hash mismatch: ' + str(path))
        texts[request['url']] = text(BeautifulSoup(path.read_text(encoding='utf-8'), 'html.parser').get_text(' ', strip=True))
    evidence = {(e['node_id'], e['field']): e for e in report['evidence']}
    if len(evidence) != len(report['evidence']):
        raise ValueError('Duplicate field evidence keys')
    locations, sources, catalog, gaps, observations = [], [], [], [], []
    def gap(node, field, reason, action):
        gaps.append(dict(gap_id=f'GAP{len(gaps)+1:03}', node_id=node, field=field, reason=reason, action=action, status='OPEN'))

    for r in raw:
        node = r['node_id']
        if not re.fullmatch('KCN00[1-8]', node) or key(r['kcn_name']) != key(NAMES[int(node[-1])-1]):
            raise ValueError('Unexpected identity/scope: ' + node)
        if r['old_province_scope'] != 'Bắc Ninh cũ':
            raise ValueError('Out-of-scope old province')
        if not url_valid(r['source_url']) or r['source_url'] not in requests:
            raise ValueError('Missing source URL/manifest')
        stamp = utc(r['accessed_at'])
        if stamp != utc(requests[r['source_url']]['accessed_at']):
            raise ValueError('Source timestamp mismatch')
        if not r['raw_excerpt']:
            raise ValueError('Missing raw excerpt')
        validate_coordinates(r['latitude'], r['longitude'])
        # Raw coordinates are deliberately not imported without gate approval.
        if r['latitude'] or r['representative_gate']:
            observations.append(f'{node}: raw coordinate/gate ignored pending OSM approval')
        values = {f: text(r[f]) for f in FIELDS}
        values['kcn_name'] = NAMES[int(node[-1])-1]
        values['address'] = values['address'].rstrip('. ')
        if values['planned_area_ha']:
            values['planned_area_ha'] = area(values['planned_area_ha'])
        statuses, links = {}, {}
        raw_status = json.loads(r['field_verification'])
        for field in FIELDS:
            if not values[field]:
                statuses[field] = 'PENDING_HUMAN_REVIEW' if field == 'planned_area_ha' and r['area_evidence'] else 'MISSING'
                gap(node, field, r['review_notes'] if field == 'planned_area_ha' and r['review_notes'] else 'Không có giá trị được nguồn xác định rõ', 'Đối chiếu văn bản/nguồn công khai cụ thể; không tự điền')
                continue
            e = evidence.get((node, field))
            if not e or e['status'] != 'VERIFIED' or raw_status.get(field) != 'VERIFIED' or e['value'] != r[field]:
                raise ValueError(f'Unbacked field {node}.{field}')
            quotes = e['evidence'] if isinstance(e['evidence'], list) else [e['evidence']]
            if field == 'planned_area_ha':
                quotes = [q for q in quotes if number_in_quote(values[field], q)]
            if not quotes:
                raise ValueError('No quote contains numeric value')
            param = f'{node}.{field}'
            unit = 'ha' if field == 'planned_area_ha' else 'text'
            catalog.append(dict(param_id=param, name=field, node_id=node, unit=unit,
                                data_type='decimal' if unit == 'ha' else 'text', priority='P0', owner='TV2'))
            links[field] = []
            for i, quote in enumerate(dict.fromkeys(quotes), 1):
                # Prefer detail; only fall back to the exact saved category response.
                source = next((u for u in (r['source_url'], r['category_source_url']) if text(quote) in texts.get(u, '')), None)
                if not source:
                    raise ValueError(f'Quote absent in evidence: {node}.{field}')
                request = requests[source]
                sid = f'SRC_{node}_{field}_{i}'
                links[field].append(sid)
                sources.append(dict(source_id=sid, param_id=param, node_id=node, field=field,
                    value=values[field], min='', mode='', max='', unit=unit,
                    source_url=source, accessed_at=utc(request['accessed_at']), published_at='', effective_at='',
                    quote=quote, evidence_file='data/collection/kcn_bac_ninh_cu_evidence/' + request['snapshot'],
                    source_type='official', status='real', confidence_level='medium', owner='TV2',
                    note='Đối chiếu snapshot; chưa xác nhận hiệu lực hiện tại. Chuẩn hóa Unicode/khoảng trắng; KCN = Khu công nghiệp; số ha giữ nguyên, không cộng/trừ.'))
            statuses[field] = 'VERIFIED'
        for field in ('latitude', 'longitude', 'representative_gate'):
            statuses[field] = 'MISSING'
            gap(node, field, 'Chưa có bằng chứng cổng logistics', 'Tra OSM riêng, lưu đối tượng và bằng chứng; xác minh cổng xe tải thủ công')
        gap(node, 'effective_at', 'Nguồn lịch sử không xác định ngày hiệu lực hiện tại', 'Kiểm tra văn bản quy hoạch và chủ đầu tư còn hiệu lực')
        gap(node, 'published_at', 'Chưa trích xuất/đối chiếu ngày công bố bài', 'Đọc snapshot hoặc nguồn công khai thủ công; không dùng năm thành lập làm ngày công bố')
        locations.append(dict(node_id=node, location_type='KCN', name=values['kcn_name'],
            old_province_scope='Bắc Ninh cũ', address=values['address'], planned_area_ha=values['planned_area_ha'],
            area_unit='ha', investor=values['investor'], operational_status=values['operational_status'],
            location_description=values['location_description'], representative_gate='', latitude='', longitude='',
            coordinate_unit='degree', coordinate_crs='EPSG:4326', coordinate_role='', osm_type='', osm_id='', osm_url='',
            source_url=r['source_url'], accessed_at=stamp, published_at='', effective_at='',
            status='real', source_type='official', confidence_level='medium', owner='TV2',
            verification_status='PARTIALLY_VERIFIED', field_verification=json.dumps(statuses, ensure_ascii=False, sort_keys=True),
            source_ids=json.dumps(links, ensure_ascii=False, sort_keys=True), logistics_ready='false',
            note='Địa chỉ giữ địa danh lịch sử; chưa cập nhật hành chính. ' + r['review_notes']))

    # These are tasks from project scope / saved evidence, not verified terminals.
    icd = next(s for s in sources if s['node_id'] == 'KCN001')
    html = (COLLECTION / 'kcn_bac_ninh_cu_evidence' / requests[icd['source_url']]['snapshot']).read_text(encoding='utf-8')
    paragraphs = [text(p.get_text(' ', strip=True)) for p in BeautifulSoup(html, 'html.parser').select('#contentDetail p')]
    icd_quote = next(p for p in paragraphs if '20 ha' in p and 'ICD' in p)
    candidates = []
    definitions = [
        ('CAND_ICD_QUE_VO', 'ICD Quế Võ', 'ICD', 'AGENTS.md', 'KCN Bắc Ninh, ICD Quế Võ, cảng Hải Phòng & Lạch Huyện', '', '', '', 'Xác minh tên pháp lý, đơn vị vận hành và vị trí; chưa đồng nhất với ICD trong bài KCN'),
        ('CAND_TERMINAL_DINH_VU', 'Terminal đại diện khu Đình Vũ – chưa chọn', 'TERMINAL_SCOPE', 'AGENTS.md', 'Cảng đích đại diện cho khu Đình Vũ.', '', '', '', 'Chọn terminal cụ thể, xác minh tiếp nhận sà lan/container và cổng'),
        ('CAND_TERMINAL_LACH_HUYEN', 'Terminal Lạch Huyện – chưa chọn', 'TERMINAL_SCOPE', 'AGENTS.md', 'KCN Bắc Ninh, ICD Quế Võ, cảng Hải Phòng & Lạch Huyện', '', '', '', 'Xác định terminal/đơn vị vận hành; không dùng tâm khu cảng'),
        ('CAND_ICD_KCN_QUE_VO', 'ICD được nhắc trong bài KCN Quế Võ – chưa định danh', 'ICD_MENTION', icd['evidence_file'], icd_quote, icd['source_url'], icd['accessed_at'], icd['evidence_file'], 'Kiểm tra hiện hữu, tên pháp lý; chưa có bằng chứng cùng ICD Quế Võ'),
    ]
    for cid, name, kind, reference, quote, url, accessed, ef, action in definitions:
        candidates.append(dict(candidate_id=cid, candidate_name=name, candidate_type=kind, reference_file=reference,
            quote=quote, source_url=url, accessed_at=accessed, evidence_file=ef,
            latitude='', longitude='', verification_status='PENDING_HUMAN_REVIEW', action=action))
    # The numeric ICD mention is sourced, but cannot identify a real logistics node.
    mention_param = 'CAND_ICD_KCN_QUE_VO.area_mentioned_ha'
    catalog.append(dict(param_id=mention_param, name='area_mentioned_ha', node_id='CAND_ICD_KCN_QUE_VO',
                        unit='ha', data_type='decimal', priority='P0', owner='TV2'))
    sources.append(dict(source_id='SRC_CAND_ICD_KCN_QUE_VO_area', param_id=mention_param,
        node_id='CAND_ICD_KCN_QUE_VO', field='area_mentioned_ha', value='20', min='', mode='', max='', unit='ha',
        source_url=icd['source_url'], accessed_at=icd['accessed_at'], published_at='', effective_at='',
        quote=icd_quote, evidence_file=icd['evidence_file'], source_type='official', status='real',
        confidence_level='medium', owner='TV2', note='Chỉ là số liệu được bài nguồn nhắc tới; chưa xác minh ICD hiện hữu hoặc đồng nhất với ICD Quế Võ. Không đưa vào locations.'))
    manual_path = COLLECTION / 'manual_coordinates.csv'
    manual = read_csv(manual_path) if manual_path.exists() else []
    merge_manual(locations, manual, sources, catalog, gaps)
    reviews_path = DATA / 'validation/osm_reviews.csv'
    reviews = read_csv(reviews_path) if reviews_path.exists() else []
    if len({r['node_id'] for r in reviews}) != len(reviews):
        raise ValueError('Duplicate OSM review node IDs')
    for review in reviews:
        validate_osm(review)
        # Approval file is an intake stage. Never silently promote coordinates.
        if review['node_id'] not in {r['node_id'] for r in locations}:
            raise ValueError('Unknown node ID in OSM review')
        observations.append(review['node_id'] + ': OSM review valid; promotion awaits source registry integration')
    osm_queue = [dict(node_id=r['node_id'], name=r['name'], search_query=r['name'] + ', Bắc Ninh, Vietnam',
        status='PENDING_SEPARATE_OSM_LOOKUP', required_role='logistics_gate',
        action='Lưu boundary riêng; xác minh entrance/cổng xe tải, không dùng centroid', osm_url='') for r in locations]
    for c in candidates:
        osm_queue.append(dict(node_id=c['candidate_id'], name=c['candidate_name'], search_query='',
            status='RESOLVE_IDENTITY_FIRST', required_role='logistics_gate', action=c['action'], osm_url=''))
    for source in sources:
        if source['param_id'] not in {p['param_id'] for p in catalog}:
            raise ValueError('Orphan source param_id')
    if before != inventory():
        raise ValueError('Original files changed during normalization')
    summary = dict(inputs=before, locations=len(locations), sources=len(sources), parameters=len(catalog),
        verified_fields=sum(json.loads(r['field_verification'])[f] == 'VERIFIED' for r in locations for f in FIELDS),
        complete_fields={f: sum(bool(r['name' if f == 'kcn_name' else f]) for r in locations) for f in FIELDS},
        gaps=len(gaps), legacy_rows=len(legacy), legacy_unique_excerpts=len({r['raw_excerpt'] for r in legacy}),
        duplicate_raw_ids=len(raw)-len({r['node_id'] for r in raw}), original_crawl_errors=report['errors'],
        valid_osm_reviews=len(reviews), manual_coordinates=len(manual),
        manual_source_gaps=sum(not r['source_url'] or not r['accessed_at'] for r in manual), observations=observations)
    return locations, sources, catalog, gaps, candidates, osm_queue, summary


def quality_markdown(summary, locations):
    required = ['data/param_catalog.csv', 'data/source_registry.csv', 'data/raw/nodes.csv', 'data/raw/routes.csv', 'data/README.md']
    absent = [p for p in required if not (ROOT / p).exists()]
    lines = ['# Data quality report – Role 2', '',
        'Báo cáo offline sinh từ snapshot có accessed_at ngày 19/10/2026 (UTC). Không tải lại website; giữ nguyên collection/ và raw/.', '',
        f"**{summary['locations']}/8 bản ghi hợp lệ về cấu trúc và truy vết; 0/8 sẵn sàng dùng làm điểm logistics.** Không có ID/tên/URL chi tiết trùng trong đầu vào chính. {summary['verified_fields']}/48 trường nghiệp vụ được đối chiếu snapshot; còn 19 ô thiếu/chờ xác minh.", '',
        'VERIFIED chỉ áp dụng giá trị khớp nguồn đã lưu. Không đồng nghĩa còn hiệu lực hiện tại hoặc đã xác minh cổng. Toàn bộ bản ghi PARTIALLY_VERIFIED; confidence_level=medium do thông tin lịch sử/ngày hiệu lực chưa biết.', '',
        '| Trường | Có nguồn đối chiếu | Thiếu/chờ |', '|---|---:|---:|']
    for field, count in summary['complete_fields'].items():
        lines.append(f'| {field} | {count} | {8-count} |')
    lines += ['', f"Tọa độ thủ công PENDING: {summary['manual_coordinates']}; thiếu cặp tọa độ: {8-summary['manual_coordinates']}; cổng logistics chưa xác minh: 8. Ngày hiệu lực thiếu ở cả 8. Không thêm cước phí, lịch chuyến, năng lực hay khoảng cách tuyến.", '',
        'Giai đoạn địa lý tiếp theo: xem [geospatial_data_quality_report.md](geospatial_data_quality_report.md); nodes_pending.csv tách khỏi nodes.csv chính thức. Báo cáo này giữ phạm vi chuẩn hóa ban đầu.', '',
        '## Dữ liệu nghi ngờ và hành động', '',
        '| ID | Tên | Vấn đề diện tích / rà soát |', '|---|---|---|']
    for r in locations:
        note = r['note'].replace('|', '/')
        if r['node_id'] == 'KCN001':
            note += ' Tổng diện tích không được nguồn nêu; 20 ha là ICD, không phải diện tích KCN.'
        lines.append(f"| {r['node_id']} | {r['name']} | {note} |")
    lines += ['', '- Quế Võ II: 270 ha và 569,4 ha mâu thuẫn; để trống.',
        '- Yên Phong và Đại Đồng–Hoàn Sơn: số liệu từng giai đoạn, không tự cộng. Tiên Sơn: tổng gồm đất đô thị, không tự trừ.',
        '- Quế Võ III: 300 ha; Yên Phong II: 1000 ha phần KCN; Nam Sơn–Hạp Lĩnh: 800 ha phần KCN. Số nguồn 1.000 được chuẩn hóa 1000; không suy ra tổng mới.',
        '- Giữ địa danh hành chính lịch sử; không đổi sang địa chỉ hiện hành khi chưa có nguồn. Địa chỉ doanh nghiệp không được gán thành địa chỉ KCN.',
        f"- CSV đời đầu: {summary['legacy_rows']} dòng nhưng chỉ {summary['legacy_unique_excerpts']} raw_excerpt chung (menu/footer), thiếu accessed_at; loại khỏi đầu vào, không coi là 8 bản ghi mới/trùng cần xóa.",
        '- Crawler có quy tắc đổi dấu chấm nhóm nghìn; cần ngữ cảnh tiếng Việt để tránh nhầm dấu thập phân. Pipeline chỉ chấp nhận numeric decimal-dot có quote đối chiếu.',
        '- Quy định AGENTS.md hiện cấm crawler trên *.bacninh.gov.vn; snapshot cũ chưa có bằng chứng robots.txt. Không chạy lại crawler; nguồn bổ sung phải thu thủ công.', '',
        '## ICD, terminal và OSM', '',
        '4 ứng viên trong icd_terminal_validation_queue.csv: ICD Quế Võ, terminal đại diện Đình Vũ chưa chọn, terminal Lạch Huyện chưa chọn, và ICD được nhắc trong bài KCN Quế Võ chưa định danh. Đây là đầu việc xác minh, không phải 4 địa điểm đã xác nhận. Không hợp nhất hai ứng viên ICD.', '',
        'osm_lookup_queue.csv gồm 8 KCN chờ tra cổng và 4 ứng viên chờ định danh. Tọa độ thủ công mang trạng thái PENDING_COORDINATE_VERIFICATION trong field_verification. KCN004 là ROAD_ACCESS_REFERENCE; 7 điểm còn lại UNKNOWN, không phải điểm OSM hay cổng đã duyệt. validation/osm_review_template.csv vẫn là luồng duyệt cổng riêng; không dùng điểm tham chiếu để thay thế review.', '',
        '## /check-data (thực hiện chỉ đọc sau sinh dữ liệu)', '',
        '| Nhóm | Kết quả | Chi tiết |', '|---|---|---|',
        '| A – cấu trúc Role 2 | PASS | 8 ID duy nhất, UTF-8, đúng schema locations; registry/catalog có khóa duy nhất |',
        '| A – cấu trúc toàn dự án | ' + ('FAIL' if absent else 'PASS') + ' | Thiếu: ' + (', '.join(absent) or 'không') + ' |',
        '| B – metadata/đơn vị | PASS | official→real; ha, text; UTC; source param_id có catalog; không min/mode/max giả |',
        '| B – tọa độ | WARN | Chưa có 8 cặp tọa độ; không đánh PASS vị trí chưa xác minh |',
        '| B – routes FK | TODO | Không có nodes.csv/routes.csv; chưa kiểm tra quan hệ tuyến |',
        '| C – truy vết nguồn crawler | PASS | Quote khớp snapshot; hash đủ 9 request; diện tích khớp quote; các nguồn crawler có URL, UTC, evidence_file |',
        '| C – tọa độ thủ công | ' + ('FAIL' if summary['manual_source_gaps'] else 'PASS') + ' | ' + str(summary['manual_source_gaps']) + ' điểm chưa có URL/thời gian truy cập; chỉ lưu PENDING theo yêu cầu, không coi là nguồn xác minh |',
        '| C – hiệu lực | WARN | published_at/effective_at chưa xác định; số liệu có mốc lịch sử trong quote, không đại diện hiện trạng |',
        '| D – P0 có trong catalog hiện tại | PASS | Mỗi tham số đã điền có nguồn official; catalog không bao phủ P0 toàn dự án |',
        '| D – độ phủ logistics | WARN | Thiếu địa chỉ, diện tích, trạng thái, cổng; ghi đủ data_gaps.csv |', '',
        'Các kiểm tra số âm, tỷ lệ, synthetic seed: N/A ở bộ dữ liệu này, không có các tham số đó. Không khai báo published_at trước 2025 vì chưa xác định ngày công bố; các mốc lịch sử trong nội dung cần rà soát thủ công.', '',
        '**Gate W1 toàn dự án: CHƯA ĐẠT** do thiếu nodes/routes và dữ liệu logistics. Bộ danh mục KCN có thể review riêng; không dùng để chạy tuyến tối ưu hay hiển thị cổng đã xác minh.', '',
        f"Registry chuẩn hóa: {summary['sources']} trích dẫn cho {summary['parameters']} tham số, gồm 29 trường KCN, 1 số liệu ICD chưa định danh và tọa độ thủ công PENDING; gaps: {summary['gaps']} đầu việc. Namespace GEO được giữ riêng. manifest locations_normalization_manifest.json lưu hash mọi tệp collection (trừ cache Python) và raw đầu vào để kiểm chứng không bị sửa.", '',
        'Chạy lại: `python data/normalize_locations.py`. Chỉ kiểm tra, không ghi: `python data/normalize_locations.py --check`. Kiểm thử: `python -m unittest discover -s data/tests -p "test_*.py"`.']
    return '\n'.join(lines) + '\n'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    locations, sources, catalog, gaps, candidates, queue, summary = build()
    outputs = [(PROCESSED / 'locations.csv', locations), (DATA / 'source_registry.csv', sources),
        (DATA / 'param_catalog.csv', catalog), (DATA / 'data_gaps.csv', gaps),
        (PROCESSED / 'icd_terminal_validation_queue.csv', candidates), (PROCESSED / 'osm_lookup_queue.csv', queue)]
    # Other data stages own their GEO_* namespace; rerunning normalization preserves it.
    extensions = {DATA / 'source_registry.csv': ('source_id', ('GEO_', 'ROAD_')),
                  DATA / 'param_catalog.csv': ('param_id', ('GEO.', 'ROAD.')),
                  DATA / 'data_gaps.csv': ('gap_id', ('GEO_', 'ROAD_'))}
    for i, (path, rows) in enumerate(outputs):
        if path in extensions and path.exists():
            field, prefix = extensions[path]
            extra = [r for r in read_csv(path) if r[field].startswith(prefix)]
            outputs[i] = (path, rows + extra)
    if not args.check:
        for path, rows in outputs:
            # Avoid discarding registry data introduced by another workflow.
            if path in (DATA / 'source_registry.csv', DATA / 'param_catalog.csv') and path.exists():
                old = read_csv(path)
                idfield, prefix = extensions[path]
                if any(not r[idfield].startswith(prefix) and r.get('node_id') not in {x['node_id'] for x in locations} | {x['candidate_id'] for x in candidates} for r in old):
                    raise ValueError('Refusing to overwrite unrelated registry/catalog rows')
            write_csv(path, rows)
        template = DATA / 'validation/osm_review_template.csv'
        if not template.exists():
            write_csv(template, [], OSM_COLUMNS)
        (PROCESSED / 'locations_normalization_manifest.json').write_text(json.dumps(summary, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        (DATA / 'data_quality_report.md').write_text(quality_markdown(summary, locations), encoding='utf-8')
    else:
        for path, expected in outputs:
            if read_csv(path) != expected:
                raise ValueError('Generated output differs: ' + str(path))
        manifest = json.loads((PROCESSED / 'locations_normalization_manifest.json').read_text(encoding='utf-8'))
        if manifest != summary:
            raise ValueError('Manifest differs')
        if (DATA / 'data_quality_report.md').read_text(encoding='utf-8') != quality_markdown(summary, locations):
            raise ValueError('Quality report differs')
    print(json.dumps({k: v for k, v in summary.items() if k != 'inputs'}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
