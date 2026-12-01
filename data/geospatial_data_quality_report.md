# Geospatial data collection & validation

Kết quả: **12/12 tọa độ ứng viên MVP** trong nodes_candidates.csv (8 KCN + 2 ICD + 2 TC-HICT). 19 điểm nghiên cứu/staging cũ và mới giữ riêng trong nodes_pending.csv. **0 tọa độ mới VERIFIED**; nodes.csv giữ 0 điểm đã có.

8/8 KCN ban đầu thiếu tọa độ. nodes_pending.csv giữ PENDING; nodes.csv chỉ có header cho đến khi có cổng/bến đủ bằng chứng. Không tạo tọa độ hoặc chọn tâm KCN làm cổng.

## Nguồn và giới hạn truy cập

Đã thử Overpass private.coffee và kumi qua GET, private.coffee tối thiểu qua POST: timeout. overpass-api.de có robots Disallow /api/: đã bỏ qua. Photon có Disallow /: không dùng. API OSM chính bị từ chối kết nối; mirror nchc không phân giải DNS, osm.jp lỗi chứng chỉ nên không dùng. Không tắt xác minh TLS, không bỏ qua robots. Nhật ký HTTP/timeout chính được lưu fetch_manifest.json; các thử nghiệm chẩn đoán bổ sung ở access_diagnostics.json.

Chưa có kết quả Overpass thành công. Không có kết quả không đồng nghĩa các KCN không tồn tại trong OSM. Cần chạy lại truy vấn khi API khả dụng hoặc lưu export OSM được phép bằng thao tác thủ công.

## ICD và terminal

| ID | Điểm | Bằng chứng sà lan | Tuyến |
|---|---|---|---|
| ICD001 | ICD Tân Cảng - Quế Võ | SOURCE_DOCUMENTED | PENDING |
| BERTH001 | Bến thủy tại ICD Tân Cảng - Quế Võ (chưa định vị riêng) | HISTORICAL_CALL_DOCUMENTED | PENDING |
| TER001 | Tân Cảng HICT - Lạch Huyện | SOURCE_DOCUMENTED | PENDING |
| TER002 | Bến cảng số 4 và bến sà lan Lạch Huyện (khu bến 3–4) | SOURCE_DOCUMENTED_2025 | PENDING |
| TER003 | VIP Green Port | HISTORICAL_CALL_DOCUMENTED | PENDING |
| TER004 | Tân Cảng - 128 Hải Phòng | PENDING | PENDING |
| TER005 | Tân Cảng - 189 Hải Phòng | PENDING | PENDING |

ICD Tân Cảng–Quế Võ được đơn vị khai thác mô tả ở hạ lưu sông Đuống. Trang có cả Đức Long và Châu Phong: chưa chuẩn hóa địa danh hiện hành. Bến thủy là thành phần liên quan nhưng chưa có tọa độ riêng; không sao chép tọa độ ICD sang bến.

HICT có trang dịch vụ sà lan; bài Cảng Hải Phòng 2025 nêu bến sà lan tại bến số 4 Lạch Huyện. VIP Green có bằng chứng chuyến sà lan năm 2020 về ICD. Tân Cảng 128/189 có bằng chứng mạng kết nối từ HICT năm 2018, chưa xác nhận khả năng tiếp nhận sà lan cụ thể. Những bằng chứng này không xác nhận tuyến xuất khẩu, lịch chạy, hạn chế luồng, phương tiện hoặc điều kiện khai thác hiện tại.

## Kiểm tra /check-data

- PASS cấu trúc: ID duy nhất; type/coordinate_type/status đúng enum; hai điểm ICD cùng facility_id, EPSG:4326. Tọa độ thủ công đúng định dạng/khung, không xác nhận đúng cổng/bến.
- FAIL độ đầy đủ nguồn tọa độ ICD/PORT: thiếu URL bản đồ/thời gian truy cập; chỉ có lời cung cấp của người dùng, giữ PENDING và logistics_ready=false.
- PASS: SHA-256 nguồn HTML và đầu vào gốc; source_id/param_id liên kết và quote đối chiếu nguồn. Company_web→estimated, confidence tối đa medium.
- WARN: phạm vi số của 4 tọa độ ICD/PORT đạt; vị trí thực tế/cổng xe/cầu tàu chưa xác minh. 8 tọa độ KCN được sao chép vào view MVP từ locations.csv, không bị builder ghi đè.
- FAIL gate đầu vào địa lý: chưa có cổng KCN và điểm bến/terminal đủ bằng chứng. Toàn bộ tọa độ và điều kiện tiếp cận còn thiếu; data_gaps.csv ghi từng điểm.
- FAIL cấu trúc check-data toàn dự án: data/raw/nodes.csv và data/raw/routes.csv vẫn chưa có; processed/nodes.csv không thay thế hai file này.
- TODO: tiếp nhận sà lan hiện hành ở 128/189; chọn terminal đại diện Đình Vũ; đối chiếu địa chỉ ICD; ranh giới/cổng KCN; các phân khu Yên Phong II; bến thủy ICD chính xác.

**Không tính ma trận khoảng cách, không tạo routes và không đưa PENDING/CENTROID vào dataset chính thức.**

Chạy offline: `python data/geospatial/build_nodes.py`; kiểm tra không ghi: thêm `--check`. Thu nguồn mạng: `python data/geospatial/collect_sources.py --direct`. Mỗi lần thu cần xem robots/log và đối chiếu thủ công đối tượng OSM, không tự chọn theo gần nhất.

Phân loại: GATE = node OSM có entrance/barrier=gate (vẫn PENDING nếu chưa xác minh xe container); CENTROID = center do Overpass trả về (thực chất bounding-box center, không dùng định tuyến); UNKNOWN = chưa có dữ liệu hoặc điểm POI chưa xác định vai trò. Không trường hợp nào tự VERIFIED từ khớp tên.

## Phase 1 MVP – 20/10/2026

Coordinate collection: COMPLETE. Coordinate verification: PENDING. Kiểm tra cấu trúc bằng --check và các test dữ liệu; không coi thiếu nguồn là PASS truy vết.

| node_id | latitude | longitude | status |
|---|---:|---:|---|
| KCN001 | 21.153635 | 106.114523 | PENDING |
| KCN002 | 21.124021 | 106.223056 | PENDING |
| KCN003 | 21.138581 | 106.178801 | PENDING |
| KCN004 | 21.202861 | 106.000222 | PENDING |
| KCN005 | 21.212661 | 105.958254 | PENDING |
| KCN006 | 21.124155 | 105.997971 | PENDING |
| KCN007 | 21.101399 | 105.988489 | PENDING |
| KCN008 | 21.130999 | 106.098371 | PENDING |
| ICD001_GATE | 21.116857 | 106.260613 | PENDING |
| ICD001_BERTH | 21.116497 | 106.258879 | PENDING |
| PORT001_GATE | 20.797024 | 106.903801 | PENDING |
| PORT001_BERTH | 20.797835 | 106.908274 | PENDING |

Cả 12 điểm chưa có URL bản đồ/thời gian truy cập nguồn và chưa xác minh cổng/bến. Các điểm đại diện KCN không bảo đảm tiếp cận xe container. Bằng chứng HICT có dịch vụ/bến sà lan nằm ở terminal_barge_validation.csv; đó không phải bằng chứng tọa độ hoặc tuyến ICD→HICT đang hoạt động. PORT001 là facility ID nội bộ cho TC-HICT, tham chiếu mục nghiên cứu TER001; không tạo terminal vật lý thứ hai. Không thêm node/route giả, khoảng cách, chi phí hoặc lịch. Hai điểm PORT có facility_id=PORT001 trong logistics_node_details.csv.
