# Phase 1 – Logistics Location Data

## Scope và file

`processed/nodes_candidates.csv` là view MVP **12/12 tọa độ ứng viên**: KCN001…KCN008, ICD001_GATE/BERTH, PORT001_GATE/BERTH. Dùng nguyên header schema nodes hiện tại, PENDING, coordinate_type=UNKNOWN; tên gate/berth chỉ là vai trò đề xuất. `processed/nodes.csv` giữ allowlist VERIFIED, không nhận điểm chưa xác minh. `nodes_pending.csv` giữ 19 mục nghiên cứu, không phải số node của MVP (bao gồm các cơ sở cha và terminal lịch sử chưa chọn).

Nguồn 4 điểm logistics ở **cùng** `collection/manual_logistics_nodes.csv`, không tạo nguồn nhập trùng. Giữ nguyên 2 dòng ICD và dữ liệu 8 KCN; file evidence cùng tên ghi lời người dùng. `logistics_node_details.csv` sinh từ pipeline giữ facility_id/node_type chi tiết, coordinate_crs=EPSG:4326 và logistics_ready=false. PORT001 là ID facility nội bộ TC-HICT, liên hệ mục TER001 đã có; không tạo terminal vật lý mới. Không đổi hợp đồng Backend/Optimizer hay schema nodes; ánh xạ PORT_GATE→TERMINAL, PORT_BERTH→BERTH, ICD_GATE→ICD, BARGE_TERMINAL→BERTH. Không nhầm chức năng đề xuất với coordinate_type=GATE đã xác minh.

Builder: `geospatial/build_nodes.py`; registry/catalog/gaps dùng namespace GEO như trước, normalizer giữ namespace này. Schema locations.csv chỉ dành cho 8 KCN, không thêm ICD/PORT.

## Validation

Chạy normalize_locations.py, build_nodes.py, rồi hai script với --check. Chạy unittest discover -s data/tests; kiểm tra hai lần sinh file cho kết quả byte-identical và không tăng ID. So hash locations.csv, manual_coordinates.csv, raw KCN và nodes.csv trước/sau; so các dòng nguồn và staging cũ vẫn tồn tại.

Các kiểm tra định dạng/khung WGS84 không chứng minh tọa độ trùng vị trí thực tế hoặc cổng container. Tất cả 12 điểm chờ xác minh, logistics_ready=false; cổng/bến không được tự VERIFIED.

## Provenance còn thiếu

Cả 12 điểm thiếu URL bản đồ gốc và accessed_at; chỉ có dữ liệu do người dùng cung cấp và quote ghi nhận trong repo. recorded_at là thời điểm tiếp nhận, không phải lúc kiểm tra bản đồ. Không tự gán Google Maps hoặc OSM. Registry ghi derived/estimated, low confidence. **FAIL độ đầy đủ nguồn; không FAIL định dạng tọa độ chỉ vì thiếu URL.**

Phân biệt bằng chứng tọa độ, bằng chứng HICT có dịch vụ/bến sà lan và bằng chứng tuyến Quế Võ→HICT hiện khai thác. Chỉ loại thứ hai có tài liệu khai thác đã lưu; không suy ra hai loại còn lại. KCN là điểm đại diện (KCN004 tham chiếu vòng xuyến YP8), không chứng minh đường vào phù hợp container.

Chưa tính khoảng cách, đường thủy, chi phí hoặc lịch. Mạng logic KCN→ICD_GATE→ICD_BERTH→PORT_BERTH là ý định kết nối PENDING; không tạo routes vận hành.

Kết quả Phase 1 cần tách: **Coordinate collection COMPLETE**, **Coordinate verification PENDING**, và **Data pipeline validation** theo kết quả chạy kiểm thử thực tế. Cập nhật kết quả cụ thể trong báo cáo cuối; không coi đủ 12 tọa độ là đủ điều kiện định tuyến hoặc Gate W1 toàn dự án.

Kết quả thực chạy 20/10/2026: **19/19 unittest PASS**; normalize --check và build_nodes --check PASS; hai lần chạy toàn pipeline cho CSV byte-identical; hash 8 KCN/manual_coordinates/raw/nodes chính thức không đổi; mọi dòng nguồn và staging cũ vẫn được giữ. **Data pipeline validation PASS.** Độ đầy đủ nguồn tọa độ vẫn FAIL (12 điểm), verification PENDING.

File thay đổi/tạo trong lượt này: collection/manual_logistics_nodes.csv, collection/manual_logistics_nodes_evidence.md, geospatial/build_nodes.py, tests/test_geospatial.py, processed/nodes_candidates.csv (mới), processed/nodes_pending.csv, processed/logistics_node_details.csv, processed/locations_normalization_manifest.json, source_registry.csv, param_catalog.csv, data_gaps.csv, geospatial_data_quality_report.md và phase1_locations.md. nodes.csv, locations.csv và raw data giữ nguyên nội dung. Không sửa Backend/Frontend/Optimizer/Docker/PostgreSQL, không commit/push.
