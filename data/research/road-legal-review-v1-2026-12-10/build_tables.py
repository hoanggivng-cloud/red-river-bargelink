"""Build the ROAD-LEGAL tables (A-L) from evidence/road_legal_analysis.json, ROAD-FINAL outputs and the legal
source register below. No graph needed. Nothing outside this package is written.

Status vocabulary (research only, never an operational status):
  legal validity  IN_FORCE_TEXT_RETRIEVED | IN_FORCE_STATUS_UNCONFIRMED | SUPERSEDED | NOT_IN_FORCE_SECONDARY_SOURCE |
                  NOT_FOUND | NOT_RETRIEVED | OUT_OF_ROUTE_SCOPE
  edge mapping    BOUNDARY_ROAD_OF_CENTRAL_AREA | SEGMENT_RULE_SUPERSEDED | OSM_TAG_ONLY_NO_OFFICIAL_SOURCE |
                  OSM_TAG_CONTRADICTED_BY_LATER_NOTICE | NAME_MATCH_OUTSIDE_SCOPE | NAME_MATCH_NO_CURRENT_RULE
Contract fields (road-access-v1) and ROAD-FINAL review labels are copied unchanged; VERIFIED is never assigned.
"""
import csv
import hashlib
import json
import sys
from pathlib import Path

sys.dont_write_bytecode = True
PKG = Path(__file__).resolve().parent
ROOT = PKG.parents[2]
REL = PKG.relative_to(ROOT).as_posix()
EXT = f"{REL}/evidence/external"
FINAL = ROOT / "data/research/road-final-review-v1-2026-12-10"
A = json.loads((PKG / "evidence/road_legal_analysis.json").read_text(encoding="utf-8"))
F = json.loads((FINAL / "evidence/road_final_analysis.json").read_text(encoding="utf-8"))
ANALYSIS = f"{REL}/evidence/road_legal_analysis.json"
EXCERPTS = f"{EXT}/legal_excerpts.md"
P20 = "CONTAINER_20FT_UNKNOWN"
AS_OF = "2026-12-10"


def rows(p):
    with open(p, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def write(name, data):
    with open(PKG / name, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(data[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(data)


def sha(p):
    return hashlib.sha256(Path(p).read_bytes()).hexdigest()


REVIEW = {r["route_id"]: r for r in rows(FINAL / "route_review.csv")}

# ------------------------------------------------------------------------------------------- A/B. legal sources
LOCAL = {  # LOCAL_ONLY archives (Firecrawl markdown renderings of the pages; reuse terms of the sites not verified)
    f"{EXT}/tvpl_qd11-2026-qd-ubnd-hai-phong_scrape.md": "HP_QD11_2026",
    f"{EXT}/luatvietnam_qd28-2017-qd-ubnd-hai-phong_scrape.md": "HP_QD28_2017_SUPERSEDED",
    f"{EXT}/luatvietnam_qd18-2020-qd-ubnd-hai-phong_scrape.md": "HP_QD18_2020_STATUS_PAGE",
    f"{EXT}/luatvietnam_qd428-qd-ubnd-2026-hai-phong_scrape.md": "HP_QD428_2026",
    f"{EXT}/baohaiphong_cau-ho-luu-thong-tro-lai_2025-01-27_scrape.md": "BN_CAU_HO_2025_REOPEN",
    f"{EXT}/chinhphu_tt12-2025-tt19-2026-hop-nhat_scrape.md": "VN_TT12_2025_TT19_2026",
}
S = [  # one row per legal / official source considered
    dict(source_id="HP_QD11_2026", document_no="11/2026/QĐ-UBND", doc_type="Quyết định QPPL", issuer="UBND thành phố Hải Phòng",
         issue_date="2026-02-10", effective_date="2026-02-23", validity_2026_12="IN_FORCE_STATUS_UNCONFIRMED",
         validity_basis="text retrieved; effective 23/02/2026; no later amendment found by search; official database refused automated access",
         superseded_by="", roads="central-area boundaries: Hùng Vương, Bạch Đằng, Nguyễn Tri Phương, Hoàng Diệu, Lê Thánh Tông, Chùa Vẽ, Đình Vũ, Đặng Kinh, Bùi Viện, Nguyễn Trường Tộ, Trường Chinh, Nguyễn Văn Linh, Tôn Đức Thắng (Khu vực 1); Võ Nguyên Giáp, An Định, Thanh Niên, Lê Thanh Nghị (Khu vực 2)",
         scope_from_to="Khu vực 1 / Khu vực 2 as bounded areas; no street-level segment list",
         vehicle_types="xe ô tô chở hàng (goods vehicles); exceptions for priority, emergency, utility vehicles",
         weight_rule="payload ≤1,5 t vehicles: central area only 20:00-06:00 (Đ6.1b); utility trucks payload ≤2,0 t outside peak (Đ6.5)",
         weight_basis="PAYLOAD (khối lượng hàng hóa chuyên chở, Đ3.8)", height_rule="",
         time_window_local="peak 06:00-08:00, 11:30-12:30, 16:30-18:30; night 22:00-06:00 (Đ3.2, Đ3.3; applied to goods vehicles on restricted urban roads by Đ6.1a)",
         exceptions="Đ6.4 (priority, patrol, emergency repair, sanitation); Đ6.5 (listed utility trucks outside peak hours)",
         source_url="https://thuvienphapluat.vn/van-ban/Bo-may-hanh-chinh/Quyet-dinh-11-2026-QD-UBND-huong-dan-Luat-trat-tu-an-toan-giao-thong-duong-bo-Hai-Phong-694647.aspx",
         publisher="THƯ VIỆN PHÁP LUẬT (legal database, commercial); official mirror phapluat.gov.vn/legal-documents/186880 (HTTP 403)",
         source_type="legal_database", quote="Xe ô tô chở hàng: Hạn chế lưu thông trên đường đô thị vào các khung giờ quy định tại khoản 2, 3 Điều 3 Quy định này"),
    dict(source_id="HP_QD18_2020", document_no="18/2020/QĐ-UBND", doc_type="Quyết định QPPL", issuer="UBND thành phố Hải Phòng",
         issue_date="2020-07-28", effective_date="2020-08-10", validity_2026_12="IN_FORCE_STATUS_UNCONFIRMED",
         validity_basis="caselaw.vn lists 'Đang có hiệu lực' (date of status not stated); luatvietnam shows an end date behind login; QĐ 428/QĐ-UBND (2026) list of expired documents not readable",
         superseded_by="UNKNOWN", roads="Khu vực trung tâm: Hùng Vương, Bạch Đằng, Nguyễn Tri Phương, Hoàng Diệu, Lê Thánh Tông, Chùa Vẽ, QL5, ..., Trường Chinh, Nguyễn Văn Linh, Tôn Đức Thắng",
         scope_from_to="central area as bounded; specific limits delegated to the traffic organisation authority (Đ7.1c)",
         vehicle_types="xe ô tô tải; xe ô tô vận tải hành khách", weight_rule="exceptions up to 2,0 t payload", weight_basis="PAYLOAD (khối lượng chuyên chở, Đ3.1)",
         height_rule="", time_window_local="peak 06:00-08:00, 16:30-18:30 (Đ3.2)",
         exceptions="Đ7.3, Đ7.4; Đ14 transition keeps earlier traffic organisation in force",
         source_url="https://caselaw.vn/van-ban-phap-luat/345903-quyet-dinh-so-18-2020-qd-ubnd-ngay-28-07-2020-quy-dinh-ve-to-chuc-giao-thong-tren-dia-ban-thanh-pho-hai-phong",
         publisher="caselaw.vn (legal database)", source_type="legal_database",
         quote="Các nội dung tổ chức, phân luồng giao thông đã ban hành trước thời điểm Quy định này có hiệu lực thì được tiếp tục thực hiện theo nội dung đã được ban hành."),
    dict(source_id="HP_QD28_2017_SUPERSEDED", document_no="28/2017/QĐ-UBND", doc_type="Quyết định QPPL", issuer="UBND thành phố Hải Phòng",
         issue_date="2017-12-05", effective_date="2017-12-20", validity_2026_12="SUPERSEDED",
         validity_basis="replaced by QĐ 18/2020/QĐ-UBND from 10/08/2020 (Điều 2 of QĐ 18/2020)", superseded_by="HP_QD18_2020",
         roads="Bạch Đằng; Nguyễn Tri Phương - Hoàng Diệu; Thiên Lôi (Phụ lục 2a, truck-permitted two-way roads)",
         scope_from_to="Bạch Đằng: Chân cầu Lạc Long -> Ngã 3 Xi Măng; Nguyễn Tri Phương - Hoàng Diệu: Chân cầu Lạc Long -> Đầu đường Trần Phú",
         vehicle_types="xe ô tô tải", weight_rule="KLCC ≤7,5 t permitted both directions", weight_basis="PAYLOAD (KLCC = khối lượng chuyên chở)",
         height_rule="", time_window_local="", exceptions="Điều 8, Điều 9 (case-by-case police escort)",
         source_url="https://luatvietnam.vn/giao-thong/quyet-dinh-28-2017-qd-ubnd-uy-ban-nhan-dan-tp-hai-phong-118924-d2.html",
         publisher="LuatVietnam (legal database, commercial)", source_type="legal_database",
         quote="2 | Bạch Đằng | Chân cầu Lạc Long | Ngã 3 Xi Măng | Xe ô tô tải có KLCC ≤7,5 tấn đi 2 chiều từ điểm (1) đến điểm (2)"),
    dict(source_id="HP_LOGISTICS_GOV_2017", document_no="(news summary of QĐ 28/2017)", doc_type="portal news", issuer="logistics.gov.vn",
         issue_date="2017-12-21", effective_date="2017-12-20", validity_2026_12="SUPERSEDED",
         validity_basis="summarises QĐ 28/2017, replaced in 2020", superseded_by="HP_QD18_2020", roads="as HP_QD28_2017_SUPERSEDED",
         scope_from_to="as HP_QD28_2017_SUPERSEDED", vehicle_types="xe ô tô tải", weight_rule="KLCC ≤7,5 t", weight_basis="PAYLOAD",
         height_rule="", time_window_local="", exceptions="",
         source_url="https://logistics.gov.vn/hai-phong-quy-dinh-moi-ve-phan-luong-xe-tai-xe-khach/", publisher="Cổng thông tin Logistics Việt Nam",
         source_type="article", quote="Xe ô tô tải: Cấm lưu thông trên các tuyến đường trong phạm vi hạn chế."),
    dict(source_id="BN_CAU_HO_2024_BAN", document_no="(notice, Bắc Ninh, 11/9/2024)", doc_type="temporary notice", issuer="Bắc Ninh (as reported)",
         issue_date="2024-09-11", effective_date="2024-09-11", validity_2026_12="NOT_IN_FORCE_SECONDARY_SOURCE",
         validity_basis="temporary storm measure; bridge closed for repair 24/11/2024 and reopened to all vehicles 25/01/2025 (BN_CAU_HO_2025_REOPEN)",
         superseded_by="BN_CAU_HO_2025_REOPEN", roads="Cầu Hồ, QL38", scope_from_to="Cầu Hồ (Km12+963 QL38)", vehicle_types="xe tải ≥15 t; xe khách ≥9 chỗ",
         weight_rule="≥15 t", weight_basis="UNSPECIFIED (tải trọng)", height_rule="", time_window_local="from 12:00 11/9/2024 until further notice",
         exceptions="", source_url="https://congtt.bacninh.gov.vn/news/-/details/20182/cau-ho-cam-xe-khach-tu-9-cho-ngoi-tro-len-xe-tai-co-tai-trong-15-tan-luu-thong-tu-12-gio-ngay-11-9-72838341",
         publisher="Cổng TTĐT tỉnh Bắc Ninh (search excerpt, not retrieved)", source_type="official",
         quote="CẦU HỒ: Cấm xe khách từ 9 chỗ ngồi trở lên, xe tải có tải trọng ≥ 15 tấn lưu thông từ 12 giờ ngày 11/9"),
    dict(source_id="BN_CAU_HO_2025_REOPEN", document_no="(press report of Ban QLDA 3 notice)", doc_type="press report", issuer="Ban QLDA 3 – Cục Đường bộ Việt Nam (as reported)",
         issue_date="2025-01-27", effective_date="2025-01-25", validity_2026_12="IN_FORCE_STATUS_UNCONFIRMED",
         validity_basis="'cho đến khi có thông báo mới'; no newer restriction found by search on 2026-12-10; official notice text not retrieved",
         superseded_by="", roads="Cầu Hồ, QL38", scope_from_to="Cầu Hồ (Km12+963 QL38)", vehicle_types="all vehicles", weight_rule="none stated",
         weight_basis="", height_rule="", time_window_local="from 23:00 25/1/2025", exceptions="",
         source_url="https://baohaiphong.vn/sua-chua-xong-cac-phuong-tien-duoc-luu-thong-tro-lai-tren-cau-ho-403972.html", publisher="Báo Hải Phòng",
         source_type="article", quote="từ 23 giờ ngày 25/1/2025 (26 Tết), tất cả các phương tiện được lưu thông qua cầu Hồ cho đến khi có thông báo mới."),
    dict(source_id="VN_TT12_2025_TT19_2026", document_no="12/2025/TT-BXD (sửa đổi bởi 19/2026/TT-BXD)", doc_type="Thông tư (văn bản hợp nhất)", issuer="Bộ Xây dựng",
         issue_date="2025-06-30", effective_date="2025-07-01 (TT19: 2026-07-01)", validity_2026_12="IN_FORCE_TEXT_RETRIEVED",
         validity_basis="consolidated text published on the government CDN in 06/2026; TT 19/2026 in force from 01/07/2026",
         superseded_by="", roads="all roads (national limits)", scope_from_to="national", vehicle_types="xe ô tô, tổ hợp đầu kéo sơ mi rơ moóc, xe chở công te nơ",
         weight_rule="tractor-semitrailer gross: 3 axles ≤26 t; 4 ≤34 t; 5 ≤38/42 t; ≥6 ≤40-48 t by kingpin distance (Đ15.2); single axle ≤10 t (Đ14.1)",
         weight_basis="GROSS (khối lượng toàn bộ, Đ3.1) and AXLE (tải trọng trục, Đ3.2)", height_rule="container load height ≤4,35 m above road (Đ16.3)",
         time_window_local="", exceptions="permits for oversize/overweight vehicles",
         source_url="https://xdcs.cdnchinhphu.vn/446259493575335936/2026/6/5/thong-tu-hop-nhat-thong-tu-12-2025-va-thong-tu-19-2026-cua-bo-xay-dung-17806537900681876326309.pdf",
         publisher="Bộ Xây dựng (Cổng TTĐT Chính phủ CDN)", source_type="official",
         quote="Xe chở công te nơ: chiều cao xếp hàng hóa tính từ điểm cao nhất của mặt đường xe chạy trở lên không quá 4,35 mét."),
    dict(source_id="VN_DRVN_HP_BRIDGES_2025", document_no="(danh sách cầu hạn chế tải trọng – Hải Phòng)", doc_type="official list", issuer="Cục Đường bộ Việt Nam",
         issue_date="2025-09-05", effective_date="", validity_2026_12="IN_FORCE_STATUS_UNCONFIRMED",
         validity_basis="2026 update page (02/03/2026) attachment not retrieved", superseded_by="", roads="QL37 Liễn Thâm; QL10 Trạm Bạc; QL17B An Thái",
         scope_from_to="national roads in Hải Phòng only; Cầu Lạc Long not listed", vehicle_types="xe tải / đầu kéo / xe kéo rơ moóc",
         weight_rule="XX-YY-ZZ gross limits", weight_basis="GROSS", height_rule="", time_window_local="", exceptions="",
         source_url="https://drvn.gov.vn/upload/2006538/20250905/Hai_Phong_T_aa9f4.pdf", publisher="Cục Đường bộ Việt Nam", source_type="official",
         quote="Số hiệu thứ hai YY là giới hạn khối lượng toàn bộ xe ô tô đầu kéo kéo sơ- mi-rơ-moóc (đơn vị là tấn)"),
    dict(source_id="HP_PORTAL_2026_03_CAM_GIANG", document_no="(annex, number not printed)", doc_type="official publication", issuer="Thành phố Hải Phòng (portal)",
         issue_date="2026-03", effective_date="", validity_2026_12="OUT_OF_ROUTE_SCOPE", validity_basis="commune roads of xã Cẩm Giang only",
         superseded_by="", roads="Đường 194C, 195B, 196, 19, ĐT 394C (xã Cẩm Giang)", scope_from_to="Cầu Phí Xá Km3+650 Đường 194C",
         vehicle_types="all", weight_rule="10 t", weight_basis="GROSS", height_rule="", time_window_local="", exceptions="",
         source_url="https://cdn.haiphong.gov.vn/gov-hpg/6784/tintuc/2026/3/noi-dung-cong-bo-tai-trong-duong-bo-kho-gioi-han-duong-bo.signed639095048079358232.pdf",
         publisher="Cổng TTĐT thành phố Hải Phòng", source_type="official", quote="Đường 194 C | Km 3+650 | Xã Cẩm Giang, Thành phố Hải Phòng | Cầu Phí Xá | 10T"),
    dict(source_id="HP_QD356_2026", document_no="356 (requested)", doc_type="Quyết định công bố tải trọng (requested)", issuer="Hải Phòng (requested)",
         issue_date="2026-03 (requested)", effective_date="", validity_2026_12="NOT_FOUND",
         validity_basis="no document numbered 356 on road load/clearance in Hải Phòng found by search on 2026-12-10", superseded_by="", roads="", scope_from_to="",
         vehicle_types="", weight_rule="", weight_basis="", height_rule="", time_window_local="", exceptions="", source_url="", publisher="",
         source_type="", quote=""),
    dict(source_id="HP_QD428_2026", document_no="428/QĐ-UBND", doc_type="Quyết định công bố danh mục", issuer="UBND thành phố Hải Phòng",
         issue_date="2026-01-30", effective_date="", validity_2026_12="NOT_RETRIEVED", validity_basis="list of documents expired in 2025 behind login",
         superseded_by="", roads="", scope_from_to="", vehicle_types="", weight_rule="", weight_basis="", height_rule="", time_window_local="", exceptions="",
         source_url="https://luatvietnam.vn/linh-vuc-khac/quyet-dinh-428-qd-ubnd-2026-cong-bo-danh-muc-van-ban-quy-pham-phap-luat-het-hieu-luc-2025-425572-d1.html",
         publisher="LuatVietnam (legal database, commercial)", source_type="legal_database",
         quote="Quyết định 428/QĐ-UBND của Ủy ban nhân dân Thành phố Hải Phòng về việc công bố Danh mục văn bản quy phạm pháp luật hết hiệu lực năm 2025"),
    dict(source_id="VN_DRVN_2026_UPDATES", document_no="(cập nhật tải trọng, khổ hạn năm 2026: Hải Phòng 02/03/2026, Bắc Ninh 20/03/2026)", doc_type="official list",
         issuer="Cục Đường bộ Việt Nam", issue_date="2026-03", effective_date="", validity_2026_12="NOT_RETRIEVED",
         validity_basis="attachments not rendered in retrieved pages", superseded_by="", roads="", scope_from_to="", vehicle_types="", weight_rule="",
         weight_basis="", height_rule="", time_window_local="", exceptions="",
         source_url="https://drvn.gov.vn/cong-bo-tai-trong-kho-gioi-han/cap-nhat-tai-trong-kho-han-nam-2026", publisher="Cục Đường bộ Việt Nam",
         source_type="official", quote=""),
]
EVIDENCE_OF = {
    "HP_QD11_2026": f"{EXT}/tvpl_qd11-2026-qd-ubnd-hai-phong_scrape.md",
    "HP_QD28_2017_SUPERSEDED": f"{EXT}/luatvietnam_qd28-2017-qd-ubnd-hai-phong_scrape.md",
    "HP_QD428_2026": f"{EXT}/luatvietnam_qd428-qd-ubnd-2026-hai-phong_scrape.md",
    "BN_CAU_HO_2025_REOPEN": f"{EXT}/baohaiphong_cau-ho-luu-thong-tro-lai_2025-01-27_scrape.md",
    "VN_TT12_2025_TT19_2026": f"{EXT}/chinhphu_tt12-2025-tt19-2026-hop-nhat_scrape.md",
    "HP_LOGISTICS_GOV_2017": "data/research/road-final-review-v1-2026-12-10/evidence/external/logistics-gov-vn_hai-phong-phan-luong-xe-tai_excerpt.md",
    "BN_CAU_HO_2024_BAN": "data/research/road-final-review-v1-2026-12-10/evidence/external/cau-ho-2024-references.md",
}
for s in S:
    ev = EVIDENCE_OF.get(s["source_id"], EXCERPTS if s["quote"] else "")
    s["accessed_at"] = AS_OF if s["source_url"] else ""
    s["evidence_file"] = ev
    s["excerpt_file"] = EXCERPTS if s["source_id"] not in ("HP_LOGISTICS_GOV_2017", "BN_CAU_HO_2024_BAN") and s["quote"] else ""
    present = ev and (ROOT / ev).is_file()
    s["evidence_sha256"] = sha(ROOT / ev) if present else ""
    s["distribution"] = "LOCAL_ONLY" if ev in LOCAL else ("IN_REPO_SHORT_QUOTATION" if ev else "NONE")
    s["verification_status"] = {"IN_FORCE_TEXT_RETRIEVED": "TEXT_VERIFIED_SCOPE_PENDING", "SUPERSEDED": "SUPERSEDED_NOT_APPLIED",
                                "OUT_OF_ROUTE_SCOPE": "NOT_APPLICABLE"}.get(s["validity_2026_12"], "PENDING")
    s["as_of"] = AS_OF
write("legal_sources.csv", S)
write("legal_validity.csv", [{k: s[k] for k in ("source_id", "document_no", "issuer", "issue_date", "effective_date", "as_of",
                                                "validity_2026_12", "validity_basis", "superseded_by", "verification_status")} for s in S])
SRC = {s["source_id"]: s for s in S}

# ------------------------------------------------------------------------------------------- C. edge mapping
KV1 = {"Bạch Đằng", "Nguyễn Tri Phương", "Hoàng Diệu", "Hùng Vương", "Lê Thánh Tông", "Chùa Vẽ", "Đình Vũ", "Đặng Kinh",
       "Bùi Viện", "Nguyễn Trường Tộ", "Trường Chinh", "Nguyễn Văn Linh", "Tôn Đức Thắng"}
KV2 = {"Võ Nguyên Giáp", "An Định", "Thanh Niên", "Lê Thanh Nghị"}


def map_edge(e):
    """restriction rows for one legal-name edge; several rules may apply to one edge."""
    out = []
    tags = e["graph_tags"]
    if not e["in_area"]:
        return [("NAME_MATCH_OUTSIDE_SCOPE", "none", "", e["sources"], "NAME_MATCH_OUTSIDE_SCOPE", "NOT_APPLIED")]
    ln = e["legal_name"]
    if ln in KV1 or ln in KV2:
        out.append(("CENTRAL_AREA_BOUNDARY_ROAD", f"Khu vực {'1' if ln in KV1 else '2'} boundary; goods vehicles restricted on signed urban roads "
                    "06:00-08:00, 11:30-12:30, 16:30-18:30 and 22:00-06:00 (ICT); street list not published", "2026-02-23", "HP_QD11_2026",
                    "BOUNDARY_ROAD_OF_CENTRAL_AREA", "LEGAL_SCOPE_UNRESOLVED"))
    if ln == "Bạch Đằng":
        out.append(("TRUCK_PAYLOAD_LIMIT_SEGMENT", "KLCC ≤7,5 t, Chân cầu Lạc Long -> Ngã 3 Xi Măng", "2017-12-20", "HP_QD28_2017_SUPERSEDED",
                    "SEGMENT_RULE_SUPERSEDED", "NOT_APPLIED_SUPERSEDED_TRANSITION_UNVERIFIED"))
    if "maxweight" in tags:
        out.append(("OSM_MAXWEIGHT_GROSS", f"maxweight={tags['maxweight']} t (gross, OSM)", "", "OSM",
                    "OSM_TAG_ONLY_NO_OFFICIAL_SOURCE", "PENDING"))
    if "hgv:conditional" in tags:
        out.append(("OSM_HGV_CONDITIONAL", f"hgv:conditional={tags['hgv:conditional']}", "2024-09-11", "BN_CAU_HO_2024_BAN;BN_CAU_HO_2025_REOPEN",
                    "OSM_TAG_CONTRADICTED_BY_LATER_NOTICE", "OSM_TAG_LIKELY_OUTDATED_PENDING"))
    if "maxheight" in tags:
        out.append(("OSM_MAXHEIGHT", f"maxheight={tags['maxheight']} m", "", "OSM;VN_TT12_2025_TT19_2026",
                    "OSM_TAG_ONLY_NO_OFFICIAL_SOURCE", "PENDING"))
    if not out:
        out.append(("NAME_MATCH_NO_RULE", "none", "", e["sources"], "NAME_MATCH_NO_CURRENT_RULE", "NOT_APPLIED"))
    return out


def edge_rows(rid, scenario, edges):
    res = []
    for e in edges:
        for rtype, val, eff, src, mapping, status in map_edge(e):
            res.append({"route_id": rid, "path": scenario, "seq": e["seq"], "edge_id": e["edge_id"], "osmid": e["osmid"],
                        "road_name": e["road_name"], "legal_name": e["legal_name"], "area": e["area"], "in_area": str(e["in_area"]).lower(),
                        "mid_lat": e["mid_lat"], "mid_lon": e["mid_lon"], "highway": ",".join(e["highway"]), "oneway": ",".join(e["oneway"]),
                        "direction_legal": str(e["direction_legal"]).lower(), "restriction_type": rtype, "restriction_value": val,
                        "effective_date": eff, "source_ref": src, "mapping": mapping, "verification_status": status})
    return res


emap = []
for rid, r in A["routes"].items():
    emap += edge_rows(rid, "CONTRACT_CANDIDATE", r["legal_edges"])
for rid, t in A["kcn006_trials"].items():
    emap += edge_rows(rid, "KCN006_CONNECTOR_TRIAL", t["legal_edges"])
for s, sc in A["alternatives"].items():
    for oid, r in sc["routes"].items():
        if r["routing_status"] == "CANDIDATE_FOUND":
            emap += edge_rows(f"ALT_{oid}_PORT001_GATE", s, r["legal_edges"])
write("edge_legal_mapping.csv", emap)

# ------------------------------------------------------------------------------------------- D. vehicle requirements
TT = "VN_TT12_2025_TT19_2026"
VEH = [
    ("tractor_type", "", "MISSING", "", "", "needed to know axle count / kingpin distance"),
    ("semitrailer_type", "", "MISSING", "", "", "skeletal / flatbed; axle count"),
    ("container_size_ft", "ft", "20 / 40 (profile ids)", "", "road-access-v1 vehicle_profiles.json", "both profiles kept"),
    ("tractor_tare_t", "t", "MISSING", "", "", "khối lượng bản thân đầu kéo"),
    ("semitrailer_tare_t", "t", "MISSING", "", "", "khối lượng bản thân sơ mi rơ moóc"),
    ("container_tare_t", "t", "MISSING", "", "", "part of cargo mass (Đ3.1 TT 12/2025: hàng hóa bao gồm cả công te nơ)"),
    ("cargo_payload_t", "t", "MISSING", "", "HP_QD11_2026 (Đ3.8 definition)", "khối lượng hàng hóa chuyên chở per inspection certificate; NOT gross mass"),
    ("gross_combination_actual_t", "t", "MISSING", "", "VN_TT12_2025_TT19_2026 (Đ3.1 definition)", "khối lượng toàn bộ = tare + people + cargo incl. container; compare with maxweight (gross) signs"),
    ("gross_combination_permitted_t", "t", "LEGAL_LIMIT_ONLY", "≤26 (3 axles) / ≤34 (4) / ≤38-42 (5) / ≤40-48 (≥6) by kingpin distance", TT, "upper bound, not the vehicle's value"),
    ("axle_count", "", "MISSING", "", "", "selects the permitted gross limit"),
    ("kingpin_to_first_trailer_axle_m", "m", "MISSING", "", TT, "selects the permitted gross limit (Đ15.2)"),
    ("single_axle_load_t", "t", "LEGAL_LIMIT_ONLY", "≤10", TT, "tải trọng trục = gross mass per axle (Đ3.2, Đ14.1)"),
    ("overall_height_m", "m", "LEGAL_LIMIT_ONLY", "≤4,35 loaded container height above road", TT, "compare with maxheight 4,75 (Hầm chui Khả Lễ)"),
    ("traversal_time_local", "ICT", "MISSING", "", "HP_QD11_2026 (time windows)", "edge_traversal_time_utc is null in vehicle_profiles.json"),
]
write("vehicle_profile_requirements.csv", [{"parameter": p, "unit": u, "value_status": v, "legal_limit": lim, "source_ref": src, "note": n}
                                           for p, u, v, lim, src, n in VEH])
SCN = [  # research scenarios built only from legal upper limits; no invented vehicle values
    ("SCN_LEGAL_MAX_6AXLE", 48.0, 4.35, "≥6 axles, kingpin >6,5 m, at permitted maximum"),
    ("SCN_LEGAL_MAX_5AXLE", 38.0, 4.35, "5 axles, kingpin 3,2-4,5 m, at permitted maximum"),
    ("SCN_LEGAL_MAX_3AXLE", 26.0, 4.35, "3 axles, at permitted maximum"),
]
LIMITS = [("Cầu Lạc Long maxweight (gross)", "maxweight", 20.0), ("Cầu Hồ hgv:conditional weight>=15", "hgv_conditional", 15.0),
          ("Hầm chui Khả Lễ maxheight", "maxheight", 4.75)]
scn_rows = []
for sid, gross, h, desc in SCN:
    for lname, kind, lim in LIMITS:
        if kind == "maxheight":
            res = "CLEARS" if h < lim else "EXCEEDS"
            margin = round(lim - h, 2)
        else:
            res = "EXCEEDS" if gross >= lim else "BELOW"
            margin = round(lim - gross, 2)
        scn_rows.append({"scenario": sid, "assumption": desc + "; legal upper bound only, actual mass MISSING",
                         "gross_t_assumed": gross, "height_m_assumed": h, "limit": lname, "limit_value": lim,
                         "result": res, "margin": margin, "source_ref": TT,
                         "conclusion_scope": "upper-bound scenario; a lighter (e.g. empty) combination is UNDECIDED because tare is MISSING"})
write("vehicle_scenarios.csv", scn_rows)

# ------------------------------------------------------------------------------------------- E. HICT routes
def legal_summary(edges):
    names = {}
    for e in edges:
        if e["in_area"]:
            names[e["legal_name"]] = names.get(e["legal_name"], 0) + e["length_m"]
    return names


hict = []
for rid, r in A["routes"].items():
    if r["dest_id"] != "PORT001_GATE":
        continue
    rv = REVIEW[rid]
    names = legal_summary(r["legal_edges"])
    kv = sorted(n for n in names if n in KV1 | KV2)
    issues = []
    if "Cầu Lạc Long" in names or "Bạch Đằng" in names:
        issues.append("passes Cầu Lạc Long/Bạch Đằng (Khu vực 1 boundary; OSM maxweight 20 t gross)")
    if kv:
        issues.append("uses central-area boundary roads: " + ", ".join(kv))
    if "Cầu Hồ" in names:
        issues.append("Cầu Hồ: OSM hgv>=15 t tag vs 2025 reopening notice (press)")
    if "Khả Lễ" in names:
        issues.append("Hầm chui Khả Lễ maxheight 4,75 m (clears a 4,35 m legal container height)")
    hict.append({
        "route_id": rid, "origin_id": r["origin_id"], "contract_distance_km": f"{r['distance_km']:.9f}", "edge_count": r["edge_count"],
        "review_label_road_final": rv["review_label"], "research_flags": rv["research_flags"],
        "lac_long_bach_dang_ntp_m": round(sum(v for k, v in names.items() if k in ("Cầu Lạc Long", "Bạch Đằng", "Nguyễn Tri Phương")), 1),
        "central_area_boundary_roads": ";".join(kv), "cau_ho_m": round(names.get("Cầu Hồ", 0), 1), "kha_le_m": round(names.get("Khả Lễ", 0), 1),
        "hp_core_named_sequence": " > ".join(f"{s['road']} ({s['length_m']:.0f} m)" for s in r["hp_core_sequence"]),
        "legal_assessment": "; ".join(issues) or "no legal-name edge in scope",
        "legal_feasibility": "NOT_DEMONSTRATED" if issues else "NO_LEGAL_CONFLICT_FOUND_UNVERIFIED",
        "verification_status": "PENDING", "operational_status": "NEEDS_VERIFICATION", "logistics_ready": "false", "evidence_file": ANALYSIS,
    })
write("hict_routes.csv", hict)

# ------------------------------------------------------------------------------------------- F. alternatives
base = {r["origin_id"]: float(r["contract_distance_km"]) for r in hict}
POL = {
    "S1_AVOID_LACLONG_BACHDANG_NTP": "contract filter + exclude edges named Cầu Lạc Long / Bạch Đằng / Nguyễn Tri Phương inside AREA_HP_CORE",
    "S2_AVOID_CENTRAL_AREA_BOUNDARY": "S1 + exclude every Khu vực 1 boundary road (AREA_HP_CORE) and Khu vực 2 boundary road (AREA_HD_CORE) named in QĐ 11/2026 Đ3.4",
    "S3_S2_PLUS_VEHICLE_LIMITS": "S2 + exclude every contract UNKNOWN edge (maxweight, maxheight, hgv:conditional, access=permit/destination, unparsed limits)",
}
D3 = json.loads((PKG / "evidence/s3_diagnosis.json").read_text(encoding="utf-8"))
D3_REASON = ("UNKNOWN-only and S2-legal-only filters each leave every origin reachable; combined (S3) only "
             f"{D3['s3_reachable_node_count']} nodes around the gate stay reachable. Cut set "
             f"({D3['frontier_edge_count']} edges, turns ignored): "
             + "; ".join(g["group"] + f" x{g['edges']}" for g in D3["frontier_groups"])
             + ". The only non-central approach (HN-HP expressway / Cầu Lạch Tray) carries unverified maxheight=4.5; "
               "Đình Vũ is a Khu vực 1 boundary road; access=permit edges are port-internal")
ALLEY_PREFIX = ("ngõ", "hẻm", "kiệt")
alts = []
for s, sc in A["alternatives"].items():
    for oid, r in sc["routes"].items():
        okey = "KCN006" if oid == "KCN006_CONNECTOR_CANDIDATE" else oid
        row = {"scenario": s, "origin": oid, "route_id": f"ROAD_{okey}_PORT001_GATE", "filter_policy": POL[s],
               "excluded_edges": sc["excluded_edge_count"], "routing_status": r["routing_status"]}
        if r["routing_status"] != "CANDIDATE_FOUND":
            row.update(distance_km="", delta_vs_contract_km="", edge_count="", oneway_against="", blocked_edges="", unknown_edges="",
                       unknown_turns="", osm_path_classification="", remaining_legal_names_in_scope="", hp_core_named_sequence="",
                       review_label="UNROUTABLE", reason=r["reason"] + ("; diagnosis: " + D3_REASON if s.startswith("S3") else ""),
                       suitability_flags="")
        else:
            cs = r["contract_screen"]
            rem = legal_summary(r["legal_edges"])
            alley = any(x["road"].lower().startswith(ALLEY_PREFIX) for x in r["hp_core_sequence"])
            label = "RESTRICTED" if (cs["unknown_edge_count"] or cs["unknown_turn_count"] or rem or alley) else "UNVERIFIED"
            row.update(distance_km=f"{r['distance_km']:.9f}",
                       delta_vs_contract_km=f"{r['distance_km'] - base[okey]:.9f}" if okey in base else "",
                       edge_count=r["edge_count"], oneway_against=len(r["oneway_against_direction"]),
                       blocked_edges=cs["blocked_edge_count"], unknown_edges=cs["unknown_edge_count"], unknown_turns=cs["unknown_turn_count"],
                       osm_path_classification=cs["osm_path_classification"],
                       remaining_legal_names_in_scope=";".join(f"{k}:{v:.0f}m" for k, v in sorted(rem.items())),
                       hp_core_named_sequence=" > ".join(f"{x['road']} ({x['length_m']:.0f} m)" for x in r["hp_core_sequence"]),
                       review_label=label, reason="",
                       suitability_flags="; ".join(
                           f"uses alley '{x['road']}' ({x['length_m']:.0f} m): container-tractor suitability not verified"
                           for x in r["hp_core_sequence"] if x["road"].lower().startswith(ALLEY_PREFIX)))
        row.update(status="CANDIDATE" if r["routing_status"] == "CANDIDATE_FOUND" else "NO_CANDIDATE",
                   verification_status="PENDING", operational_status="NEEDS_VERIFICATION", logistics_ready="false", evidence_file=ANALYSIS)
        alts.append(row)
write("hict_alternatives.csv", alts)

# ------------------------------------------------------------------------------------------- G. KCN004/005/006
k6 = A["kcn006_trials"]
kcn = [
    {"node_id": "KCN004", "check": "access=no avoidance", "result": "ROAD-FINAL contract candidate avoids the 13 access=no edges of Phố Cổng Tiền (+18 m); kept as evidence",
     "status": "UNVERIFIED", "evidence_file": "data/research/road-final-review-v1-2026-12-10/kcn004_checks.csv"},
    {"node_id": "KCN004", "check": "HICT legal", "result": next(h["legal_assessment"] for h in hict if h["origin_id"] == "KCN004"),
     "status": "RESTRICTED", "evidence_file": ANALYSIS},
    {"node_id": "KCN005", "check": "gate and access right", "result": "no official gate or access-right source found (bacninh.gov.vn blocks bots; manual collection required)",
     "status": "UNVERIFIED", "evidence_file": "data/research/road-final-review-v1-2026-12-10/kcn005_checks.csv"},
    {"node_id": "KCN005", "check": "HICT legal", "result": next(h["legal_assessment"] for h in hict if h["origin_id"] == "KCN005"),
     "status": "RESTRICTED", "evidence_file": ANALYSIS},
]
for rid, t in k6.items():
    names = legal_summary(t["legal_edges"])
    kcn.append({"node_id": "KCN006", "check": f"connector 3328106640 trial {rid}",
                "result": f"{t['distance_km']:.3f} km, {t['edge_count']} edges; legal names in scope: " + (", ".join(sorted(names)) or "none"),
                "status": "BLOCKED_ORIGIN_CONNECTOR (research connector approved for research only; operational data unchanged)", "evidence_file": ANALYSIS})
write("kcn_checks.csv", kcn)

# ------------------------------------------------------------------------------------------- H. restrictions + conditions
cond = []
for s in S:
    if s["validity_2026_12"] in ("NOT_FOUND", "NOT_RETRIEVED", "OUT_OF_ROUTE_SCOPE"):
        continue
    cond.append({"source_id": s["source_id"], "validity_2026_12": s["validity_2026_12"], "roads": s["roads"], "scope": s["scope_from_to"],
                 "vehicle_types": s["vehicle_types"], "weight_rule": s["weight_rule"], "weight_basis": s["weight_basis"],
                 "height_rule": s["height_rule"], "time_window_local": s["time_window_local"], "exceptions": s["exceptions"],
                 "applied_in_review": "yes" if s["validity_2026_12"] in ("IN_FORCE_TEXT_RETRIEVED", "IN_FORCE_STATUS_UNCONFIRMED") else "no"})
write("restrictions_conditions.csv", cond)
TIME = [("HP_QD11_2026", "peak_morning", "06:00", "08:00", "23:00 (prev day)", "01:00"),
        ("HP_QD11_2026", "peak_noon", "11:30", "12:30", "04:30", "05:30"),
        ("HP_QD11_2026", "peak_evening", "16:30", "18:30", "09:30", "11:30"),
        ("HP_QD11_2026", "night", "22:00", "06:00 (next day)", "15:00", "23:00")]
write("time_windows.csv", [{"source_id": a, "window": b, "start_ict": c, "end_ict": d, "start_utc": e, "end_utc": f,
                            "applies_to": "goods vehicles on restricted (signed) urban roads, Đ6.1a", "interpretation": "UNRESOLVED_WHICH_STREETS",
                            "route_time_known": "false (traversal time MISSING)"} for a, b, c, d, e, f in TIME])

# ------------------------------------------------------------------------------------------- I. provenance / J. unverified / L. handoff
prov = []
for h in hict:
    prov.append({"route_id": h["route_id"], "osm_snapshot": A["osm_data_timestamp"], "graph_sha256": A["graph_sha256"], "pbf_sha256": A["pbf_sha256"],
                 "legal_sources": "HP_QD11_2026;HP_QD18_2020;HP_QD28_2017_SUPERSEDED;BN_CAU_HO_2025_REOPEN;VN_TT12_2025_TT19_2026",
                 "method": "PBF way name + area box match on contract candidate edges; scenario re-routing with contract filter + documented exclusions",
                 "verification_status": "PENDING",
                 "limitations": "OSM is not a legal permit; legal scope of boundary roads unresolved; signage not surveyed; vehicle mass/height/time MISSING",
                 "evidence_file": ANALYSIS})
write("provenance.csv", prov)
write("unverified_sources.csv", [{"source_id": s["source_id"], "validity_2026_12": s["validity_2026_12"], "what_is_missing": s["validity_basis"],
                                  "next_step": {"HP_QD11_2026": "obtain official text from congbao.haiphong.gov.vn or vbpl.vn manually",
                                                "HP_QD18_2020": "confirm validity via official database / Sở Tư pháp list QĐ 428/QĐ-UBND",
                                                "BN_CAU_HO_2025_REOPEN": "obtain the Ban QLDA 3 / Cục Đường bộ notice; check current signage",
                                                "VN_DRVN_HP_BRIDGES_2025": "open 2026 update attachment manually",
                                                "HP_QD356_2026": "ask the requester for the exact document reference",
                                                "HP_QD428_2026": "read the list manually (login)",
                                                "VN_DRVN_2026_UPDATES": "download attachments manually"}.get(s["source_id"], "manual confirmation")}
                                 for s in S if s["verification_status"] == "PENDING"])
write("integration_handoff.csv", [
    {"item": "routes.csv / data/processed", "action": "NO_CHANGE", "condition": "no route is VERIFIED; alternatives stay research CANDIDATE"},
    {"item": "vehicle_profiles.json", "action": "NEEDS_DATA", "condition": "axle count, kingpin distance, tare, payload, height, departure time (vehicle_profile_requirements.csv)"},
    {"item": "HICT route choice", "action": "OWNER_DECISION", "condition": "choose between contract path (central-area boundary roads) and S1/S2/S3 candidates after legal scope is confirmed"},
    {"item": "Cầu Hồ OSM tag", "action": "REPORT_TO_OSM_AFTER_FIELD_CHECK", "condition": "hgv:conditional weight>=15 appears outdated (reopened 25/01/2025); do not edit locked graph"},
    {"item": "data/source_registry.csv", "action": "APPEND_AFTER_APPROVAL", "condition": "HP_QD11_2026, VN_TT12_2025_TT19_2026, BN_CAU_HO_2025_REOPEN with official text"},
    {"item": "KCN006 connector", "action": "KEEP_BLOCKED_ORIGIN_CONNECTOR", "condition": "operational routes unchanged; connector 3328106640 research-only"},
])

# ------------------------------------------------------------------------------------------- evidence register + manifest
reg = []
for s in S:
    if not s["evidence_file"]:
        continue
    reg.append({"evidence_id": "EVRL_" + s["source_id"], "source_name": s["publisher"], "source_type": s["source_type"], "source_url": s["source_url"],
                "accessed_at": s["accessed_at"], "publication_date": s["issue_date"], "evidence_file": s["evidence_file"],
                "evidence_sha256": s["evidence_sha256"], "distribution": s["distribution"], "quote": s["quote"],
                "data_status": "real" if s["source_type"] == "official" else "estimated", "verification_status": s["verification_status"],
                "limitations": s["validity_basis"]})
reg.append({"evidence_id": "EVRL_EXCERPTS", "source_name": "short quotations of the legal sources", "source_type": "derived", "source_url": "",
            "accessed_at": AS_OF, "publication_date": AS_OF, "evidence_file": EXCERPTS, "evidence_sha256": sha(ROOT / EXCERPTS),
            "distribution": "IN_REPO_SHORT_QUOTATION", "quote": "", "data_status": "estimated", "verification_status": "PENDING",
            "limitations": "quotes only; see LOCAL_ONLY archives"})
reg.append({"evidence_id": "EVRL_ANALYSIS", "source_name": "OpenStreetMap contributors (ODbL 1.0) via locked graph and PBF", "source_type": "derived",
            "source_url": F["graph_source_url"], "accessed_at": F["graph_accessed_at"], "publication_date": A["osm_data_timestamp"][:10],
            "evidence_file": ANALYSIS, "evidence_sha256": sha(ROOT / ANALYSIS), "distribution": "IN_REPO_ODBL_ATTRIBUTED", "quote": "",
            "data_status": "estimated", "verification_status": "PENDING", "limitations": "OSM is not field or legal verification"})
reg.append({"evidence_id": "EVRL_S3_DIAGNOSIS", "source_name": "OpenStreetMap contributors (ODbL 1.0) via locked graph and PBF", "source_type": "derived",
            "source_url": F["graph_source_url"], "accessed_at": F["graph_accessed_at"], "publication_date": A["osm_data_timestamp"][:10],
            "evidence_file": f"{REL}/evidence/s3_diagnosis.json", "evidence_sha256": sha(PKG / "evidence/s3_diagnosis.json"),
            "distribution": "IN_REPO_ODBL_ATTRIBUTED", "quote": "", "data_status": "estimated", "verification_status": "PENDING",
            "limitations": "reachability without turn restrictions; explains S3 UNROUTABLE, not a route"})
write("evidence_register.csv", reg)

LOCAL_META = {}
for path, sid in LOCAL.items():
    p = ROOT / path
    s = SRC.get(sid, {})
    url = s.get("source_url") or {"HP_QD18_2020_STATUS_PAGE": "https://luatvietnam.vn/giao-thong/quyet-dinh-18-2020-qd-ubnd-hai-phong-quy-dinh-to-chuc-giao-thong-254380-d2.html"}[sid]
    if not p.is_file():
        raise SystemExit("LOCAL_ONLY archive missing on this machine: " + path)
    LOCAL_META[path] = {"sha256": sha(p), "evidence_id": "EVRL_" + sid, "source_url": url, "accessed_at": AS_OF,
                        "publisher": s.get("publisher") or "LuatVietnam (legal database, commercial)",
                        "reason": "NOT_REDISTRIBUTED_LICENCE_NOT_VERIFIED: Firecrawl markdown rendering of a third-party page; short quotes in legal_excerpts.md"}
    if not any(r["evidence_file"] == path for r in reg):
        reg.append({"evidence_id": "EVRL_" + sid, "source_name": LOCAL_META[path]["publisher"], "source_type": "legal_database", "source_url": url,
                    "accessed_at": AS_OF, "publication_date": "2020-07-28", "evidence_file": path, "evidence_sha256": LOCAL_META[path]["sha256"],
                    "distribution": "LOCAL_ONLY", "quote": "", "data_status": "estimated", "verification_status": "PENDING",
                    "limitations": "status page only; end date behind login"})
write("evidence_register.csv", reg)
FILES = sorted(p.relative_to(PKG).as_posix() for p in PKG.rglob("*") if p.is_file() and "__pycache__" not in p.parts
               and p.name not in ("manifest.json", "README.md") and p.relative_to(ROOT).as_posix() not in LOCAL)
manifest = {"package": "road-legal-review-v1-2026-12-10", "base_commit": "6523906", "as_of": AS_OF,
            "graph_sha256": A["graph_sha256"], "pbf_sha256": A["pbf_sha256"], "osm_data_timestamp": A["osm_data_timestamp"],
            "inputs_sha256": {f"{REL}/{n}": sha(PKG / n) for n in FILES},
            "local_only_evidence": {"note": "Archived by the author, not redistributed (reuse terms of hosting sites not verified).", "files": LOCAL_META}}
(PKG / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
print("sources", len(S), "edge rows", len(emap), "hict", len(hict), "alternatives", len(alts))
