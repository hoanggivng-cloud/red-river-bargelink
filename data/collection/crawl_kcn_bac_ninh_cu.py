"""Collect eight legacy Bac Ninh parks; pip install requests beautifulsoup4.
Run from any directory. --direct bypasses an unavailable environment proxy.
VERIFIED means source transcription, not present-day independent confirmation.
"""
import argparse
import csv
import hashlib
import json
import re
import time
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin, urlparse, parse_qsl, urlencode, urlunparse
import requests
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[2]
INDEX = 'https://bqlckcn.bacninh.gov.vn/c%C3%A1c-khu-c%C3%B4ng-nghi%E1%BB%87p'
TARGETS = ['KCN Quế Võ', 'KCN Quế Võ II', 'KCN Quế Võ III', 'KCN Yên Phong',
           'KCN Yên Phong II', 'KCN Tiên Sơn', 'KCN Đại Đồng-Hoàn Sơn', 'KCN Nam Sơn - Hạp Lĩnh']
FIELDS = ['kcn_name', 'address', 'planned_area_ha', 'investor', 'operational_status', 'location_description']


def norm(value):
    value = unicodedata.normalize('NFD', value.lower().replace('đ', 'd'))
    value = ''.join(c for c in value if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]+', ' ', value).strip()


def identity(value):
    return norm(value).replace('khu cong nghiep ', 'kcn ', 1)


def clean(value):
    return re.sub(r'\s+', ' ', value).strip()


def html_text(value):
    soup = BeautifulSoup(value or '', 'html.parser')
    for tag in soup.select('script, style'):
        tag.decompose()
    # Inline <b>/<span> must not split labels and their values.
    for tag in soup.select('p, div, li, h1, h2, h3, br, tr'):
        tag.insert_before('\n')
        tag.insert_after('\n')
    return '\n'.join(clean(x) for x in soup.get_text(' ', strip=False).splitlines() if clean(x))


def payloads(html):
    """Read JSON arguments without evaluating JavaScript."""
    result = []
    if html.lstrip().startswith('{'):
        data = json.loads(html)
        return [data] if isinstance(data, dict) and 'items' in data else []
    for match in re.finditer(r'renderListByCategoryPage\s*\(', html):
        data, _ = json.JSONDecoder().raw_decode(html[match.end():].lstrip())
        if isinstance(data, dict) and 'items' in data:
            result.append(data)
    return result


def page_url(base, page, size):
    """Parameters confirmed in /o/bn.portal.news/js/news.js:getPage_new."""
    parts = urlparse(base)
    query = dict(parse_qsl(parts.query, keep_blank_values=True))
    query.update(pageNum=str(page), recordPerPage=str(size), keyword='')
    return urlunparse(parts._replace(query=urlencode(query)))


def allowed(url):
    p = urlparse(url)
    return p.scheme in ('http', 'https') and p.netloc == urlparse(INDEX).netloc


class Crawler:
    def __init__(self, direct=False):
        self.session = requests.Session()
        self.session.trust_env = not direct
        self.session.headers['User-Agent'] = 'RedRiverBargeLink-research/1.0'
        self.errors, self.manifest, self.pages = [], [], []
        self.cache = ROOT / 'data/collection/kcn_bac_ninh_cu_evidence'
        self.cache.mkdir(parents=True, exist_ok=True)

    def get(self, url):
        if not allowed(url):
            self.errors.append(dict(url=url, error='Rejected off-site URL'))
            return None
        for attempt in range(3):
            try:
                r = self.session.get(url, timeout=30)
                r.raise_for_status()
                if not allowed(r.url):
                    raise ValueError('Off-site redirect')
                r.encoding = 'utf-8'
                stamp = datetime.now(timezone.utc).isoformat(timespec='seconds')
                filename = hashlib.sha256(url.encode()).hexdigest()[:16] + '.html'
                (self.cache / filename).write_bytes(r.content)
                self.manifest.append(dict(url=url, final_url=r.url, accessed_at=stamp,
                                          sha256=hashlib.sha256(r.content).hexdigest(), snapshot=filename))
                time.sleep(0.3)
                return r.text, stamp
            except (requests.RequestException, ValueError) as exc:
                if attempt == 2:
                    self.errors.append(dict(url=url, error=str(exc)))
                else:
                    time.sleep(attempt + 1)
        return None

    def discover(self):
        pending, seen, items = [INDEX], set(), {}
        while pending and len(seen) < 100:
            url = pending.pop(0)
            if url in seen:
                continue
            seen.add(url)
            response = self.get(url)
            if response is None:
                continue
            html, _ = response
            try:
                datasets = payloads(html)
            except ValueError as exc:
                self.errors.append(dict(url=url, error='Invalid source JSON: ' + str(exc)))
                continue
            if not datasets:
                self.errors.append(dict(url=url, error='No category payload found'))
            for data in datasets:
                self.pages.append({k: data.get(k) for k in ['viewAllURL', 'totalPageNum', 'currentPageNum', 'loadPageURL']})
                for item in data['items']:
                    if identity(item.get('title', '')) in {identity(t) for t in TARGETS}:
                        items[item['urlDetail']] = {**item, '_listing_url': url}
                if data.get('totalPageNum', 1) > data.get('currentPageNum', 1):
                    next_url = data.get('loadPageURL')
                    if next_url and allowed(urljoin(url, next_url)):
                        next_url = page_url(urljoin(url, next_url), data['currentPageNum'] + 1, data['recordPerPage'])
                        if next_url not in seen:
                            pending.append(next_url)
                        else:
                            self.errors.append(dict(url=url, error='Pagination URL repeated; manual review required'))
                    else:
                        self.errors.append(dict(url=url, error='Multiple pages without loadPageURL; manual review required'))
            soup = BeautifulSoup(html, 'html.parser')
            for a in soup.select('a[rel~=next], .pagination a[href], .lfr-pagination a[href]'):
                href = urljoin(url, a['href'])
                if allowed(href) and href not in seen and href not in pending:
                    pending.append(href)
        if pending:
            self.errors.append(dict(url=INDEX, error='Pagination limit reached'))
        return list(items.values())


def extract(summary, content):
    lines = [clean(x) for x in content.splitlines() if clean(x)]
    result, evidence, notes = {}, {}, []
    # Corporate/contact addresses must not become a park address.
    for line in lines:
        m = re.search(r'Địa chỉ tại KCN[^:]*:\s*(.+)', line, re.I)
        if m:
            result['address'] = m[1]; evidence['address'] = line
    investors = []
    for i, line in enumerate(lines):
        m = re.search(r'Chủ đầu tư(?:\s+cơ\s+sở hạ tầng)?(?:\s+\d+)?\s*:\s*(.*)', line, re.I)
        if m:
            value = m[1] or (lines[i + 1] if i + 1 < len(lines) else '')
            if value and not re.match(r'(?:-\s*)?(?:\d+\.\d+\.\s*)?Chủ đầu tư', value, re.I):
                investors.append(value)
                evidence.setdefault('investor', []).append(line + (' ' + value if not m[1] else ''))
        if re.search('CÔNG TY ĐẦU TƯ PHÁT TRIỂN HẠ TẦNG', line, re.I) and i + 1 < len(lines):
            investors.append(lines[i + 1]); evidence['investor'] = [line, lines[i + 1]]
    if investors:
        result['investor'] = '; '.join(dict.fromkeys(investors))
    for i, line in enumerate(lines):
        m = re.match(r'(?:\d+\.\s*)?Vị trí(?: địa lý)?\s*:?\s*(.*)', line, re.I)
        if m:
            block = [m[1]] if m[1] else []
            for following in lines[i + 1:]:
                if re.match(r'(?:\d+[.)]|[IVX]+\.)\s', following):
                    break
                block.append(following)
            if block:
                result['location_description'] = clean(' '.join(block))
                evidence['location_description'] = result['location_description']
                address = re.search(r'thuộc (các xã .+?tỉnh Bắc Ninh)', result['location_description'], re.I)
                if address:
                    result['address'] = address[1]
                    evidence['address'] = result['location_description']
                break
    area_lines = [clean(x) for x in summary.splitlines() if re.search(r'\bha\b', x, re.I)]
    in_scale = False
    for line in lines:
        if re.match(r'\d+\.\s*Quy mô', line, re.I):
            in_scale = True
        elif re.match(r'\d+\.\s', line):
            in_scale = False
        if in_scale:
            area_lines.append(line)
    # Explicit industrial portion takes priority over a mixed industrial/urban total.
    industrial = []
    for line in area_lines:
        industrial.extend(re.findall(r'trong đó KCN\s*(?:là\s*)?([\d.,]+)\s*ha', line, re.I))
    if industrial:
        area_candidates = industrial
    else:
        area_candidates = [n for line in area_lines for n in re.findall(r'([\d]+(?:[.,]\d+)*)\s*ha\b', line, re.I)]
    values = set()
    for num in area_candidates:
        num = num.replace('.', '') if re.fullmatch(r'\d{1,3}(?:\.\d{3})+', num) else num
        values.add(num.replace(',', '.'))
    if len(values) == 1:
        result['planned_area_ha'] = next(iter(values))
        evidence['planned_area_ha'] = list(dict.fromkeys(area_lines))
    elif values:
        notes.append('AREA_AMBIGUOUS: ' + '; '.join(sorted(values)) + ' ha; see area_evidence')
    for line in lines:
        m = re.search(r'(?:Tình trạng hoạt động|Tình trạng|Trạng thái)\s*:\s*(.+)', line, re.I)
        if m:
            result['operational_status'] = m[1]; evidence['operational_status'] = line
    return result, evidence, notes, list(dict.fromkeys(area_lines))


def write_csv(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('w', encoding='utf-8-sig', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=list(rows[0]))
        writer.writeheader(); writer.writerows(rows)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--direct', action='store_true')
    args = parser.parse_args()
    crawler = Crawler(args.direct)
    items = crawler.discover()
    rows, audit = [], []
    for index, target in enumerate(TARGETS, 1):
        row = dict(node_id=f'KCN{index:03}', kcn_name=target, old_province_scope='Bắc Ninh cũ')
        row.update({f: '' for f in FIELDS if f != 'kcn_name'})
        row.update(representative_gate='', latitude='', longitude='', source_url='', category_source_url='', accessed_at='',
                   raw_excerpt='', area_evidence='', verification_status='PENDING_HUMAN_REVIEW',
                   field_verification='{}', missing_fields='', review_notes='', osm_status='PENDING_SEPARATE_OSM_LOOKUP')
        matches = [x for x in items if identity(x['title']) == identity(target)]
        notes, evidence = [], {}
        if len(matches) != 1:
            notes.append(f'Expected one source article, found {len(matches)}')
            crawler.errors.append(dict(url=INDEX, error=target + ': ' + notes[-1]))
        else:
            item = matches[0]
            row['source_url'] = item['urlDetail']
            row['category_source_url'] = item['_listing_url']
            response = crawler.get(item['urlDetail'])
            if response:
                html, row['accessed_at'] = response
                soup = BeautifulSoup(html, 'html.parser')
                title, body = soup.select_one('h1.title'), soup.select_one('#contentDetail')
                if title and body and identity(title.get_text(' ', strip=True)) == identity(target):
                    content, summary = html_text(str(body)), html_text(item.get('summary', ''))
                    values, evidence, notes, areas = extract(summary, content)
                    row.update(values)
                    evidence['kcn_name'] = title.get_text(' ', strip=True)
                    row['raw_excerpt'] = evidence['kcn_name'] + '\n[Category summary]\n' + summary + '\n[Detail #contentDetail]\n' + content
                    row['area_evidence'] = '\n'.join(areas)
                    row['verification_status'] = 'PARTIALLY_VERIFIED'
                else:
                    notes.append('Detail title/content selector mismatch; no fields verified')
                    crawler.errors.append(dict(url=item['urlDetail'], error=notes[-1]))
            else:
                notes.append('Detail fetch failed; no fields verified')
        statuses = {f: ('VERIFIED' if row[f] and f in evidence else 'MISSING') for f in FIELDS}
        if any(n.startswith('AREA_AMBIGUOUS') for n in notes):
            statuses['planned_area_ha'] = 'PENDING_HUMAN_REVIEW'
        row['field_verification'] = json.dumps(statuses, ensure_ascii=False)
        row['missing_fields'] = '; '.join(f for f in FIELDS if not row[f])
        row['review_notes'] = '; '.join(notes)
        rows.append(row)
        for field, quote in evidence.items():
            audit.append(dict(node_id=row['node_id'], field=field, value=row[field], status=statuses[field],
                              source_url=row['source_url'], category_source_url=row.get('category_source_url', ''),
                              accessed_at=row['accessed_at'], evidence=quote))
        print(target, statuses)
    write_csv(ROOT / 'data/raw/kcn_bac_ninh_cu.csv', rows)
    report = dict(records=len(rows), detail_records=sum(bool(r['raw_excerpt']) for r in rows),
                  complete_fields={f: sum(bool(r[f]) for r in rows) for f in FIELDS}, verified_values=len(audit),
                  errors=crawler.errors, pagination=crawler.pages,
                  missing_by_record=[dict(node_id=r['node_id'], name=r['kcn_name'], missing=r['missing_fields'], notes=r['review_notes']) for r in rows],
                  verification_definition=__doc__, evidence=audit, requests=crawler.manifest)
    (ROOT / 'data/collection/kcn_bac_ninh_cu_report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf-8')
    write_csv(ROOT / 'data/collection/kcn_bac_ninh_cu_osm_queue.csv', [dict(
        node_id=r['node_id'], kcn_name=r['kcn_name'], query=r['kcn_name'] + ', Bắc Ninh, Vietnam',
        osm_type='', osm_id='', osm_url='', representative_gate='', latitude='', longitude='',
        status='PENDING_SEPARATE_OSM_LOOKUP',
        instruction='Find boundary and explicit entrance separately; verify truck access manually; never use centroid as logistics gate') for r in rows])
    print(json.dumps({k: report[k] for k in ['records', 'detail_records', 'complete_fields', 'verified_values', 'errors']}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
