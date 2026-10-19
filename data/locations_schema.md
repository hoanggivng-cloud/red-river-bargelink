# Schema dữ liệu vị trí – Role 2

Tài liệu dự án trước bước này chưa có schema CSV `locations`. Schema dưới đây cụ thể hóa `AGENTS.md` mục 5, `data/README.md` và `.claude/commands/check-data.md`; không thay đổi hợp đồng backend/optimizer. Đây là danh mục chuẩn hóa, chưa phải `raw/nodes.csv` hoặc dữ liệu đầu vào tuyến.

`processed/locations.csv` sinh bằng `python data/normalize_locations.py`; không sửa tay. CSV UTF-8 BOM, dấu phẩy, text có dấu phẩy được quote; ô rỗng là unknown, không phải zero. Số thập phân dùng dấu chấm, không dấu phân nhóm. Unicode NFC, gộp khoảng trắng; giữ địa danh lịch sử. ID là chuỗi định danh nội bộ, không phải số liệu đo đạc.

| Cột | Kiểu / quy tắc |
|---|---|
| node_id | Khóa duy nhất; giữ KCN001…KCN008 từ crawler, không đánh lại ID |
| location_type | `KCN`; dự phòng `ICD`, `TERMINAL` khi có điểm đã định danh/nguồn hợp lệ |
| name | Tên chuẩn KCN, giữ hậu tố II/III; chuẩn dấu gạch thành ` - ` trong hai tên ghép |
| old_province_scope | `Bắc Ninh cũ`; phạm vi theo yêu cầu nhiệm vụ, không suy từ tên tỉnh hiện hành |
| address | Địa chỉ KCN được nguồn nêu; không dùng địa chỉ trụ sở chủ đầu tư; chưa có thì rỗng |
| planned_area_ha | Decimal dương, phần KCN nguồn nêu rõ; không cộng giai đoạn/trừ đất đô thị hoặc lấy diện tích ICD/cây xanh |
| area_unit | `ha`, đơn vị diện tích dùng riêng cho trường planned_area_ha |
| investor | Tên theo nguồn, danh sách ngăn bởi `; `; không khẳng định còn hiệu lực hiện tại |
| operational_status | Text nguồn ghi rõ; rỗng khi nguồn chỉ nêu năm thành lập/thời hạn hoạt động |
| location_description | Text nguồn; khoảng cách được nhắc là mô tả lịch sử, không dùng làm route distance |
| representative_gate | Tên cổng đã xác minh riêng; hiện rỗng |
| latitude, longitude | Decimal theo cặp; WGS84, kiểm tra khung 20.6–21.4 / 105.8–107.1 theo check-data; hiện rỗng |
| coordinate_unit, coordinate_crs | `degree`, `EPSG:4326` là quy ước schema khi bổ sung tọa độ, không phải tọa độ đã quan sát |
| coordinate_role | Chỉ `logistics_gate` khi đủ duyệt, hiện rỗng; centroid/boundary không được gán làm cổng |
| osm_type, osm_id, osm_url | `node`/`way`/`relation`, ID dương, URL đối tượng OSM tương ứng; hiện rỗng |
| source_url | URL bài chi tiết chính; nguồn từng trường dùng source_ids/source_registry |
| accessed_at | ISO-8601 UTC với `Z`, chuyển lossless từ offset +00:00 của crawler |
| published_at, effective_at | ISO-8601 khi nguồn xác định rõ; hiện rỗng; không lấy năm quyết định làm ngày công bố bài |
| status | `real` cho nội dung nguồn official; không đồng nghĩa bản ghi đầy đủ hoặc cổng hợp lệ |
| source_type | `official`; tương lai company_web/article/derived→estimated, synthetic→synthetic theo dự án |
| confidence_level | `medium` cho bộ này vì chỉ đối chiếu snapshot lịch sử, chưa xác nhận tính hiện hành |
| owner | `TV2` |
| verification_status | `PARTIALLY_VERIFIED`; không có VERIFIED cấp bản ghi hiện tại |
| field_verification | JSON object cho 6 trường nghiệp vụ và 3 trường cổng/tọa độ: `VERIFIED`, `MISSING`, `PENDING_HUMAN_REVIEW` |
| source_ids | JSON map trường crawler→danh sách source_id; `kcn_name` ánh xạ sang cột `name` |
| logistics_ready | Boolean text `false`; chỉ có danh mục KCN, chưa có cổng/điểm giao nhận |
| note | Biến đổi và hạn chế sử dụng, mâu thuẫn diện tích |

## Truy vết và dữ liệu thiếu

`data/source_registry.csv`: source_id duy nhất, param_id tham chiếu `param_catalog.csv`, node_id/field/value/unit, source_url, accessed_at, quote nguyên văn, evidence_file, metadata nguồn. Mỗi quote là một dòng; nhiều dòng có thể hỗ trợ cùng trường/chủ đầu tư. Các số trong mô tả vẫn nằm trong quote đã truy vết, không tách thành tham số vận tải. 20 ha ICD được ghi riêng là một **mention chưa định danh**, không thành diện tích KCN hoặc node logistics.

`param_catalog.csv` chỉ kê khai tham số **đã có giá trị** trong bước này. Toàn bộ trường thiếu được liệt kê trong `data_gaps.csv`, không được hiểu là bộ tham số P0 toàn dự án đã đủ. Các khoảng min/mode/max để rỗng vì không có nguồn khoảng số phù hợp; số liệu từng giai đoạn không phải khoảng thống kê.

`processed/icd_terminal_validation_queue.csv` có ID ứng viên riêng, reference_file/quote và action; ứng viên nêu trong phạm vi dự án có source_url trống vì chưa tra nguồn địa lý. Không đưa các ứng viên chưa định danh vào `locations.csv`. Nhãn TERMINAL_SCOPE chỉ là vùng tìm terminal, không phải terminal cụ thể đã xác minh.

`processed/locations_normalization_manifest.json`: SHA-256 toàn bộ đầu vào collection trừ cache Python và raw CSV, số liệu kiểm tra. Bằng chứng HTML gốc giữ nguyên. Script không có HTTP/network, không import/chạy crawler. Quy định robots.txt hiện tại chưa được chứng minh cho lần crawl lịch sử; chỉ dùng lại snapshot, không khẳng định lần thu cũ tuân thủ robots.txt.

## Bổ sung tọa độ OSM

1. Đọc hàng đợi `processed/osm_lookup_queue.csv`; ứng viên ICD/terminal phải định danh trước khi tra cổng.
2. Tra thủ công trên OpenStreetMap, lưu object URL/type/id và bằng chứng. Boundary/tâm polygon chỉ giúp nhận diện khu, không dùng làm cổng logistics.
3. Sao chép `validation/osm_review_template.csv` thành `validation/osm_reviews.csv`. Nhập tọa độ cổng, `coordinate_role=logistics_gate`, tên cổng, reviewer, thời gian UTC, bằng chứng quote chứa tọa độ và xác minh tiếp cận xe tải; đặt APPROVED chỉ sau khi kiểm tra thực tế trên nguồn phù hợp. Không tự duyệt kết quả geocoder.
4. Chạy script để kiểm tra intake: cặp tọa độ, khung dự án, decimal-dot, ID/URL OSM, file bằng chứng trong data/, quote và reviewer. Điểm nằm trong khung chưa chứng minh nằm đúng KCN hoặc đúng cổng; con người phải đối chiếu vị trí và đường vào.
5. **Chưa tự động đưa tọa độ vào locations.** Sau khi duyệt, cần bước tích hợp registry/catalog và gán source_ids cho từng trường tọa độ/cổng bằng script; không sửa tay processed. Lần này chỉ chuẩn bị và kiểm tra cơ chế tiếp nhận, chưa có review nào được nhập.

Không thu cước phí, thời gian vận tải hay năng lực terminal từ suy luận. Không sửa NestJS, React, Docker hoặc Optimization Engine.
