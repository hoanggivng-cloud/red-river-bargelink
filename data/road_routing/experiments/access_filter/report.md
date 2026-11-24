# Thử nghiệm lọc hạn chế đường bộ — TV2

Kết quả ngoại tuyến, chưa xác minh phù hợp xe container. Không commit/push.

## Phạm vi và chính sách

- Đọc AGENTS.md và .claude/rules/data.md từ stash@{0} vì bản main không có hai file này; không restore stash.
- Giữ nguyên hướng cạnh, cạnh song song, độ dài, tọa độ và đúng OSM node đã snap; không thêm cạnh, không re-snap.
- strict: loại cạnh nếu bất kỳ access/vehicle/motor_vehicle/hgv có giá trị no hoặc private. List tag sau simplification: một phần tử cấm cũng đủ loại toàn cạnh; có thể loại quá mức.
- specific_permission_sensitivity: cho phép lại cạnh bị loại nếu tag cụ thể nhất trong hgv → motor_vehicle → vehicle → access là yes/designated/permissive. Không áp dụng nếu gặp list nhiều phần tử. Đây là giả định thử độ nhạy, không phải quyết định quyền đi hợp pháp.
- conditional_closed_sensitivity: strict cộng đóng mọi cạnh có conditional. Không có lịch khởi hành, tải trọng hay quyền giao nhận nên không suy đoán điều kiện đúng/sai.
- destination/delivery/customers/permit/agricultural/forestry và tag kích thước/tải trọng được liệt kê để duyệt; strict giữ các giá trị này để cô lập tác động bộ lọc no/private, không tự coi là quyền container. Không có dữ liệu phương tiện để đánh giá giới hạn hình học.
- Tag vắng trong GraphML chỉ có nghĩa không được lưu; không chứng minh tag đó vắng trong OSM gốc. Không có PBF gốc tại workspace để phục hồi tag/quan hệ turn restriction.

## Kết quả từng OD (km)

| Tuyến | Trước (routes.csv) | strict | Chênh km | Chênh % | Kết quả |
|---|---:|---:|---:|---:|---|
| ROAD_KCN001_ICD001_GATE | 16.818367 | 16.818366758 | -0.000000000 | -0.000000 | SUCCESS |
| ROAD_KCN001_PORT001_GATE | 109.960330 | 109.960330316 | -0.000000000 | -0.000000 | SUCCESS |
| ROAD_KCN002_ICD001_GATE | 5.267460 | 5.267459709 | -0.000000000 | -0.000000 | SUCCESS |
| ROAD_KCN002_PORT001_GATE | 98.409423 | 98.409423267 | -0.000000000 | -0.000000 | SUCCESS |
| ROAD_KCN003_ICD001_GATE | 10.053845 | 10.053844640 | -0.000000000 | -0.000000 | SUCCESS |
| ROAD_KCN003_PORT001_GATE | 103.195808 | 103.195808198 | -0.000000000 | -0.000000 | SUCCESS |
| ROAD_KCN004_ICD001_GATE | 30.881634 | 30.899923850 | 0.018289651 | 0.059225 | SUCCESS |
| ROAD_KCN004_PORT001_GATE | 123.849437 | 123.849436907 | -0.000000000 | -0.000000 | SUCCESS |
| ROAD_KCN005_ICD001_GATE | 35.814627 | 35.839689249 | 0.025062550 | 0.069979 | SUCCESS |
| ROAD_KCN005_PORT001_GATE | 128.562915 | 128.562914917 | 0.000000000 | 0.000000 | SUCCESS |
| ROAD_KCN006_ICD001_GATE | 31.206966 | 31.206966476 | -0.000000000 | -0.000000 | SUCCESS |
| ROAD_KCN006_PORT001_GATE | 117.297900 | 117.297899985 | 0.000000000 | 0.000000 | SUCCESS |
| ROAD_KCN007_ICD001_GATE | 31.791381 | 31.791380873 | -0.000000000 | -0.000000 | SUCCESS |
| ROAD_KCN007_PORT001_GATE | 116.554862 | 116.554862423 | -0.000000000 | -0.000000 | SUCCESS |
| ROAD_KCN008_ICD001_GATE | 19.790080 | 19.790079979 | -0.000000000 | -0.000000 | SUCCESS |
| ROAD_KCN008_PORT001_GATE | 112.721462 | 112.721461756 | -0.000000000 | -0.000000 | SUCCESS |

## Tổng hợp thực chạy

- Graph gốc: 612279 node, 1424005 cạnh có hướng; strict loại 5138 cạnh. Số này không phải số OSM way duy nhất.
- Baseline Dijkstra tái lập đúng khoảng cách cả 16 tuyến trong sai số 0.000001 km: True. JSON đường gốc không có nên không khẳng định trùng chuỗi cạnh khi có nghiệm đồng hạng.
- Cạnh ứng viên ngoại lệ quyền cụ thể: 10; cạnh chứa conditional: 100.

| Kịch bản | SUCCESS | UNROUTABLE | Tuyến đổi khoảng cách |
|---|---:|---:|---:|
| baseline | 16 | 0 | 0 |
| strict | 16 | 0 | 2 |
| specific_permission_sensitivity | 16 | 0 | 2 |
| conditional_closed_sensitivity | 16 | 0 | 6 |

### Ảnh hưởng ngoại lệ so với strict

Kịch bản quyền cụ thể giữ lại 10 cạnh ứng viên nhưng không đổi khoảng cách/trạng thái của bất kỳ OD nào so với strict. Bảng dưới chỉ liệt kê khác biệt do đóng conditional.

| Kịch bản | Tuyến | strict km/trạng thái | Kịch bản km/trạng thái |
|---|---|---|---|
| conditional_closed_sensitivity | ROAD_KCN004_PORT001_GATE | 123.849436907 | 124.041887407 |
| conditional_closed_sensitivity | ROAD_KCN005_PORT001_GATE | 128.562914917 | 128.981652807 |
| conditional_closed_sensitivity | ROAD_KCN006_PORT001_GATE | 117.297899985 | 117.496656249 |
| conditional_closed_sensitivity | ROAD_KCN008_PORT001_GATE | 112.721461756 | 112.932043536 |

## Snapping và connectivity

- snap_audit.csv kiểm tra lại nearest node bằng haversine (bán kính 6371009 m, giả định tính toán); không đổi tọa độ nguồn. Chỉ kiểm tra 10 endpoint có trong 16 OD; hai điểm bến còn lại không phải endpoint đường bộ.
- endpoint_connectivity.csv ghi in/out degree và thành phần liên thông yếu/mạnh trước/sau. ID component chỉ có nghĩa trong từng kịch bản. Khả năng đi theo chiều OD được kiểm tra bằng Dijkstra, không suy ra từ liên thông yếu.
- Toàn bộ snap cố định trùng nearest node: True. Khoảng snap lớn vẫn cần duyệt cổng thực tế, barrier và đường vào; nearest không chứng minh quyền vào.
- Cả 10 endpoint vẫn cùng một thành phần liên thông mạnh trong strict; không endpoint nào mất toàn bộ cạnh vào/ra. Snap tính lại nằm trong khoảng 7.867–98.649 m; chênh với khoảng snap đã lưu tối đa 0.443 m. Đây là khác biệt phép tính cần ghi nhận, không sửa bảng snap gốc.

## Bằng chứng và giới hạn cần duyệt

- removed_edges.csv: từng cạnh (u,v,key), OSM way ID hoặc danh sách ID, tag và lý do loại. tag_review.csv/tag_inventory.csv bao gồm ngoại lệ, conditional và giới hạn phương tiện được lưu.
- comparison.csv có đủ cả bốn kịch bản; paths.json lưu từng cạnh sử dụng, chỉ thuộc graph gốc và không bị chặn trong kịch bản tương ứng. baseline_restricted_edges.csv chỉ ra cạnh cấm trên baseline tái tính.
- strict.graphml giữ toàn bộ node/thuộc tính/cạnh gốc ngoại trừ tập cạnh bị loại; verification.json đối chiếu digest từng record với graph gốc sau khi trừ đúng tập loại.
- manifest.json ghi hash nguồn trước/sau; graph, routes.csv và mọi CSV processed hiện có được đối chiếu không đổi, bao gồm tọa độ và verification status.
- Thiếu toàn bộ 16 JSON route evidence được routes.csv tham chiếu; chỉ có GraphML để tái lập. nodes.csv chính thức hiện chỉ có header; nodes_candidates.csv và logistics_node_details.csv dùng cho audit snap, không nâng trạng thái.
- Chưa biết tag vehicle/access conditional/except không xuất hiện là do OSM thiếu hay pipeline bỏ tag; cần PBF và cấu hình useful_tags_way gốc. Cần duyệt thời gian cấm, destination/delivery, quyền vào khu tư nhân, tải trọng/kích thước, rào/cổng, hạn chế rẽ.
- Không sửa data/source_registry.csv vì file không tồn tại trên main; nguồn phái sinh được ghi trong source_registry.csv riêng của thử nghiệm. Việc đăng ký vào registry chuẩn là TODO trước khi nhập kết quả vào dữ liệu chính thức.

## Kiểm tra dữ liệu theo /check-data

| Mục | Kết quả | Bằng chứng |
|---|---|---|
| A: cấu trúc dữ liệu chuẩn | FAIL hiện trạng | Thiếu data/param_catalog.csv, data/source_registry.csv, data/raw/nodes.csv, data/raw/routes.csv |
| B: tham chiếu OD chuẩn | FAIL hiện trạng | nodes.csv không có dòng; 10 endpoint của thử nghiệm có trong bảng snap và graph |
| B: tọa độ | Kiểm tra trong snap_audit.csv | Không sửa tọa độ; chưa xác minh cổng thực |
| C: bằng chứng route | FAIL hiện trạng | Thiếu 16 JSON gốc; danh sách tại manifest.json |
| C: nguồn phái sinh | WARN | Registry riêng có quote kết quả thực chạy; chưa tích hợp registry chuẩn |
| D: độ phủ P0 | TODO | Thiếu param_catalog/source_registry chuẩn trên nhánh hiện tại |
| Bất biến đầu vào | PASS | SHA-256 trước/sau trong manifest.json |
| Graph thử nghiệm | PASS | Đã đọc lại XML xuất, so digest node/edge/thuộc tính và số lượng |

Chưa đủ điều kiện kết luận Gate W1/merge dữ liệu. Không tuyến nào được nâng thành VERIFIED.

Chạy lại: `python data/road_routing/experiments/access_filter/run_experiment.py` rồi `python data/road_routing/experiments/access_filter/verify_and_report.py`.
