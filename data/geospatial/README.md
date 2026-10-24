# Geospatial evidence – Role 2

Hiện không thu được tọa độ vì Overpass timeout và các hạn chế truy cập được ghi trong fetch_manifest.json/access_diagnostics.json. Không kết luận OSM không có dữ liệu. Các nguồn của đơn vị khai thác cảng đã tải được, lưu HTML nguyên bản và SHA-256.

## Tái chạy

```powershell
python data/geospatial/collect_sources.py --direct
python data/geospatial/build_nodes.py
python data/geospatial/build_nodes.py --check
python data/normalize_locations.py --check
python -m unittest discover -s data/tests -p "test_*.py"
```

Collector kiểm tra robots từng host; 404 = không có robots policy, disallow thì bỏ qua; lỗi robots không rõ chính sách chỉ cho phép API công khai được người dùng yêu cầu, không tải HTML. HTML tải đã có được tái sử dụng; cần xem nhật ký trước khi thu lại. Không gọi API bị robots chặn, không bỏ TLS verification. Mỗi response lưu thời điểm UTC và hash. Lỗi mạng không phải bằng chứng không tồn tại đối tượng.

Truy vấn tìm khu đất industrial/port trong khung dự án. Đây là bước khám phá, không đảm bảo tìm mọi KCN hoặc gate. Alias khớp tên chính xác và giữ II/III; nhiều đối tượng/phân khu phải rà soát thủ công. `query.overpassql` lưu truy vấn đã thử. Cần bổ sung truy vấn entrance/gate gắn ranh giới sau khi API trả được đối tượng; không tự chọn cổng gần nhất.

`processed/nodes_pending.csv` gồm KCN/ICD/bến/terminal chưa có tọa độ được xác minh. `processed/nodes.csv` là allowlist chính thức, hiện chỉ có header. `osm_coordinate_candidates.csv` lưu mọi khớp OSM khi có, trạng thái PENDING; không tự promote.

Các cột nodes: node_id, name, type (KCN/ICD/BERTH/TERMINAL), latitude, longitude (cặp decimal WGS84), coordinate_type (GATE/CENTROID/UNKNOWN), source_url, accessed_at (UTC), verification_status (PENDING/VERIFIED); thêm osm_url, evidence_file, identity_status, barge_status, route_status và note để phân biệt từng mức bằng chứng. Source URL ở dòng không có tọa độ là nguồn định danh/mô tả, không phải nguồn tọa độ. KCN chưa có nguồn tọa độ để trống URL tọa độ, giữ URL định danh trong note và locations.csv.

CENTROID là nhãn giao tiếp yêu cầu cho `center` Overpass; center này thực chất là tâm bounding box, không nhất thiết nằm trong polygon. GATE là tag entrance/barrier=gate, chưa đủ chứng minh xe container tiếp cận hoặc tính đúng đối tượng. UNKNOWN dùng khi không có tọa độ hoặc POI chưa biết vai trò. Dataset chính thức chỉ chấp nhận điểm GATE + VERIFIED sau đối chiếu vị trí/cổng, đường xe tải, file nguồn chứa số tọa độ, người duyệt và thời gian. Bến thủy cần xác minh điểm giao nhận/neo cập riêng; không sao chép tâm terminal hay tọa độ cổng đường bộ thành vị trí bến.

Chưa có review đầu vào nên builder **không có nhánh tự tạo VERIFIED**. Muốn promote phải bổ sung bộ review theo validation/osm_review_template.csv và tích hợp registry qua script sau khi đủ bằng chứng. Không sửa processed bằng tay. Tọa độ ứng viên khi thu được sẽ có dòng registry riêng cho lat/lon; nguồn OSM do cộng đồng đóng góp dùng derived/estimated, không official/real. Nguồn công ty khai thác cảng dùng company_web/estimated, confidence tối đa medium.

Các namespace GEO_* trong source_registry/data_gaps và GEO. trong param_catalog do builder địa lý quản lý; normalizer giữ lại chúng khi chạy lại. Dữ liệu crawler gốc, raw CSV và locations không đổi trong bước địa lý. Không sinh routes hay ma trận khoảng cách.
