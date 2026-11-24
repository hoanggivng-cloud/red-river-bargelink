# Phase 2A – schema tuyến nghiên cứu

Kiểm tra repo: chưa có routes.csv, chưa có schema tuyến đã chốt. Backend Prisma chưa có domain model; docs/api/optimizer-contract.md là DRAFT, không định nghĩa route fields. Schema này chỉ dùng cho đầu ra TV2 `processed/routes.csv`, không thay hợp đồng API/DB/Optimizer. Không tạo raw/routes.csv giả để đáp ứng checklist.

16 dòng: KCN001…KCN008 → ICD001_GATE và PORT001_GATE; không có dòng WATERWAY trong file road routes. FK origin_id/dest_id kiểm tra với **nodes_candidates.csv** (12 điểm PENDING), không với nodes.csv allowlist VERIFIED đang rỗng. Không tuyên bố Phase 1 xác minh đạt.

| Cột | Ý nghĩa |
|---|---|
| route_id | ROAD_{origin_id}_{dest_id}, duy nhất, chiều xuất khẩu |
| origin_id, dest_id | ID có trong nodes_candidates |
| mode | ROAD |
| distance_km | Tổng length của các cạnh OSM trên đường đi có hướng, chia 1000; trống = NULL khi không tính được |
| duration_h | NULL, chưa có thời gian vận tải thực tế |
| calculation_status | SUCCESS, GRAPH_UNAVAILABLE, NO_DIRECTED_PATH, ROUTING_FAILED; tách khỏi trạng thái xác minh |
| verification_status | PENDING, không VERIFIED chỉ vì thuật toán chạy thành công |
| truck_access_status | UNVERIFIED, chưa kiểm chứng quy định đường bộ xe container |
| method | OSMnx drive_service + directed NetworkX Dijkstra length; không bao gồm connector từ điểm đại diện tới road node |
| source_url, accessed_at | Endpoint graph OSM và lúc thu hoàn tất; trống nếu chưa có graph (lỗi thu ở acquisition_attempts.json) |
| calculated_at | UTC lúc tính/thử tính, không giả làm thời điểm truy cập nguồn |
| graph_sha256 | Hash graph snapshot dùng để tính |
| evidence_file | JSON route chứa graph metadata, input hash, path và từng cạnh/osmid/length |
| error | Lý do chưa tính được; không coi API unavailable là đường không kết nối |

CSV UTF-8 BOM, ô rỗng là NULL, số thập phân dấu chấm. Tham số ROAD.* trong param_catalog; số tính được mới có registry ROAD_* với quote giá trị dẫn xuất và bằng chứng thuật toán/cạnh nguồn. Khi chưa tính được thì không tạo số đo hoặc URL nguồn số đo, ghi gap. Normalizer bảo toàn ROAD namespaces; builder địa lý chỉ quản lý GEO.

## Phương pháp và giới hạn

OSMnx 2.x tạo MultiDiGraph với network_type=drive_service, retain_all=True để giữ cả thành phần không kết nối. Mạng có chiều một chiều; không chuyển thành vô hướng. Loại cạnh route=ferry/highway=ferry. length OSMnx là tổng các đoạn cạnh OSM trước simplify, không phải khoảng cách thẳng hai endpoint. NetworkX Dijkstra chọn đường tổng length nhỏ nhất; cạnh song song chọn cạnh có length nhỏ nhất. Cạnh thiếu/không dương/NaN length bị từ chối, không dùng weight mặc định 1.

Điểm ứng viên gắn tới node đường gần nhất trong EPSG:32648. Khoảng cách snap là QC hình học, không là khoảng cách vận tải, không cộng vào distance_km. Ngưỡng 500 m và buffer AOI 15 km là lựa chọn phân tích, không số liệu thực tế có nguồn; lưu trong run manifest để tái lập. Không có giả định connector có thể đi được, vì vậy kết quả chỉ là snapped-node→snapped-node. Phải rà soát snap lên đúng làn/đường, vị trí cổng và tiếp cận xe container trước khi dùng vận hành.

AOI giới hạn graph, kết quả không được khẳng định tối ưu trên toàn mạng ngoài vùng. Chưa xử lý turn restrictions, maxheight/maxweight/hgv có điều kiện, cấm giờ hay giấy phép xe container. Không ước tính duration từ maxspeed và không gọi đó là thời gian thực tế.

Tải graph chỉ sau kiểm tra robots. Mỗi worker giới hạn 55 giây để không treo; timeout có thể chỉ là API chậm/rate limit, không chứng minh OSM thiếu đường. Raw response cache, graphml, graph/input hash, phiên bản package và log lần thử được lưu nếu có. Không dùng endpoint bị disallow, không bỏ kiểm tra TLS. `--download` là lần thu có mạng; chạy không cờ dùng graph đã lưu hợp lệ, không gọi mạng.

```powershell
.tools/road-routing/Scripts/python.exe data/road_routing/calculate_routes.py --download
.tools/road-routing/Scripts/python.exe data/road_routing/calculate_routes.py --check
.tools/road-routing/Scripts/python.exe -m unittest discover -s data/tests -p "test_*.py"
```

Môi trường riêng trong .tools không sửa Python service của Optimizer. Không thêm distance/duration khi mạng chưa tải được. Tài liệu phương pháp: https://osmnx.readthedocs.io/en/stable/user-reference.html và https://networkx.org/documentation/stable/reference/algorithms/shortest_paths.html .
