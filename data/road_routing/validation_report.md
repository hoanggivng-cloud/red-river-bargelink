# P0.1 validation – 24/10/2026 (offline PBF)

| Kiểm tra đã chạy | Kết quả |
|---|---|
| PBF `E:\BargeLink_OSM\corridor.osm.pbf` đọc được, SHA256 a404a728…a565, 42 296 602 byte | PASS |
| Graph drive_service từ PBF: 612 279 node / 1 424 005 cạnh có hướng, 0 way bị cắt biên, 0 cạnh ferry | PASS |
| Cạnh có length không dương/NaN/inf | 0 |
| 10 endpoint snap ≤ 500 m (max 98,2 m) và cùng SCC lớn nhất (604 921 node) | PASS |
| Tuyến tính được | 16/16 SUCCESS |
| Tổng length cạnh trong evidence = distance_km; mọi cạnh tồn tại trong graph | PASS 16/16 |
| calculate_routes.py --check | PASS |
| unittest discover data/tests | PASS 26/26 |
| unittest discover data/collection | PASS 7/7 |
| normalize_locations.py --check, geospatial/build_nodes.py --check | PASS |
| nodes_candidates.csv hash không đổi (f3c519ab…) | PASS |
| services/optimizer, services/ocr: ruff + pytest (.venv) | PASS 2/2, 14/14 |
| apps/backend jest, apps/frontend vitest (không sửa) | PASS 6/6, 3/3 |

Tất cả verification_status=PENDING, truck_access_status=UNVERIFIED, duration_h NULL.
Khoảng cách là snapped-node→snapped-node theo tổng length cạnh OSM ngắn nhất, chưa phải lộ trình xe container được phép.
Chưa có URL extract BBBike chính xác; accessed_at lấy từ mtime file PBF. Không commit/push.
