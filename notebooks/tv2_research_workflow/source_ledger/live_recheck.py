"""Historical refresh utility: explicit new output directory; no execution on import."""
import argparse
from pathlib import Path
import shutil

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output-dir',type=Path,required=True)
    parser.add_argument('--refresh-network',action='store_true',required=True,help='Explicit public-source refresh; robots policy still applies')
    args=parser.parse_args()
    source=Path(__file__).resolve().parent
    repository=next(p for p in source.parents if (p/'data/research').is_dir())
    output=args.output_dir.resolve()
    if not output.is_relative_to(repository/'.cache'):
        parser.error('Use a new output directory under repository .cache; historical files are immutable.')
    if output.exists():parser.error('Output directory already exists; refusing overwrite.')
    shutil.copytree(source,output,ignore=shutil.ignore_patterns('__pycache__','*.py'))
    refresh(output,repository)


def refresh(OUTPUT, REPOSITORY):
    import sys
    sys.path.insert(0,str(Path(__file__).resolve().parent))
    from refresh_policy import guarded_get
    """Re-fetch each public source URL once (robots.txt honoured, 1.5 s spacing).
    Skips *.bacninh.gov.vn (blocks bots; manual collection only - AGENTS.md s.5) and google.com
    (user-verified coordinates).  Output: live_recheck.csv.  Network read-only; writes nothing else."""
    import csv, hashlib, html, re, sys, time, unicodedata, urllib.parse, urllib.robotparser, datetime as dt
    import requests
    HERE = OUTPUT
    UA = "Mozilla/5.0 (compatible; source-recheck/1.0)"
    def norm(s):
        s = html.unescape(s or ""); s = unicodedata.normalize("NFKC", s).lower(); s = re.sub(r"</?[A-Za-z][^<>]*>", " ", s)
        return re.sub(r"[\s \*\|_`]+", " ", s).strip()
    ledger = list(csv.DictReader(open(HERE/"source_ledger.csv", encoding="utf-8-sig")))
    rows = list(csv.DictReader(open(HERE/"registry_row_checks.csv", encoding="utf-8-sig")))
    quotes = {}
    for r in rows:
        if r["source_url"].startswith("http") and r["quote"] and r["source_type"] != "derived":
            quotes.setdefault(r["source_url"].split("#")[0], []).append(r["quote"])
    robots = {}
    def allowed(url):
        h = urllib.parse.urlparse(url); base = f"{h.scheme}://{h.netloc}"
        if base not in robots:
            rp = urllib.robotparser.RobotFileParser(); 
            try:
                resp = guarded_get(base + "/robots.txt", headers={"User-Agent": UA}, timeout=20)
                if resp.status_code == 200: rp.parse(resp.text.splitlines())
                else: rp.parse([])   # no/forbidden robots file -> treat per status below
                robots[base] = (rp, resp.status_code)
            except Exception as e:
                robots[base] = (None, f"ERR {type(e).__name__}")
        rp, st = robots[base]
        if rp is None: return False, st
        if st == 401 or st == 403: return False, st
        return rp.can_fetch(UA, url), st
    out = []
    for L in ledger:
        u = L["source_url"]; host = L["host"]
        rec = {"source_url": u, "host": host, "tier": L["tier"], "checked_at_utc": "", "robots_status": "", "robots_allows": "",
               "http_status": "", "final_url": "", "content_type": "", "bytes": "", "body_sha256": "", "quotes_total": len(quotes.get(u, [])), "quotes_found_live": "", "result": ""}
        if host.endswith("bacninh.gov.vn"): rec["result"] = "SKIPPED_MANUAL_ONLY_BLOCKS_BOTS"
        elif host in ("www.google.com",): rec["result"] = "SKIPPED_USER_VERIFIED_COORDINATE"
        elif u.startswith("local-graph://") or not u.startswith("http"): rec["result"] = "SKIPPED_NOT_WEB"
        else:
            ok, st = allowed(u); rec["robots_status"] = st; rec["robots_allows"] = ok
            if not ok: rec["result"] = "SKIPPED_ROBOTS_DISALLOW_OR_BLOCKED"
            else:
                time.sleep(1.5)
                try:
                    resp = guarded_get(u, headers={"User-Agent": UA, "Accept-Language": "vi,en;q=0.8"}, timeout=40, allow_redirects=True)
                    rec["checked_at_utc"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
                    rec.update(http_status=resp.status_code, final_url=resp.url, content_type=resp.headers.get("content-type","")[:60], bytes=len(resp.content), body_sha256=hashlib.sha256(resp.content).hexdigest())
                    if resp.status_code == 200:
                        qs = quotes.get(u, [])
                        if "text" in rec["content_type"] or "json" in rec["content_type"]:
                            body = norm(resp.text); hit = sum(1 for q in qs if norm(q) in body)
                            rec["quotes_found_live"] = hit
                            rec["result"] = "LIVE_OK_ALL_QUOTES_FOUND" if qs and hit == len(qs) else ("LIVE_OK_SOME_QUOTES_MISSING" if qs and hit else ("LIVE_OK_NO_QUOTE_TO_TEST" if not qs else "LIVE_OK_QUOTES_NOT_FOUND"))
                        else: rec["result"] = "LIVE_OK_BINARY_NOT_TEXT_CHECKED"
                    else: rec["result"] = f"HTTP_{resp.status_code}"
                except Exception as e:
                    rec["checked_at_utc"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"); rec["result"] = "ERROR_" + type(e).__name__
        out.append(rec); print(rec["result"], u[:100], flush=True)
    with open(HERE/"live_recheck.csv", "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(out[0].keys())); w.writeheader(); w.writerows(out)

if __name__=='__main__':main()
