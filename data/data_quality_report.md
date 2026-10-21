# Data quality report – Role 2

Báo cáo offline sinh từ snapshot có accessed_at ngày 19/10/2026 (UTC). Không tải lại website; giữ nguyên collection/ và raw/.

**8/8 bản ghi hợp lệ về cấu trúc và truy vết; 0/8 sẵn sàng dùng làm điểm logistics.** Không có ID/tên/URL chi tiết trùng trong đầu vào chính. 29/48 trường nghiệp vụ được đối chiếu snapshot; còn 19 ô thiếu/chờ xác minh.

VERIFIED chỉ áp dụng giá trị khớp nguồn đã lưu. Không đồng nghĩa còn hiệu lực hiện tại hoặc đã xác minh cổng. Toàn bộ bản ghi PARTIALLY_VERIFIED; confidence_level=medium do thông tin lịch sử/ngày hiệu lực chưa biết.

| Trường | Có nguồn đối chiếu | Thiếu/chờ |
|---|---:|---:|
| kcn_name | 8 | 0 |
| address | 2 | 6 |
| planned_area_ha | 3 | 5 |
| investor | 8 | 0 |
| operational_status | 0 | 8 |
| location_description | 8 | 0 |

Tọa độ thủ công PENDING: 8; thiếu cặp tọa độ: 0; cổng logistics chưa xác minh: 8. Ngày hiệu lực thiếu ở cả 8. Không thêm cước phí, lịch chuyến, năng lực hay khoảng cách tuyến.

Giai đoạn địa lý tiếp theo: xem [geospatial_data_quality_report.md](geospatial_data_quality_report.md); nodes_pending.csv tách khỏi nodes.csv chính thức. Báo cáo này giữ phạm vi chuẩn hóa ban đầu.

## Dữ liệu nghi ngờ và hành động

| ID | Tên | Vấn đề diện tích / rà soát |
|---|---|---|
| KCN001 | KCN Quế Võ | Địa chỉ giữ địa danh lịch sử; chưa cập nhật hành chính.  Manual PENDING_COORDINATE_VERIFICATION UNKNOWN: ; nguồn bản đồ chưa xác minh. Tổng diện tích không được nguồn nêu; 20 ha là ICD, không phải diện tích KCN. |
| KCN002 | KCN Quế Võ II | Địa chỉ giữ địa danh lịch sử; chưa cập nhật hành chính. AREA_AMBIGUOUS: 270; 569.4 ha; see area_evidence Manual PENDING_COORDINATE_VERIFICATION UNKNOWN: ; nguồn bản đồ chưa xác minh. |
| KCN003 | KCN Quế Võ III | Địa chỉ giữ địa danh lịch sử; chưa cập nhật hành chính.  Manual PENDING_COORDINATE_VERIFICATION UNKNOWN: ; nguồn bản đồ chưa xác minh. |
| KCN004 | KCN Yên Phong | Địa chỉ giữ địa danh lịch sử; chưa cập nhật hành chính. AREA_AMBIGUOUS: 314; 351 ha; see area_evidence Manual PENDING_COORDINATE_VERIFICATION ROAD_ACCESS_REFERENCE: Vòng xuyến đường YP8, KCN Yên Phong giai đoạn 1.; nguồn bản đồ chưa xác minh. |
| KCN005 | KCN Yên Phong II | Địa chỉ giữ địa danh lịch sử; chưa cập nhật hành chính.  Manual PENDING_COORDINATE_VERIFICATION UNKNOWN: ; nguồn bản đồ chưa xác minh. |
| KCN006 | KCN Tiên Sơn | Địa chỉ giữ địa danh lịch sử; chưa cập nhật hành chính. AREA_AMBIGUOUS: 30; 449 ha; see area_evidence Manual PENDING_COORDINATE_VERIFICATION UNKNOWN: ; nguồn bản đồ chưa xác minh. |
| KCN007 | KCN Đại Đồng - Hoàn Sơn | Địa chỉ giữ địa danh lịch sử; chưa cập nhật hành chính. AREA_AMBIGUOUS: 272; 96 ha; see area_evidence Manual PENDING_COORDINATE_VERIFICATION UNKNOWN: ; nguồn bản đồ chưa xác minh. |
| KCN008 | KCN Nam Sơn - Hạp Lĩnh | Địa chỉ giữ địa danh lịch sử; chưa cập nhật hành chính.  Manual PENDING_COORDINATE_VERIFICATION UNKNOWN: ; nguồn bản đồ chưa xác minh. |

- Quế Võ II: 270 ha và 569,4 ha mâu thuẫn; để trống.
- Yên Phong và Đại Đồng–Hoàn Sơn: số liệu từng giai đoạn, không tự cộng. Tiên Sơn: tổng gồm đất đô thị, không tự trừ.
- Quế Võ III: 300 ha; Yên Phong II: 1000 ha phần KCN; Nam Sơn–Hạp Lĩnh: 800 ha phần KCN. Số nguồn 1.000 được chuẩn hóa 1000; không suy ra tổng mới.
- Giữ địa danh hành chính lịch sử; không đổi sang địa chỉ hiện hành khi chưa có nguồn. Địa chỉ doanh nghiệp không được gán thành địa chỉ KCN.
- CSV đời đầu: 8 dòng nhưng chỉ 1 raw_excerpt chung (menu/footer), thiếu accessed_at; loại khỏi đầu vào, không coi là 8 bản ghi mới/trùng cần xóa.
- Crawler có quy tắc đổi dấu chấm nhóm nghìn; cần ngữ cảnh tiếng Việt để tránh nhầm dấu thập phân. Pipeline chỉ chấp nhận numeric decimal-dot có quote đối chiếu.
- Quy định AGENTS.md hiện cấm crawler trên *.bacninh.gov.vn; snapshot cũ chưa có bằng chứng robots.txt. Không chạy lại crawler; nguồn bổ sung phải thu thủ công.

## ICD, terminal và OSM

4 ứng viên trong icd_terminal_validation_queue.csv: ICD Quế Võ, terminal đại diện Đình Vũ chưa chọn, terminal Lạch Huyện chưa chọn, và ICD được nhắc trong bài KCN Quế Võ chưa định danh. Đây là đầu việc xác minh, không phải 4 địa điểm đã xác nhận. Không hợp nhất hai ứng viên ICD.

osm_lookup_queue.csv gồm 8 KCN chờ tra cổng và 4 ứng viên chờ định danh. Tọa độ thủ công mang trạng thái PENDING_COORDINATE_VERIFICATION trong field_verification. KCN004 là ROAD_ACCESS_REFERENCE; 7 điểm còn lại UNKNOWN, không phải điểm OSM hay cổng đã duyệt. validation/osm_review_template.csv vẫn là luồng duyệt cổng riêng; không dùng điểm tham chiếu để thay thế review.

## /check-data (thực hiện chỉ đọc sau sinh dữ liệu)

| Nhóm | Kết quả | Chi tiết |
|---|---|---|
| A – cấu trúc Role 2 | PASS | 8 ID duy nhất, UTF-8, đúng schema locations; registry/catalog có khóa duy nhất |
| A – cấu trúc toàn dự án | FAIL | Thiếu: data/raw/nodes.csv, data/raw/routes.csv |
| B – metadata/đơn vị | PASS | official→real; ha, text; UTC; source param_id có catalog; không min/mode/max giả |
| B – tọa độ | WARN | Chưa có 8 cặp tọa độ; không đánh PASS vị trí chưa xác minh |
| B – routes FK | TODO | Không có nodes.csv/routes.csv; chưa kiểm tra quan hệ tuyến |
| C – truy vết nguồn crawler | PASS | Quote khớp snapshot; hash đủ 9 request; diện tích khớp quote; các nguồn crawler có URL, UTC, evidence_file |
| C – tọa độ thủ công | FAIL | 8 điểm chưa có URL/thời gian truy cập; chỉ lưu PENDING theo yêu cầu, không coi là nguồn xác minh |
| C – hiệu lực | WARN | published_at/effective_at chưa xác định; số liệu có mốc lịch sử trong quote, không đại diện hiện trạng |
| D – P0 có trong catalog hiện tại | PASS | Mỗi tham số đã điền có nguồn official; catalog không bao phủ P0 toàn dự án |
| D – độ phủ logistics | WARN | Thiếu địa chỉ, diện tích, trạng thái, cổng; ghi đủ data_gaps.csv |

Các kiểm tra số âm, tỷ lệ, synthetic seed: N/A ở bộ dữ liệu này, không có các tham số đó. Không khai báo published_at trước 2025 vì chưa xác định ngày công bố; các mốc lịch sử trong nội dung cần rà soát thủ công.

**Gate W1 toàn dự án: CHƯA ĐẠT** do thiếu nodes/routes và dữ liệu logistics. Bộ danh mục KCN có thể review riêng; không dùng để chạy tuyến tối ưu hay hiển thị cổng đã xác minh.

Registry chuẩn hóa: 50 trích dẫn cho 46 tham số, gồm 29 trường KCN, 1 số liệu ICD chưa định danh và tọa độ thủ công PENDING; gaps: 75 đầu việc. Namespace GEO được giữ riêng. manifest locations_normalization_manifest.json lưu hash mọi tệp collection (trừ cache Python) và raw đầu vào để kiểm chứng không bị sửa.

Chạy lại: `python data/normalize_locations.py`. Chỉ kiểm tra, không ghi: `python data/normalize_locations.py --check`. Kiểm thử: `python -m unittest discover -s data/tests -p "test_*.py"`.
