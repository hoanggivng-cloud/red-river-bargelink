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
    """Verify NEW candidate sources (research 04/12/2026): robots.txt -> download once -> save -> hash -> check verbatim quotes.
    Candidates are NOT merged into data/source_registry.csv; they wait for team decision + /check-data."""
    import csv, gzip, hashlib, html, io, re, time, unicodedata, urllib.parse, urllib.robotparser, datetime as dt
    import requests, pdfplumber
    HERE = OUTPUT; EV = HERE/"research_evidence"; EV.mkdir(exist_ok=True)
    UA = "Mozilla/5.0 (compatible; source-recheck/1.0)"
    def norm(s):
        s = html.unescape(s or "").replace(chr(92), " "); s = unicodedata.normalize("NFKC", s).lower(); s = re.sub(r"</?[A-Za-z][^<>]*>", " ", s)
        s = "".join(" " if (ch.isspace() or ch in "*|_`") else ch for ch in s)
        return re.sub(" +", " ", s).strip()
    C = [
     dict(id="R01_DELFT_JSCMS_2024", url="https://journals.open.tudelft.nl/jscms/article/download/7743/6067", name="delft-jscms-2024.pdf",
          publisher="Delft University of Technology – Journal of Supply Chain Management Science (peer-reviewed), Nguyen Thi Minh Hoa et al., published 30-07-2024", tier="A-academic",
          gap="Chi phí tiết kiệm/giờ tăng/CO2 giảm của sà lan Quế Võ→Hải Phòng (đối chiếu chéo cho G, thời gian, CO2e)",
          quotes=["Table 6. Alternative performance regarding all criteria", "165 100 44 125 155", "16.7 10.6 8.4 12.3 18.4", "127.75 92.75 19.6 105.25 99.5", "1. Hai Linh 2. Phu Dong 3. Que Vo 4. Phuc Loc 5. Mong Cai"],
          values="Quế Võ (cột thứ 3): cost saved 44 USD/TEU/route; time increase 8.4 h/TEU; CO2 reduced 19.6 kgCO2/TEU",
          caveat="Tác giả tự tính (The author's calculations) từ khoảng cách + tham số Nguyen&Notteboom 2016, Pham&Lee 2019 + thảo luận chuyên gia; không phải số đo thực. Cần đọc mục 4 để biết giả định trước khi dùng. Thứ tự cột: Hai Linh, Phu Dong, Que Vo, Phuc Loc, Mong Cai."),
     dict(id="R02_GLEC_V3", url="https://knowledgeplatform.ecta.com/wp-content/uploads/2024/10/GLEC_FRAMEWORK_v3_23_10_24_B.pdf", name="glec-framework-v3.pdf",
          publisher="Smart Freight Centre – GLEC Framework v3 (bản PDF tên file 23_10_24, lưu trên ECTA Knowledge Platform)", tier="A-standard",
          gap="Hệ số phát thải CO2e có nguồn và phiên bản (EMISSIONS P0, OQ-14)",
          quotes=["Container vessels 110 m 75% Diesel 0.0070 0.0084 6.8 22.5 29.3", "Container 72% 30% Diesel 0.021 0.026 21 69 90", "Table 8 Module 2"],
          values="Sà lan container 110 m (tải 75%): WTT 6.8 + TTW 22.5 = WTW 29.3 gCO2e/tkm. Xe đầu kéo 40–44 t container (tải 72%, chạy rỗng 30%): WTT 21 + TTW 69 = WTW 90 gCO2e/tkm",
          caveat="Mặc định châu Âu, mang tính chỉ dẫn; GLEC khuyến nghị dùng số của hãng vận tải. Dự án ghi GLEC v3.0 – phiên bản của file này chưa xác nhận (cần đối chiếu v3.0/v3.1/v3.2). Không trộn gCO2e/tkm với kgCO2e/TEU-km."),
     dict(id="R03_HAIPHONG_TTR_2026", url="https://dbndhaiphong.gov.vn/SiteFolders/dbndhp/2474/TTr-280UB.pdf", name="haiphong-ttr-infrastructure-fee-2026.pdf",
          publisher="UBND TP Hải Phòng – Tờ trình trình HĐND (đăng trên dbndhaiphong.gov.vn), 2026", tier="A-gov",
          gap="Văn bản chính thức về phí hạ tầng cảng biển Hải Phòng: danh sách nghị quyết hiện hành và lộ trình thay thế",
          quotes=["Nghị quyết số 148/2016/NQ-HĐND ngày 13 tháng 12 năm 2016", "Nghị quyết số 21/2022/NQ-HĐND", "Quy định mức giảm phí đối với hàng hóa vận chuyển bằng phương tiện thủy nội địa theo chính sách của thành phố", "Kỳ họp thường lệ cuối năm 2026"],
          values="Dự thảo NQ mới thay NQ148/2016, 24/2017, 06/2021, 21/2022; NQ01/2026 (20/4/2026) chỉ hàng lỏng; dự kiến hiệu lực 01/01/2027; có điều khoản giảm phí cho hàng vận chuyển bằng phương tiện thủy nội địa",
          caveat="Tờ trình chưa đề ngày/số, là DỰ THẢO chưa được HĐND thông qua. KHÔNG nêu mức phí (đồng/container) → không điền được số. Cần theo dõi kỳ họp cuối 2026 và văn bản ban hành."),
     dict(id="R04_NDO_2026", url="https://en.diendandoanhnghiep.vn/unlocking-inland-waterway-transport-fornbsp-red-river-delta-n46371.html", name="ndo-iwt-2026.html",
          publisher="Nhân Dân (NDO) đăng lại trên Diễn đàn Doanh nghiệp, 28/09/2026; phát biểu tại Diễn đàn Logistics khu vực lần 7 (2026)", tier="B-state-media",
          gap="Tần suất và sức chở sà lan hành lang Hải Phòng–Bắc Ninh (lịch/capacity)",
          quotes=["The Hai Phong–Bac Ninh waterway corridor currently handles only about 20 trips per week, primarily using small river vessels with capacities under 120 TEU", "98% of containerised cargo is currently transported by road"],
          values="~20 chuyến/tuần toàn hành lang; tàu sông nhỏ < 120 TEU",
          caveat="Bài báo, không nêu nguồn số liệu gốc cho 20 chuyến/tuần; là mức hành lang chung, không phải lịch Quế Võ→HICT. Chỉ dùng làm tham số kịch bản, nhãn estimated."),
     dict(id="R05_MOC_2025", url="https://moc.gov.vn/vn/tin-tuc/1334/88142/co-hoi-cho-hai-phong-phat-huy-loi-the-duong-thuy-noi-dia.aspx", name="moc-haiphong-iwt-2025.html",
          publisher="Bộ Xây dựng (moc.gov.vn), chuyên mục Hàng hải và Đường thủy, ~09/2025", tier="A-gov",
          gap="Mức chênh chi phí đường thủy so với đường bộ do cơ quan nhà nước nêu (thay cho 25–35% thứ cấp)",
          quotes=["Cùng một cự ly, chi phí vận tải có thể giảm từ 10 - 15%"],
          values="Chi phí vận tải thủy thấp hơn đường bộ khoảng 10–15% cùng cự ly",
          caveat="Phát biểu định tính trong bài báo của Bộ, không nêu phương pháp/số mẫu; thấp hơn đáng kể so với 25–35% trong README (nguồn thứ cấp). Nên dùng làm biên dưới của kịch bản. Ngày đăng suy ra từ đường dẫn ảnh (2025/Thang9), chưa xác nhận."),
     dict(id="R06_ADB_HHIT_2026", url="https://greenportstoolkit-adb.org/practices/smart-landside-logistics-and-gate-management/case-studies/2", name="adb-hhit-case.html",
          publisher="Asian Development Bank – Green Ports Toolkit, case study HHIT (dẫn số liệu HHIT 01/2026)", tier="A-institution",
          gap="Thời gian xe tải tại cảng Hải Phòng (đối chiếu với số 12–20 h năm 2023)",
          quotes=["HHIT reports an average truck turnaround time of 16 minutes over its first 11 months of commercial operation", "compared with what it describes as a market average of 35 minutes", "The release does not define how turnaround is measured"],
          values="HHIT tự báo cáo turnaround xe tải trung bình 16 phút (thị trường 35 phút theo HHIT), đo trong cổng/bãi",
          caveat="Số do chính HHIT công bố, ADB nêu rõ không định nghĩa cách đo. Khác định nghĩa với '12–20 h' (số 2023, chưa rõ phạm vi). Không thay thế được; chỉ cho thấy phải định nghĩa rõ thời gian chờ."),
    ]
    robots = {}
    def ok(url):
        p = urllib.parse.urlparse(url); base = f"{p.scheme}://{p.netloc}"
        if base not in robots:
            rp = urllib.robotparser.RobotFileParser()
            try:
                r = guarded_get(base + "/robots.txt", headers={"User-Agent": UA}, timeout=20); st = r.status_code
                rp.parse(r.text.splitlines() if st == 200 else [])
            except Exception as e: rp, st = None, "ERR " + type(e).__name__
            robots[base] = (rp, st)
        rp, st = robots[base]
        return (rp is not None and st not in (401, 403) and rp.can_fetch(UA, url)), st
    out = []
    for c in C:
        rec = {k: c[k] for k in ("id","url","publisher","tier","gap","values","caveat")}
        rec.update(accessed_at_utc="", http_status="", bytes="", sha256="", evidence_file="", quotes_found="", quotes_total=len(c["quotes"]), result="")
        allowed, st = ok(c["url"]); rec["robots_status"] = st
        if not allowed: rec["result"] = "SKIPPED_ROBOTS"; out.append(rec); print(rec["result"], c["id"]); continue
        time.sleep(1.5)
        try:
            r = guarded_get(c["url"], headers={"User-Agent": UA, "Accept-Language": "vi,en;q=0.8"}, timeout=90)
            rec["accessed_at_utc"] = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"); rec["http_status"] = r.status_code; body = r.content
            rec["bytes"] = len(body); rec["sha256"] = hashlib.sha256(body).hexdigest()
            if r.status_code == 200:
                (EV/c["name"]).write_bytes(body); rec["evidence_file"] = f"notebooks/tv2_research_workflow/source_ledger/research_evidence/{c['name']}"
                if body[:4] == b"%PDF":
                    with pdfplumber.open(io.BytesIO(body)) as pdf: text = "\n".join((pg.extract_text() or "") for pg in pdf.pages)
                else: text = body.decode("utf-8", "replace")
                t = norm(text); hit = [q for q in c["quotes"] if norm(q) in t]
                rec["quotes_found"] = len(hit); rec["result"] = "ALL_QUOTES_FOUND" if len(hit) == len(c["quotes"]) else "SOME_QUOTES_MISSING:" + "|".join(q[:40] for q in c["quotes"] if q not in hit)
            else: rec["result"] = f"HTTP_{r.status_code}"
        except Exception as e: rec["result"] = "ERROR_" + type(e).__name__
        out.append(rec); print(rec["result"], c["id"], rec["bytes"], flush=True)
    with open(HERE/"research_additions_2026-12-04.csv", "w", encoding="utf-8-sig", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=list(out[0].keys())); w.writeheader(); w.writerows(out)

if __name__=='__main__':main()
