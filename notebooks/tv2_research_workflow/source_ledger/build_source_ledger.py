"""Historical refresh utility: explicit new output directory; no execution on import."""
import argparse
from pathlib import Path
import shutil

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output-dir',type=Path,required=True)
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
    """Offline ledger refresh into the explicitly selected new cache directory.
    Never edits data or historical ledgers; network refresh is a separate CLI.
    """
    import csv, glob, hashlib, html, json, math, re, sys, unicodedata, urllib.parse, datetime as dt

    ROOT = next(p for p in Path(__file__).resolve().parents if (p / "data/research").is_dir())
    OUT = OUTPUT
    R = ROOT / "data/research"

    def rd(p):
        return list(csv.DictReader(open(p, encoding="utf-8-sig", newline="")))

    def sha_file(p):
        return hashlib.sha256(Path(p).read_bytes()).hexdigest()

    def norm(s: str) -> str:
        s = html.unescape(s or "")
        s = unicodedata.normalize("NFKC", s).lower()
        s = re.sub(r"</?[A-Za-z][^<>]*>", " ", s)
        s = re.sub(r"[\s\u00a0\*\|_`]+", " ", s)
        return s.strip()

    _cache: dict[str, str | None] = {}
    def evidence_text(rel: str):
        if rel in _cache: return _cache[rel]
        p = ROOT / rel
        txt = None
        if p.is_file():
            suf = p.suffix.lower()
            try:
                if suf == ".pdf":
                    import pdfplumber
                    with pdfplumber.open(p) as pdf:
                        txt = "\n".join((pg.extract_text() or "") for pg in pdf.pages)
                elif suf in (".png", ".jpg", ".jpeg", ".zip"):
                    txt = None
                else:
                    raw = p.read_bytes()
                    if raw[:2] == bytes([0x1f, 0x8b]):  # evidence stored gzip-compressed as received
                        import gzip; raw = gzip.decompress(raw)
                    txt = raw.decode("utf-8", errors="replace")
                    if suf == ".json":
                        try: txt = json.dumps(json.loads(txt), ensure_ascii=False)
                        except Exception: pass
            except Exception:
                txt = None
        _cache[rel] = None if txt is None else norm(txt)
        return _cache[rel]

    # ---- publisher classification (explicit, reviewable policy) -----------------
    # tier A = cơ quan nhà nước / nhà khai thác cảng-ICD chính thức / bảng giá niêm yết chính thức
    # tier B = hãng tàu - công ty vận tải lớn, trang chính thức của công ty
    # tier C = bài viết/blog thương mại thứ cấp (chỉ tham khảo; confidence tối đa medium/low)
    # tier O = dữ liệu mở cộng đồng (OpenStreetMap)   tier U = nhập tay của người dùng (Google Maps)
    PUBLISHERS = {
     "bqlckcn.bacninh.gov.vn": ("A", "Ban quản lý các KCN tỉnh Bắc Ninh (cơ quan nhà nước)", "Cổng thông tin chặn bot -> thu thủ công, không crawler"),
     "hict.net.vn": ("A", "HICT – Cảng Tân Cảng-Hải Phòng (nhà khai thác cảng, trang chính thức)", ""),
     "eport.hict.net.vn": ("A", "HICT ePort (thông báo chính thức)", ""),
     "saigonnewport.com.vn": ("A", "Tổng công ty Tân Cảng Sài Gòn (nhà khai thác ICD Quế Võ)", ""),
     "haiphongport.com.vn": ("A", "Cảng Hải Phòng (nhà khai thác, trang chính thức)", ""),
     "files.petrolimex.com.vn": ("A", "Petrolimex (bảng giá nhiên liệu niêm yết chính thức)", ""),
     "baochinhphu.vn": ("A", "Báo Chính phủ (cơ quan ngôn luận Chính phủ; bài báo, không phải văn bản pháp luật)", "Bài báo dẫn văn bản; cần văn bản gốc để dùng làm căn cứ pháp lý"),
     "xaydungchinhsach.chinhphu.vn": ("A", "Cổng thông tin chính sách Chính phủ (bài báo)", "Bài báo dẫn văn bản; cần văn bản gốc"),
     "www.msc.com": ("B", "MSC (hãng tàu lớn, biểu phí địa phương chính thức)", ""),
     "www.cma-cgm.com": ("B", "CMA CGM (hãng tàu lớn, tài liệu chính thức)", ""),
     "namduongjsc.com.vn": ("B", "Công ty Nam Dương (nhà khai thác sà lan, website công ty)", ""),
     "mlc-ttl.com": ("B", "Công ty vận tải container TTL (website công ty, bảng giá tham khảo)", "Giá niêm yết thương mại, không phải biểu giá có hiệu lực pháp lý"),
     "antvina.com": ("C", "ANT (website công ty logistics; bài viết/blog)", "Thứ cấp: chỉ tham khảo, năm 2025"),
     "vantaihaiphong.com.vn": ("C", "Công ty vận tải (website công ty; bài viết giá tham khảo vùng)", "Thứ cấp: bảng không rõ mẫu số, chỉ tham khảo"),
     "hlshipping.com": ("C", "HL Shipping (website công ty; bài mô phỏng bài toán)", "Ví dụ minh họa, không phải báo giá"),
     "congbao.haiphong.gov.vn": ("A", "Công báo Hải Phòng (UBND/HĐND TP Hải Phòng, văn bản nhà nước)", ""),
     "dbndhaiphong.gov.vn": ("A", "Đoàn ĐBQH & HĐND TP Hải Phòng (nghị quyết HĐND)", ""),
     "hhit.com.vn": ("A", "HHIT – Cảng Hateco Hải Phòng (nhà khai thác, tài liệu chính thức)", "Ví dụ booking 2025, không phải HICT; loại khỏi lịch thực"),
     "hoatieulogistics.vn": ("C", "Website logistics (bài mô phỏng chi phí xe/sà lan)", "Chi phí xe giả định của simulator – KHÔNG dùng làm giá"),
     "www.container-transportation.com": ("C", "Website dịch vụ vận tải (trang quảng bá)", "Chỉ tìm thấy qua search; không có số liệu dùng"),
     "download.bbbike.org": ("O", "OpenStreetMap extract (BBBike) – dữ liệu mở cộng đồng, ODbL", "Dùng cho graph đường bộ; tag hạn chế chưa kiểm hiện trường"),
     "www.google.com": ("U", "Google Maps – điểm do người dùng chọn và xác thực", "Người dùng xác nhận; không kiểm lại theo yêu cầu"),
    }

    def host(u: str) -> str:
        return urllib.parse.urlparse(u).netloc.lower()

    # ---- 1. gather every source row ------------------------------------------------
    rows = []  # one record per registry row that carries a URL or evidence
    def add(origin, r, **kw):
        d = {k: r.get(k, "") for k in ("source_id","param_id","value","unit","source_url","accessed_at","published_at","effective_at","quote","evidence_file","source_type","status","confidence_level","note")}
        d["origin"] = origin; d.update(kw); rows.append(d)

    reg_files = ["data/source_registry.csv"] + sorted(
        str(p.relative_to(ROOT)).replace("\\","/") for p in (R).glob("*/source_registry.csv"))
    reg_files += sorted(str(p.relative_to(ROOT)).replace("\\","/") for p in (ROOT/"data/validation/identity").glob("*source_registry.csv"))
    for f in reg_files:
        for r in rd(ROOT / f):
            add(f, r)

    # ---- 2. per-row checks ----------------------------------------------------------
    def num_tokens(v: str):
        return re.findall(r"\d+(?:[.,]\d+)*", v or "")

    def num_in_quote(value, quote):
        if not value: return None
        try: float(value)
        except ValueError: return None
        q = re.sub(r"[.,\s]", "", quote)
        v = str(value).rstrip("0").rstrip(".") if "." in str(value) else str(value)
        cand = {str(value), v, v.replace(".", ""), str(int(float(value))) if float(value).is_integer() else str(value)}
        cand |= {str(round(float(value)*100)), str(round(float(value)*100))+"%"}
        return any(c and (c in quote or re.sub(r"[.,\s]", "", c) in q) for c in cand)

    for d in rows:
        d["tier"] = PUBLISHERS.get(host(d["source_url"]), ("", "", ""))[0] if d["source_url"] else ""
        ev = d["evidence_file"]
        d["evidence_exists"] = "" if not ev else str((ROOT / ev).is_file()).lower()
        d["quote_in_evidence"] = ""
        d["quote_check_note"] = ""
        if d["source_type"] in ("synthetic",):
            d["quote_check_note"] = "synthetic: không có nguồn web"
            continue
        if d["source_type"] == "derived" and not d["source_url"]:
            d["quote_check_note"] = "derived/local: không có URL web"
        if d["source_type"] == "derived" and (not d["source_url"] or "bbbike" in d["source_url"] or d["source_url"].startswith("local-graph://")):
            d["quote_in_evidence"] = "DERIVED_LOCAL_NOT_WEB"
        elif ev and d["quote"]:
            t = evidence_text(ev)
            if not t:
                d["quote_in_evidence"] = "NO_TEXT_LAYER_MANUAL_READ_REQUIRED"
            else:
                q = norm(d["quote"])
                if q in t: d["quote_in_evidence"] = "PASS"
                else:
                    toks = [x for x in re.findall(r"\d[\d.,]*\d|\d", d["quote"]) if len(x) >= 3]
                    d["quote_in_evidence"] = "PASS_NUMERIC_TOKENS_ONLY" if toks and all(x in t for x in toks) else "FAIL"
        nm = num_in_quote(d["value"], d["quote"])
        d["number_in_quote"] = "" if nm is None else ("PASS" if nm else "WARN")

    # ---- 3. unique source documents ---------------------------------------------------
    docs: dict[str, dict] = {}
    def doc(url):
        k = url.split("#")[0]
        return docs.setdefault(k, {"source_url": k, "host": host(k), "evidence_files": set(), "origins": set(),
            "accessed_at": set(), "published_at": set(), "source_type": set(), "status": set(), "confidence": set(), "n_rows": 0, "params": set()})
    for d in rows:
        if d["source_url"].startswith("http"):
            x = doc(d["source_url"])
            x["n_rows"] += 1; x["origins"].add(d["origin"])
            for k, f in (("evidence_files","evidence_file"),("accessed_at","accessed_at"),("published_at","published_at"),("source_type","source_type"),("status","status"),("confidence","confidence_level")):
                if d[f]: x[k].add(d[f])
            if d["param_id"]: x["params"].add(d["param_id"])
    # sources tables (documents beyond registry rows)
    for f, ucol, ecol, acol, pcol in [
      ("barge-price-v1-2026-11-23/sources.csv","source_url","evidence_file","accessed_at","published_at"),
      ("handling-price-v1-2026-11-22/sources.csv","source_url","evidence_file","accessed_at","published_at"),
      ("road-price-v1-2026-11-23/sources.csv","source_url","evidence_file","accessed_at","published_at"),
      ("schedule-time-v1-2026-11-23/sources.csv","source_url","evidence_file","accessed_at",None),
      ("capacity-v1-2026-11-23/source_documents.csv","source_url","evidence_file","accessed_at",None)]:
        for r in rd(R / f):
            if not r.get(ucol, "").startswith("http"): continue
            x = doc(r[ucol]); x["origins"].add("data/research/" + f)
            if r.get(ecol): x["evidence_files"].add(r[ecol])
            if r.get(acol): x["accessed_at"].add(r[acol])
            if pcol and r.get(pcol): x["published_at"].add(r[pcol])
            for k, fld in (("source_type","source_type"),("status","status"),("confidence","confidence_level")):
                if r.get(fld): x[k].add(r[fld])
            x.setdefault("doc_ids", set()).add(r.get("doc_id") or r.get("source_id") or Path(r.get("evidence_file","")).name)

    # integrity of evidence bytes against recorded sha256
    recorded_sha = {}
    for f, col_e, col_s in [("barge-price-v1-2026-11-23/sources.csv","evidence_file","evidence_sha256"),
            ("handling-price-v1-2026-11-22/sources.csv","evidence_file","sha256"),
            ("road-price-v1-2026-11-23/sources.csv","evidence_file","sha256"),
            ("schedule-time-v1-2026-11-23/sources.csv","evidence_file","evidence_sha256"),
            ("capacity-v1-2026-11-23/source_documents.csv","evidence_file","sha256")]:
        for r in rd(R / f):
            if r.get(col_e) and r.get(col_s): recorded_sha[r[col_e]] = r[col_s]

    sha_checks = []
    for rel, rec in sorted(recorded_sha.items()):
        p = ROOT / rel
        if not p.is_file(): sha_checks.append((rel, rec, "", "MISSING_FILE")); continue
        now = sha_file(p)
        sha_checks.append((rel, rec, now, "PASS" if now == rec else "MISMATCH"))

    # ---- 4. write outputs ------------------------------------------------------------
    def w(name, header, data):
        with open(OUT / name, "w", encoding="utf-8-sig", newline="") as fh:
            wr = csv.writer(fh); wr.writerow(header); wr.writerows(data)

    ledger = []
    for u, x in sorted(docs.items(), key=lambda kv: (PUBLISHERS.get(kv[1]["host"], ("Z",))[0], kv[0])):
        tier, publisher, caveat = PUBLISHERS.get(x["host"], ("?", "CHƯA PHÂN LOẠI", ""))
        ev = sorted(x["evidence_files"])
        ledger.append([u, x["host"], tier, publisher, caveat, "; ".join(sorted(x["source_type"])), "; ".join(sorted(x["status"])),
            "; ".join(sorted(x["confidence"])), "; ".join(sorted(x["published_at"])), "; ".join(sorted(x["accessed_at"])),
            x["n_rows"], "; ".join(ev), "; ".join(sorted(x["origins"])), "; ".join(sorted(x["params"]))[:400]])
    w("source_ledger.csv", ["source_url","host","tier","publisher","caveat","source_type","status","confidence_level","published_at","accessed_at_utc","registry_rows","evidence_files","where_recorded","param_ids"], ledger)
    w("evidence_sha256_check.csv", ["evidence_file","recorded_sha256","recomputed_sha256","result"], sha_checks)
    qcols = ["origin","source_id","param_id","value","unit","source_url","accessed_at","tier","source_type","status","confidence_level","evidence_file","evidence_exists","quote_in_evidence","number_in_quote","quote","quote_check_note"]
    w("registry_row_checks.csv", qcols, [[d.get(c, "") for c in qcols] for d in rows if d["source_type"] != "synthetic" and not (d["source_type"] == "derived" and not d["source_url"] and not d["evidence_file"])])

    summary = {
      "registry_files": len(reg_files), "registry_rows_total": len(rows),
      "rows_with_web_url": sum(1 for d in rows if d["source_url"].startswith("http")),
      "unique_urls": len(docs), "evidence_sha_checked": len(sha_checks),
      "evidence_sha_pass": sum(1 for s in sha_checks if s[3] == "PASS"),
      "quote_check": {k: sum(1 for d in rows if d["quote_in_evidence"] == k) for k in ("PASS","PASS_NUMERIC_TOKENS_ONLY","FAIL","NO_TEXT_LAYER_MANUAL_READ_REQUIRED","DERIVED_LOCAL_NOT_WEB")},
      "web_rows_missing_url": sum(1 for d in rows if d["source_type"] in ("official","company_web","article") and not d["source_url"].startswith("http")),
      "web_rows_missing_accessed_at": sum(1 for d in rows if d["source_type"] in ("official","company_web","article") and not d["accessed_at"]),
    }
    (OUT / "audit_summary.json").write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))

    # ---- 5. coordinate ledger ------------------------------------------------------------
    def hav_m(a, b, c, d):
        p = math.pi / 180; x = math.sin((c-a)*p/2)**2 + math.cos(a*p)*math.cos(c*p)*math.sin((d-b)*p/2)**2
        return 2 * 6371008.8 * math.asin(math.sqrt(x))

    old = {}
    for r in rd(ROOT / "data/processed/nodes_candidates.csv"):
        old[r["node_id"]] = (r["latitude"], r["longitude"], "data/processed/nodes_candidates.csv", r.get("coordinate_type",""), r.get("note",""))
    for r in rd(ROOT / "data/processed/logistics_node_details.csv"):
        old[r["node_id"]] = (r["latitude"], r["longitude"], "data/processed/logistics_node_details.csv", r.get("coordinate_crs",""), r.get("source_provider",""))
    BBOX = (20.6, 21.4, 105.8, 107.1)
    coords = []
    for r in rd(R / "identity-routing-v1-2026-11-22/nodes.csv"):
        nid = r["node_id"]; lat, lon = float(r["latitude"]), float(r["longitude"])
        idf = ROOT / r["identity_file"]; src_line = reason = ""
        if idf.is_file():
            txt = idf.read_text(encoding="utf-8")
            m = re.search(r"^Nguồn:\s*(.+)$", txt, re.M); src_line = m.group(1).strip() if m else ""
            m = re.search(r"^Lý do:\s*(.+)$", txt, re.M); reason = m.group(1).strip() if m else ""
        o = old.get(nid)
        shift = round(hav_m(float(o[0]), float(o[1]), lat, lon), 1) if o else ""
        coords.append([nid, r["name"], r["type"], r["coordinate_role"], f"{lat:.6f}", f"{lon:.6f}", r["coordinate_crs"],
            "Google Maps (người dùng chọn và xác thực trên bản đồ)", src_line, r["source_url"], r["decision_date"],
            r["research_approval_status"], r["verification_status"], r["logistics_ready"], r["spatial_scope"],
            reason, o[0] if o else "", o[1] if o else "", shift, str(BBOX[0] <= lat <= BBOX[1] and BBOX[2] <= lon <= BBOX[3]).lower(),
            r["identity_file"], r["coordinate_registry"]])
    w("coordinates_ledger.csv", ["node_id","name","type","coordinate_role","latitude","longitude","crs","coordinate_source","source_line_in_identity_file",
        "google_maps_url_if_provided","decision_date","research_approval_status","verification_status","logistics_ready","spatial_scope",
        "reason_recorded","previous_latitude","previous_longitude","shift_from_previous_m","inside_bacninh_haiphong_bbox","identity_file","coordinate_registry"], coords)
    print("coordinates:", len(coords))

if __name__=='__main__':main()
