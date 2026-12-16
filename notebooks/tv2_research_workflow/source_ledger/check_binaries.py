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
    """Second pass for binary sources (PDF/PNG): re-download, hash, compare with stored evidence,
    and text-check quotes where the PDF has a text layer. Files saved to live_evidence/ (not in data/)."""
    import csv, hashlib, io, re, sys, time, html, unicodedata
    import requests
    HERE = OUTPUT; ROOT = REPOSITORY
    UA = "Mozilla/5.0 (compatible; source-recheck/1.0)"
    (HERE/"live_evidence").mkdir(exist_ok=True)
    def norm(s):
        s = html.unescape(s or ""); s = unicodedata.normalize("NFKC", s).lower()
        return re.sub(r"[\s \*\|_`]+", " ", s).strip()
    live = list(csv.DictReader(open(HERE/"live_recheck.csv", encoding="utf-8-sig")))
    led = {r["source_url"]: r for r in csv.DictReader(open(HERE/"source_ledger.csv", encoding="utf-8-sig"))}
    rows = list(csv.DictReader(open(HERE/"registry_row_checks.csv", encoding="utf-8-sig")))
    quotes = {}
    for r in rows:
        if r["source_url"].startswith("http") and r["quote"] and r["source_type"] != "derived": quotes.setdefault(r["source_url"], []).append(r["quote"])
    out = []
    import pdfplumber
    for v in live:
        if v["result"] != "LIVE_OK_BINARY_NOT_TEXT_CHECKED": continue
        u = v["source_url"]; time.sleep(1.5)
        resp = guarded_get(u, headers={"User-Agent": UA}, timeout=60); body = resp.content
        sha = hashlib.sha256(body).hexdigest()
        name = re.sub(r"[^A-Za-z0-9._-]+", "_", u.split("?")[0].rsplit("/", 1)[-1])[:70] or "file"
        (HERE/"live_evidence"/f"{sha[:10]}_{name}").write_bytes(body)
        stored = [ROOT/e.strip() for e in led.get(u, {}).get("evidence_files", "").split(";") if e.strip()]
        same = [str(p.relative_to(ROOT)).replace("\\", "/") for p in stored if p.is_file() and hashlib.sha256(p.read_bytes()).hexdigest() == sha]
        text = ""; hit = tot = ""
        if body[:4] == b"%PDF":
            try:
                with pdfplumber.open(io.BytesIO(body)) as pdf: text = norm("\n".join((pg.extract_text() or "") for pg in pdf.pages))
            except Exception: text = ""
        if text:
            qs = quotes.get(u, []); tot = len(qs); hit = sum(1 for q in qs if norm(q) in text)
        out.append({"source_url": u, "http_status": resp.status_code, "bytes": len(body), "live_sha256": sha, "identical_to_stored_evidence": ";".join(same) or "NO",
                    "pdf_text_layer": bool(text), "quotes_tested": tot, "quotes_found": hit, "saved_as": f"live_evidence/{sha[:10]}_{name}"})
        print(resp.status_code, len(body), bool(text), tot, hit, "SAME" if same else "diff", u[:90], flush=True)
    with open(HERE/"binary_recheck.csv", "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(out[0].keys())); w.writeheader(); w.writerows(out)

if __name__=='__main__':main()
