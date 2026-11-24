# Graph gốc và quy trình khôi phục

ROAD ACCESS chỉ đọc `data/road_routing/evidence/road.graphml`:

- SHA256 `63115a4f3c41e1bd25916cc789182942b2f2443ecfeef0bf1d67372ae2787c16`.
- 629.429.762bytes;612.279nodes;1.424.005directed parallel edges.
- PBF gốc `E:/BargeLink_OSM/corridor.osm.pbf`,42.296.602bytes, SHA256 `a404a72828e014de439e3d7b2e9155ab4b89d68246fa1e1bc00abc94bee1a565`, dữ liệu OSM23/10/2026. Đã kiểm hash thực trong phiên. BBBike exact extract URL cũ không được ghi; không tự phát minh URL. accessed_at lịch sử trong graph_manifest là PBFmtime, không coi là timestamp tải web đã xác minh.
- `strict.graphml` cũ720.424.106bytes, SHA256 `eb6133fa4d889495f6ae2064d112b881502e78cecc2ac96eb8ec728026f90b23`; chỉ ghi nhận, không dùng thay graph gốc và không tạo lại trong tác vụ này.

Hai GraphML tồn tại trên máy nhưng không nằm trong git ls-files tại nhánh hiện tại; git check-ignore nhận cả hai. Không copy vào dataset mới, không stage/commit/push hoặc upload graph.

Nếu graph thiếu: ưu tiên khôi phục **đúng bytes** từ bản lưu ngoài Git và kiểmSHA trước khi chạy. Nếu chỉ còn PBF: dùng đúng PBFhash và mã `data/road_routing/calculate_routes.py:pbf_worker` cùng `requirements.lock.txt`. Cần giữ nguyên Python/dependency/OSMnx2.1.1,osmium4.3.2,networkx3.7,drive_service filter,useful_tags,simplification,direction,length và input nodes. Routine gốc ghi lại baseline graph/manifest, vì vậy chỉ chạy trong thư mục phục hồi tách biệt, tuyệt đối không chạy writer trên workspace baseline. Chép sang vị trí chuẩn chỉ sau khi bytehash đúng như trên; chưa chứng minh build lại byte-identical nên không gọi quy trình này là đã tái lập graph thành công.

Nếu graph mới chỉ trùng count hoặc vùng nhưng hash khác, dừng và báo không tương đương; không nhận làm ROUTINGv1. Một tải OSM mới theo bbox tương tự không thay được snapshot23/10/2026. Nếu PBF thiếu, không có exact URL để tải lại snapshot nên cần bản lưu gốc, không tự tạo graph khác.

Graph gốc giữ hướng/parallel edges, đã prefilter drive_service và simplify. Có thể đã loại đường có motor_vehicle/motorcar=no/private trước khi tạo graph; không phục hồi ngoại lệ HGV vào graph bằng suy đoán. Graph không giữ relations rẽ hoặc access/barrier ở nodes. Nó có maxweight/maxheight/maxwidth/hgvconditional, nhưng không có vehicle/maxlength/conditional khác trong schema, không chứng minh chúng không tồn tại ngoài thực tế.

Phần rẽ bổ sung đọc trực tiếp **PBF gốc cùng snapshot**, không đổi graph: `.tools/road-routing/Scripts/python.exe data/road_routing/extract_turns.py --check`. Từ máy khác có thể chỉ định `--pbf` đúng bản lưu. Bản trích1047relations được lưu phiên bản mới, hash nguồn kiểm với graph_manifest. Router dùng edge-state search để xét transition tại nút, không xuất GraphML mới. Via-way/geometry/conditional còn thiếu hỗ trợ nên kết quả vẫn cần xác minh.
