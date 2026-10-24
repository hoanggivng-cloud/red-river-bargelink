# Phase 2A – Road routing

Thời điểm tính/thử tính: 2026-10-23T16:59:07Z. Thành công 16/16; thất bại/chưa tính được 0/16.

12 tọa độ ứng viên hiện có đủ, nhưng chưa xác minh cổng và thiếu nguồn bản đồ. Không tuyên bố Phase 1 PASS. Backend/Optimizer chưa có route schema chốt; routes.csv là schema nghiên cứu theo routes_schema.md, không là dữ liệu vận hành.

OSMnx drive_service → directed MultiDiGraph (retain_all=True), loại ferry, NetworkX Dijkstra tối thiểu tổng length. Chọn cạnh song song ngắn nhất và lưu từng OSM way/edge. Không dùng khoảng cách thẳng giữa endpoint. Snap chỉ để gắn điểm vào graph, không cộng snap distance vào chiều dài đường.

Nguồn graph: PBF cục bộ https://download.BBBike.org (OSM data timestamp 2026-10-23T00:00:00Z, bbox W/S/E/N [105.8, 20.6, 107.1, 21.4], SHA256 a404a72828e014de439e3d7b2e9155ab4b89d68246fa1e1bc00abc94bee1a565); đọc bằng pyosmium, lọc đúng filter drive_service của OSMnx, dựng graph bằng OSMnx; không gọi mạng. Graph 612279 node / 1424005 cạnh có hướng; 0 way bị cắt biên bị loại. Tuyến chỉ tối ưu trong bbox PBF. accessed_at = local PBF file mtime (manual download); exact BBBike extract URL not recorded.

Snap >500 m bị từ chối (ngưỡng QC của người phân tích). Hướng một chiều được giữ; chưa xử lý turn restrictions, hạn chế xe tải/trọng tải/khung giờ/chiều cao. truck_access_status=UNVERIFIED cho cả 16 tuyến. Không tính thời gian thực tế, giá cước hay lịch.

| route_id | calculation_status | distance_km | error |
|---|---|---:|---|
| ROAD_KCN001_ICD001_GATE | SUCCESS | 16.818366758 |  |
| ROAD_KCN001_PORT001_GATE | SUCCESS | 109.960330316 |  |
| ROAD_KCN002_ICD001_GATE | SUCCESS | 5.267459709 |  |
| ROAD_KCN002_PORT001_GATE | SUCCESS | 98.409423267 |  |
| ROAD_KCN003_ICD001_GATE | SUCCESS | 10.053844640 |  |
| ROAD_KCN003_PORT001_GATE | SUCCESS | 103.195808198 |  |
| ROAD_KCN004_ICD001_GATE | SUCCESS | 30.881634199 |  |
| ROAD_KCN004_PORT001_GATE | SUCCESS | 123.849436907 |  |
| ROAD_KCN005_ICD001_GATE | SUCCESS | 35.814626699 |  |
| ROAD_KCN005_PORT001_GATE | SUCCESS | 128.562914917 |  |
| ROAD_KCN006_ICD001_GATE | SUCCESS | 31.206966476 |  |
| ROAD_KCN006_PORT001_GATE | SUCCESS | 117.297899985 |  |
| ROAD_KCN007_ICD001_GATE | SUCCESS | 31.791380873 |  |
| ROAD_KCN007_PORT001_GATE | SUCCESS | 116.554862423 |  |
| ROAD_KCN008_ICD001_GATE | SUCCESS | 19.790079979 |  |
| ROAD_KCN008_PORT001_GATE | SUCCESS | 112.721461756 |  |

Graph thiếu thì không thể kiểm tra kết nối: không đồng nghĩa endpoint không có đường. Xem road_endpoint_connectivity.csv, evidence/graph_diagnostics.json (SCC/WCC) và evidence/acquisition_attempts.json. Không dùng dữ liệu graph tổng hợp trong test để xuất khoảng cách thật.

Validation cấu trúc: kiểm tra 16 ID duy nhất, FK đến nodes_candidates (không đến allowlist VERIFIED rỗng), NULL có lý do, số tính được phải dương/hữu hạn và có graph hash/URL/thời điểm/path evidence. Trạng thái tuyến vẫn PENDING, kể cả khi tính thành công.

Gate dữ liệu chưa đạt nếu không có graph/kết quả; không đánh PASS độ phủ. Checklist dự án còn thiếu raw/nodes.csv/raw/routes.csv và các URL nguồn tọa độ; không tạo các file raw giả để làm checklist xanh. P0 road_distance chưa có nguồn được ghi trong data_gaps.

Nguồn phương pháp: https://osmnx.readthedocs.io/en/stable/user-reference.html và https://networkx.org/documentation/stable/reference/algorithms/shortest_paths.html . Nguồn mạng/snapshot thực tế chỉ được ghi khi tải graph thành công. Không dùng tài liệu phương pháp làm nguồn số đo.

Phần đường thủy: xem waterway_evidence_gaps.md; chỉ dùng tài liệu đã lưu trong repo.
