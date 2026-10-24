"""Fetch public geospatial evidence once; no writes to crawler originals.
python data/geospatial/collect_sources.py --direct
"""
import argparse
import hashlib
import json
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
from urllib.robotparser import RobotFileParser
import requests

BASE = Path(__file__).resolve().parent
UA = 'RedRiverBargeLink-research/1.0'
QUERY = r'''[out:json][timeout:25];
(nwr(20.6,105.8,21.4,107.1)[landuse=industrial];
nwr(20.6,105.8,21.4,107.1)[industrial=port];
nwr(20.6,105.8,21.4,107.1)[landuse=port];
nwr(20.6,105.8,21.4,107.1)[harbour=yes];);
out center tags;'''
PAGES = [
    'https://saigonnewport.com.vn/cang-cong-ty/tan-cang-que-vo-icd',
    'https://saigonnewport.com.vn/tin-tuc/hoat-dong-kinh-doanh/chuyen-sa-lan-dau-tien-cap-icd-tan-cang-que-vo.html',
    'https://haiphongport.com.vn/vi/tin-tuc-su-kien/chinh-thuc-cong-bo-mo-ben-cang-so-4-cang-cua-ngo-quoc-te-hai-phong-tai-lach-huyen.html',
    'https://hict.net.vn/en/news/Pages/hict-the-first-deep-water-terminal-in-the-north-of-vietnam.aspx',
    'https://hict.net.vn/en/service/Pages/barging-transport.aspx',
]


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--direct', action='store_true')
    args = p.parse_args()
    session = requests.Session()
    session.trust_env = not args.direct
    session.headers['User-Agent'] = UA
    (BASE / 'evidence').mkdir(parents=True, exist_ok=True)
    previous = json.loads((BASE / 'fetch_manifest.json').read_text(encoding='utf-8')) if (BASE / 'fetch_manifest.json').exists() else {}
    records, errors, robots = previous.get('requests', []), previous.get('errors', []), {}

    def fetch(url, params=None, kind='source'):
        try:
            r = session.get(url, params=params, timeout=(8, 35))
            stamp = datetime.now(timezone.utc).isoformat(timespec='seconds').replace('+00:00', 'Z')
            suffix = '.json' if 'json' in r.headers.get('Content-Type', '') else '.txt' if kind == 'robots' else '.html'
            filename = hashlib.sha256(r.url.encode()).hexdigest()[:16] + suffix
            path = BASE / 'evidence' / filename
            path.write_bytes(r.content)
            record = dict(url=r.url, accessed_at=stamp, http_status=r.status_code, kind=kind,
                          evidence_file=path.relative_to(BASE.parents[1]).as_posix(),
                          sha256=hashlib.sha256(r.content).hexdigest())
            records.append(record)
            print(r.status_code, r.url[:140], len(r.content), flush=True)
            if r.status_code >= 400:
                errors.append(dict(url=r.url, error=f'HTTP {r.status_code}'))
                return None
            return r
        except requests.RequestException as exc:
            errors.append(dict(url=url, error=str(exc)))
            print('ERROR', url, str(exc)[:100], flush=True)
            return None

    def check_robots(url, api=False):
        parsed = urlparse(url)
        base = f'{parsed.scheme}://{parsed.netloc}'
        if base not in robots:
            response = fetch(base + '/robots.txt', kind='robots')
            if response is None:
                if records and records[-1]['url'] == base + '/robots.txt' and records[-1]['http_status'] == 404:
                    parser = RobotFileParser()
                    parser.parse([])
                    robots[base] = parser
                else:
                    robots[base] = None
            else:
                parser = RobotFileParser()
                parser.parse(response.text.splitlines())
                robots[base] = parser
        policy = robots[base]
        # API use was explicitly requested; record unknown robots policy separately.
        if policy is None:
            if not api:
                errors.append(dict(url=url, error='Robots unavailable: skipped HTML collection'))
            return api
        if not policy.can_fetch(UA, url):
            errors.append(dict(url=url, error='Robots disallow'))
            return False
        return True

    for endpoint in ['https://overpass.private.coffee/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']:
        if check_robots(endpoint, api=True):
            response = fetch(endpoint, params={'data': QUERY}, kind='overpass')
            if response is not None:
                try:
                    data = response.json()
                    if 'elements' in data and not data.get('remark'):
                        (BASE / 'overpass_result.json').write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
                        break
                    errors.append(dict(url=response.url, error='Incomplete Overpass response'))
                except ValueError:
                    errors.append(dict(url=response.url, error='Non-JSON Overpass response'))
    for url in PAGES:
        if any(r['url'] == url and r['http_status'] == 200 for r in records):
            continue
        if check_robots(url):
            fetch(url)
    (BASE / 'query.overpassql').write_text(QUERY, encoding='utf-8')
    (BASE / 'fetch_manifest.json').write_text(json.dumps(dict(requests=records, errors=errors), ensure_ascii=False, indent=2), encoding='utf-8')


if __name__ == '__main__':
    main()
