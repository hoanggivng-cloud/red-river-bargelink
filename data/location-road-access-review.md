# TV2 – Rà soát bằng chứng vị trí và tiếp cận đường bộ

Ngày báo cáo: 28/10/2026. Kiểm toán offline dữ liệu và snapshot đã lưu; không xác minh website hoặc hiện trạng mới. **Nhóm C vẫn FAIL: tái hiện đủ 24 lỗi C10. Toàn bộ 12 candidate vẫn PENDING; 16 tuyến vẫn truck_access_status=UNVERIFIED.** Đây là báo cáo và checklist, không phải biên bản xác minh.

Nguồn: [quy tắc C10–C15](../.claude/commands/check-data.md), [kiểm toán vị trí trước](location_evidence_audit.md), [registry](source_registry.csv), [candidate nodes](processed/nodes_candidates.csv), [routes](processed/routes.csv), [manual KCN](collection/manual_coordinates.csv), [manual logistics](collection/manual_logistics_nodes.csv), [waterway gaps](waterway_evidence_gaps.md), [run manifest](road_routing/run_manifest.json). Ưu tiên CSV/code/evidence hiện tại khi báo cáo cũ khác chúng.

## A. Bằng chứng còn thiếu cho từng node

Checklist chung **M** cho từng node, hiện đều chưa hoàn tất:

- [ ] URL bản đồ thực sự đã dùng, hoặc nguồn đối chiếu mới thực sự kiểm tra đúng tọa độ đang lưu; không tự tạo URL từ tọa độ.
- [ ] Provider và accessed_at UTC thật của lần truy cập tương ứng; không dùng recorded_at/mtime thay thế.
- [ ] Snapshot/bằng chứng có quote truy vết tọa độ; phân biệt thời điểm chọn cũ với lần kiểm tra mới.
- [ ] Xác định đúng cơ sở/phân khu và vai trò điểm; có bằng chứng cổng, đường vào hoặc cầu bến tương ứng.
- [ ] Đối chiếu quyền tiếp cận xe container/điều kiện khai thác; người rà soát và ngày kiểm tra thực, chưa tự nâng trạng thái.

| Node / tên | Tọa độ giữ nguyên (lat, lon) | Bằng chứng hiện có | Thiếu ngoài M / hành động riêng |
|---|---|---|---|
| KCN001 – Quế Võ | 21.153635, 106.114523 | Snapshot BQL KCN cho danh tính; manual_coordinates_batch_evidence.md lưu tọa độ người dùng | Chưa có cổng đại diện và đường vào xe container; điểm đại diện KCN không chứng minh là gate |
| KCN002 – Quế Võ II | 21.124021, 106.223056 | Như KCN001 | Cổng/đường nối thực; nguồn diện tích còn mâu thuẫn; không dùng polygon/diện tích để xác nhận gate |
| KCN003 – Quế Võ III | 21.138581, 106.178801 | Như KCN001 | Xác định cổng gần điểm là cổng KCN hay nhà máy; không tự nhận barrier=gate là cổng logistics |
| KCN004 – Yên Phong | 21.202861, 106.000222 | Snapshot BQL; manual_coordinates_evidence.md mô tả vòng xuyến YP8, giai đoạn 1 | Xác nhận YP8 và đường tiếp cận; giữ ROAD_ACCESS_REFERENCE, không đổi thành gate |
| KCN005 – Yên Phong II | 21.212661, 105.958254 | Snapshot BQL; manual_coordinates_batch_evidence.md | Chốt đại diện toàn khu hay phân khu C, xác định ranh giới/cổng và pháp nhân tương ứng |
| KCN006 – Tiên Sơn | 21.124155, 105.997971 | Như KCN001 | Cổng logistics/đường vào; không gộp phạm vi KCN với phần đô thị khi đọc nguồn diện tích |
| KCN007 – Đại Đồng–Hoàn Sơn | 21.101399, 105.988489 | Như KCN001 | Bằng chứng cổng và điều kiện xe container; phân biệt các giai đoạn |
| KCN008 – Nam Sơn–Hạp Lĩnh | 21.130999, 106.098371 | Như KCN001 | Chốt có thuộc MVP không; thiếu cổng và kết nối đường thực |
| ICD001_GATE – ICD Tân Cảng Quế Võ | 21.116857, 106.260613 | manual_logistics_nodes_evidence.md; nguồn ICD001 mô tả cơ sở | Sơ đồ/ảnh công khai định vị đúng cổng xe container và đường nối; nguồn dịch vụ không xác nhận gate |
| ICD001_BERTH – bến sà lan ICD | 21.116497, 106.258879 | File manual logistics; nguồn BERTH001 có chuyến lịch sử | Sơ đồ/công bố hiện hành về đúng cầu bến, điều kiện nhận sà lan và liên kết gate–berth |
| PORT001_GATE – TC-HICT | 20.797024, 106.903801 | File manual logistics; nguồn TER001/TER004 về dịch vụ/hạ tầng | Sơ đồ cổng xe và đường tiếp cận đúng HICT; nhãn chung Cảng Lạch Huyện không đủ |
| PORT001_BERTH – bến sà lan HICT | 20.797835, 106.908274 | File manual logistics; TER001 mô tả dịch vụ sà lan | Vị trí bến sà lan thuộc HICT và điều kiện khai thác; không đồng nhất với bến số 4 Lạch Huyện |

Danh tính cơ sở, nguồn tọa độ, vai trò gate/berth và quyền tiếp cận xe là các loại bằng chứng riêng. `SOURCE_DOCUMENTED` trong terminal_barge_validation.csv không thay `identity_status=USER_PROVIDED` của candidate. File tiếp nhận thủ công chỉ chứng minh người dùng đã cung cấp tọa độ.

**KCN005 – phạm vi phân khu:** báo cáo kiểm toán 24/10 đối chiếu snapshot OSM cho biết điểm thuộc `way/1257183934`, tên Yên Phong II C. Đây là nhận xét hình học đã lưu, chưa phải kết luận pháp lý/hiện hành. Cần nhóm chốt đại diện toàn khu hay riêng C, nguồn ranh giới/pháp nhân và cổng phù hợp. Giữ hai khoảng cách KCN005; chưa dùng chúng đại diện toàn bộ A/B/C.

**KCN008 – phạm vi MVP:** Nam Sơn–Hạp Lĩnh có trong dữ liệu hiện tại nhưng không được nêu trong danh sách cụm đề xuất còn “chờ chốt” của AGENTS.md; danh sách đề xuất có VSIP, Thuận Thành, Gia Bình. Dữ liệu hiện tại còn tách Quế Võ thành nhiều KCN và Yên Phong thành các mục riêng. Cần bảng ánh xạ cụm–KCN–phân khu và quyết định phạm vi; không tự xóa/thay KCN008, đổi ID hay bổ sung tọa độ giả cho các cụm thiếu.

## B. Điều kiện C10 chính xác và toàn bộ lỗi

Theo C10: **dòng có giá trị số nhưng thiếu source_url, accessed_at hoặc quote → FAIL**. Lần rà soát này nhận diện số hữu hạn bằng Decimal ở value/min/mode/max; chuỗi rỗng hoặc chỉ khoảng trắng được coi là thiếu. Đối chiếu toàn registry hiện tại tìm đúng 24 dòng.

Cả 24 dòng có `value` số, `quote` không rỗng và file evidence tồn tại; cùng thiếu **source_url và accessed_at**. Đây là 24 dòng lỗi, không phải 24 node. Dòng CSV tính header là dòng 1; dùng source_id để tra ổn định khi CSV thêm dòng.

| Dòng registry | source_id | Node | Trường | Giá trị | source_url | accessed_at | quote |
|---:|---|---|---|---:|---|---|---|
| 36 | MANUAL_KCN001_latitude | KCN001 | latitude | 21.153635 | Thiếu | Thiếu | Có |
| 37 | MANUAL_KCN001_longitude | KCN001 | longitude | 106.114523 | Thiếu | Thiếu | Có |
| 38 | MANUAL_KCN002_latitude | KCN002 | latitude | 21.124021 | Thiếu | Thiếu | Có |
| 39 | MANUAL_KCN002_longitude | KCN002 | longitude | 106.223056 | Thiếu | Thiếu | Có |
| 40 | MANUAL_KCN003_latitude | KCN003 | latitude | 21.138581 | Thiếu | Thiếu | Có |
| 41 | MANUAL_KCN003_longitude | KCN003 | longitude | 106.178801 | Thiếu | Thiếu | Có |
| 42 | MANUAL_KCN004_latitude | KCN004 | latitude | 21.202861 | Thiếu | Thiếu | Có |
| 43 | MANUAL_KCN004_longitude | KCN004 | longitude | 106.000222 | Thiếu | Thiếu | Có |
| 44 | MANUAL_KCN005_latitude | KCN005 | latitude | 21.212661 | Thiếu | Thiếu | Có |
| 45 | MANUAL_KCN005_longitude | KCN005 | longitude | 105.958254 | Thiếu | Thiếu | Có |
| 46 | MANUAL_KCN006_latitude | KCN006 | latitude | 21.124155 | Thiếu | Thiếu | Có |
| 47 | MANUAL_KCN006_longitude | KCN006 | longitude | 105.997971 | Thiếu | Thiếu | Có |
| 48 | MANUAL_KCN007_latitude | KCN007 | latitude | 21.101399 | Thiếu | Thiếu | Có |
| 49 | MANUAL_KCN007_longitude | KCN007 | longitude | 105.988489 | Thiếu | Thiếu | Có |
| 50 | MANUAL_KCN008_latitude | KCN008 | latitude | 21.130999 | Thiếu | Thiếu | Có |
| 51 | MANUAL_KCN008_longitude | KCN008 | longitude | 106.098371 | Thiếu | Thiếu | Có |
| 52 | GEO_MANUAL_ICD001_GATE_latitude | ICD001_GATE | latitude | 21.116857 | Thiếu | Thiếu | Có |
| 53 | GEO_MANUAL_ICD001_GATE_longitude | ICD001_GATE | longitude | 106.260613 | Thiếu | Thiếu | Có |
| 54 | GEO_MANUAL_ICD001_BERTH_latitude | ICD001_BERTH | latitude | 21.116497 | Thiếu | Thiếu | Có |
| 55 | GEO_MANUAL_ICD001_BERTH_longitude | ICD001_BERTH | longitude | 106.258879 | Thiếu | Thiếu | Có |
| 56 | GEO_MANUAL_PORT001_GATE_latitude | PORT001_GATE | latitude | 20.797024 | Thiếu | Thiếu | Có |
| 57 | GEO_MANUAL_PORT001_GATE_longitude | PORT001_GATE | longitude | 106.903801 | Thiếu | Thiếu | Có |
| 58 | GEO_MANUAL_PORT001_BERTH_latitude | PORT001_BERTH | latitude | 20.797835 | Thiếu | Thiếu | Có |
| 59 | GEO_MANUAL_PORT001_BERTH_longitude | PORT001_BERTH | longitude | 106.908274 | Thiếu | Thiếu | Có |

Kiểm tra bổ sung **chỉ trên 24 dòng này**: C11 PASS (quote khớp file tiếp nhận sau chuẩn hóa khoảng trắng), C12 PASS (value có trong quote), C13 PASS (file tồn tại). Các PASS đó không xác nhận vị trí thực tế. Không chạy lại toàn bộ C11–C15 cho mọi nguồn, nên không tuyên bố toàn nhóm C PASS; các nguồn lịch sử vẫn phải ghi năm khi sử dụng.

Để đóng C10: thu nguồn thật cho tọa độ hiện tại, ghi provider/URL/accessed_at và snapshot/quote đúng lần truy cập, rồi tái sinh/kiểm tra provenance theo quy trình được duyệt. Không dùng URL truy vấn được dựng từ lat/lon như bằng chứng đã truy cập; không dùng recorded_at, calculated_at hoặc mtime làm accessed_at. Nếu không khôi phục được nguồn cũ, ghi rõ đối chiếu mới với ngày mới. Nếu bằng chứng mới không khớp điểm hiện tại, giữ gap và đề xuất thay đổi riêng; nhiệm vụ này không sửa tọa độ.

## C. Đoạn đường hạn chế và hai tuyến access=no

Đã đọc trực tiếp `road.graphml`, đối chiếu route evidence theo `(u,v,key)` cho đủ 16 tuyến: tìm thấy toàn bộ **1.854 cạnh phân biệt** được sử dụng. SHA-256 graph khớp metadata của toàn bộ route evidence. Không chạy Dijkstra hoặc tính tuyến thay thế.

| Tuyến | distance_km giữ nguyên | Số cạnh access=no | Tổng length cạnh hạn chế (m, làm tròn) |
|---|---:|---:|---:|
| ROAD_KCN004_ICD001_GATE | 30.881634199 | 13 | 670.927 |
| ROAD_KCN005_ICD001_GATE | 35.814626699 | 13 | 670.927 |

Hai tuyến có cùng chuỗi cạnh dưới đây; số đo lấy từ graph/evidence đã lưu. `osmid` dạng danh sách là cạnh simplify từ nhiều OSM way, không phải một cạnh riêng cho mỗi ID.

| Thứ tự | u → v / key | OSM way ID | highway / tên | access | oneway | length_m |
|---:|---|---|---|---|---|---:|
| 1 | 3250435649 → 13681999372 / 0 | 318673561 | service / → | no | False | 24.444 |
| 2 | 13681999372 → 8816982124 / 0 | 318673561 | service / → | no | False | 7.710 |
| 3 | 8816982124 → 3250435655 / 0 | 318673561 | service / → | no | False | 34.365 |
| 4 | 3250435655 → 3250435644 / 0 | 318673561 | service / → | no | False | 152.080 |
| 5 | 3250435644 → 3250435645 / 0 | 318673563 | service / → | no | True | 17.904 |
| 6 | 3250435645 → 3250436066 / 0 | 318673563 | service / → | no | True | 21.915 |
| 7 | 3250436066 → 3250436078 / 0 | 1333491829 | service / → | no | False | 21.874 |
| 8 | 3250436078 → 13681999391 / 0 | 318673566 | residential / Phố Cổng Tiền | no | False | 152.511 |
| 9 | 13681999391 → 3250441327 / 0 | 318673566 | residential / Phố Cổng Tiền | no | False | 19.346 |
| 10 | 3250441327 → 13959317680 / 0 | 318673994 | service / → | no | False | 16.992 |
| 11 | 13959317680 → 14172390599 / 0 | 1531572494 | service / → | no | False | 32.448 |
| 12 | 14172390599 → 3250441325 / 0 | 1558031741 | service / → | no | False | 33.235 |
| 13 | 3250441325 → 3250441322 / 0 | [318674000, 318674004, 1567280997] | residential / Phố Cổng Tiền | no | False | 136.103 |

Nguồn: [KCN004→ICD evidence](road_routing/evidence/ROAD_KCN004_ICD001_GATE.json), [KCN005→ICD evidence](road_routing/evidence/ROAD_KCN005_ICD001_GATE.json) và graph cục bộ. Evidence JSON chỉ lưu ID/chiều dài cạnh; phải đối chiếu graph để đọc tag. Không có `access` trong JSON không có nghĩa cạnh không hạn chế.

**Chênh lệch báo cáo cũ:** location_evidence_audit.md ghi tổng 670,8 m. Cộng trực tiếp `length_m` của đúng 13 cạnh trong cả hai evidence hiện tại cho 670,9268551709104 m, làm tròn thành 670,927 m. Báo cáo này dùng kết quả đối chiếu hiện tại, không sửa evidence, graph hoặc tổng khoảng cách tuyến.

Filter lưu trong run_manifest có `access !~ private`, chưa loại `access=no`. Vì vậy SUCCESS chỉ chứng minh tìm được đường trong graph đã lọc; không chứng minh xe container được phép đi. Hai tuyến cần được nêu là chưa đủ cơ sở sử dụng như lộ trình hợp lệ; giữ nguyên trạng thái/policy, chờ nhóm duyệt cách xử lý.

Các tag khác đọc trực tiếp từ snapshot graph:

| Tuyến tới PORT001_GATE | Tag hạn chế được thấy |
|---|---|
| KCN001, KCN002, KCN003, KCN007 | maxweight=20 |
| KCN004, KCN005 | maxheight=4.75; hgv:conditional=no @ (weight>=15); maxweight=20 |
| KCN006, KCN008 | hgv:conditional=no @ (weight>=15); maxweight=20 |

Các tuyến ICD ngoài hai tuyến access=no không thấy các tag hgv/hgv:conditional/maxweight/maxheight/maxwidth đã kiểm tra. **Không thấy tag không đồng nghĩa được phép.** Tag OSM chưa phải xác minh quy định hiện hành. Cần đối chiếu biển báo/văn bản, chiều đi, khung giờ, tổng tải/kích thước tổ hợp xe, đường service/residential, cầu và đoạn nối từ điểm snap đến cổng thực. Không giả định khối lượng container cố định để diễn giải hạn chế.

Báo cáo 24/10 có what-if loại access=no với mức tăng khoảng cách nhỏ; lần này không chạy lại hoặc dùng số đó thay distances/registry. Nhóm cần duyệt policy trước khi giao tác vụ tính lại có phiên bản.

## D. Xác minh thủ công bắt buộc

| Hạng mục | Hồ sơ cần thu thật | Điều kiện / giới hạn |
|---|---|---|
| Tọa độ từng node | URL thực sự mở, provider, accessed_at UTC, snapshot/quote có tọa độ | Đóng C10 có truy vết; chưa tự duyệt cổng/bến |
| Cổng KCN, ICD, HICT | Tên cổng, đúng cơ sở/phân khu; sơ đồ/ảnh công khai; đường nối và điều kiện xe container | Reviewer/ngày kiểm tra thực; giữ PENDING trong nhiệm vụ này |
| Cầu bến ICD/HICT | Sơ đồ đúng bến, công bố tiếp nhận/hiệu lực, liên kết gate–berth | Dịch vụ chung/chuyến lịch sử chưa đủ |
| Chuỗi access=no | Từng cạnh/way ở mục C, biển báo/tài liệu công khai, hạn chế và ngoại lệ thực | Không bỏ tag vì đường vòng ngắn; nhóm duyệt policy |
| Các hạn chế xe tải khác | Quy định/biển báo, tải trọng, tĩnh không, giờ cấm, chiều đường, đặc tính phương tiện | Không suy từ graph kết nối sang được phép |
| Nguồn PBF | URL extract BBBike cụ thể và bằng chứng/thời điểm tải thật nếu còn lưu | Hiện chỉ có URL trang BBBike; accessed_at dựa mtime, chưa đủ truy vết lần tải |
| Phạm vi KCN005/KCN008 | Quyết định nhóm cùng nguồn phân khu/ranh giới/cổng | Không thay tọa độ hoặc khoảng cách để che khác biệt phạm vi |

**Luồng review hiện tại có giới hạn:** chưa có `data/validation/osm_reviews.csv`, chỉ có template header. `normalize_locations.validate_osm` yêu cầu logistics_gate, APPROVED, truck_access_verified=true, reviewer/gate_name, OSM type/id/URL khớp, thời điểm UTC và quote trong HTML có tọa độ. Không tạo các giá trị này khi chưa có kiểm tra thật.

Code tiếp theo chỉ nhận ID thuộc locations (KCN), nên ICD/PORT bị từ chối “Unknown node ID”; BERTH cũng không phù hợp schema chỉ dành logistics_gate. Ngay cả review hợp lệ hiện chỉ sinh observation “promotion awaits source registry integration”, chưa tự nâng trạng thái. Cần nhóm thống nhất luồng riêng cho node logistics/cầu bến và tích hợp provenance; báo cáo không sửa code.

Nguồn mới phải công khai và tuân thủ robots; *.bacninh.gov.vn thu thủ công, không crawler. Theo quyết định dự án hiện tại, không phỏng vấn hoặc xin báo giá doanh nghiệp.

## E. Tham số logistics còn thiếu

Đây là backlog thu bằng chứng, chưa phải dữ liệu đã xác minh. Không dùng tham số synthetic của F4/MILP để lấp dữ liệu vận hành. Thiếu nguồn thì giữ thiếu/NULL; demo synthetic cần bộ riêng và lý do rõ.

| Nhóm | Tham số / ranh giới cần thu | Đơn vị / chiều dữ liệu | Bằng chứng / lưu ý |
|---|---|---|---|
| Xe trực tiếp | KCN/cổng→đúng terminal; loại container, laden/empty, một chiều/khứ hồi, phụ phí | VND/container hoặc VND/trip, tách 20/40 ft | Biểu giá công khai, thời kỳ, VAT, điều kiện tải; không suy cước từ km khi thiếu đơn giá |
| Drayage | KCN→ICD, chờ xe, chuyển nội bộ gate–berth nếu thuộc ranh giới | VND/container, VND/trip, VND/h theo nguồn | Tách cước xe trực tiếp; không tự mặc định hai chiều |
| ICD/terminal | Nâng/hạ, xếp/dỡ, lưu bãi, gate, handling, chuyển nội bộ, chứng từ nếu áp dụng | VND/container, VND/TEU, VND/lần, VND/ngày | Số lần thu, bên trả, miễn giảm, hiệu lực; phân loại COMMON tránh trùng, chưa tự chốt D11 |
| BOT/cao tốc | Trạm thực đi qua, loại xe, mức phí và hiệu lực | VND/lượt | Biểu phí theo trạm/tuyến; không áp một mức chung cho BOT và mọi cao tốc |
| Hạ tầng cảng Hải Phòng | Văn bản gốc, loại hàng/đối tượng, miễn giảm, hiệu lực | Theo đơn vị trong văn bản | Chưa kiểm tra hiệu lực mới trong nhiệm vụ này; cần nguồn chính thức khi thu |
| Cước sà lan | Biến phí, fixed mở/thuê chuyến, điều kiện áp dụng | VND/container, VND/TEU, VND/trip | Tách fixed/variable; không nhân fixed theo từng lô hoặc dùng giá tuyến khác |
| Tuyến thủy hiện hành | Đúng chiều xuất ICD Quế Võ→TC-HICT, đơn vị khai thác, chuyển tải nếu có, hải trình/luồng | km; trạng thái và ngày có nguồn | waterway_distance_km, waterway_duration, barge_schedule hiện trống; không thay bằng Haversine/đường nối tự vẽ |
| Lịch/cut-off | Ngày chạy, rời/đến, hạn nhận hàng ICD, cut-off bến/terminal/tàu mẹ, đổi/hủy lịch | UTC timestamp; hiển thị Asia/Ho_Chi_Minh | Dịch vụ chung chưa chứng minh lịch tuyến; xác định readiness và buffer |
| Năng lực theo mùa | Sức chở 20/40, TEU/trip, tải trọng, mớn nước/tĩnh không, giới hạn luồng, chuyến khả dụng, chartered/scheduled | TEU/trip, t, m; mùa/ngày hiệu lực | Không dùng năng lực terminal khác làm sức chở phương tiện; D12/policy đóng hàng chờ chốt |
| Thời gian đường bộ | KCN→ICD, KCN→terminal, đợi cổng, khung giờ hạn chế | h; ngày/mùa, cỡ mẫu/phân phối khi có | duration_h của 16 tuyến vẫn trống; không suy thời gian thực từ distance/maxspeed/tốc độ mặc định |
| Thời gian thủy/xử lý | Chạy thủy, chờ luồng/nước/bến, nâng hạ/tập kết, buffer | h; mẫu/ngày/mùa và định nghĩa mốc | Không ngoại suy chuyến lịch sử khác chiều/terminal thành hiện tại |
| Rủi ro/phạt | Phân phối thời gian, phương pháp p lỡ tàu, penalty | Xác suất [0,1], VND/container | beta/seed/số mẫu là lựa chọn mô hình cần duyệt; không phải số đo tự có |
| Phát thải | Hệ số xe/sà lan/năng lượng, tải/rỗng, ranh giới, phân bổ chuyến | kgCO2e; hệ số theo TEU-km/t-km hoặc năng lượng có quy đổi | Cần nguồn/phương pháp GLEC/ISO; không dùng hệ số toy cho production |
| Lô/kịch bản | Số container/loại, sẵn sàng, đích/cut-off; K, epsilon, mùa, khóa | container, TEU, UTC, trip, kgCO2e | Lô do F2/người dùng nhập; ngữ nghĩa kịch bản cần TV1/TV5/TV4 duyệt, không phải thu qua biểu phí |

Nguồn hiện có chỉ hỗ trợ một phần: ICD001 mô tả cơ sở; TER001 mô tả dịch vụ sà lan; BERTH001/TER003 là chuyến năm 2020 VIP Green→ICD; tài liệu HICT năm 2018 và bến số 4 Lạch Huyện năm 2025 có phạm vi khác. Chúng không xác nhận tuyến xuất trực tiếp ICD→TC-HICT hiện hành, lịch, cước hoặc thời gian. Xem [waterway gaps](waterway_evidence_gaps.md) và [terminal evidence](processed/terminal_barge_validation.csv).

## F. Hành động tiếp theo được khuyến nghị

| Thứ tự | Việc / phụ trách đề xuất | Kết quả cần bàn giao |
|---|---|---|
| 1 | TV2 và người chọn tọa độ: hoàn tất checklist M cho từng node | Hồ sơ nguồn thật cho mỗi cặp lat/lon; chưa đủ thì giữ C10 mở |
| 2 | Nhóm dự án: chốt KCN005 đại diện phân khu nào, KCN008 có thuộc MVP | Bảng phạm vi được duyệt; sau khi chốt mới cập nhật nhật ký AGENTS.md |
| 3 | TV2 rà từng cạnh hạn chế; nhóm duyệt routing policy | Bằng chứng tiếp cận và quyết định; chỉ sau đó giao tính lại có phiên bản, giữ bộ khoảng cách cũ để so sánh |
| 4 | TV2 đề xuất luồng review riêng KCN/gate/berth; nhóm duyệt | Hồ sơ review thật, schema/quy trình và tích hợp provenance; không tạo APPROVED/VERIFIED giả |
| 5 | TV2 thu biểu phí/lịch/năng lực/thời gian/hệ số; TV1/TV5/TV4 chốt ngữ nghĩa | Ma trận đơn vị, nguồn, quote, evidence, accessed_at, hiệu lực và trạng thái đúng |
| 6 | Khi có bằng chứng: chạy lại C10–C15, schema/FK/đơn vị bằng chế độ không ghi | Báo cáo lỗi còn lại; hết C10 chưa đồng nghĩa đủ điều kiện vận hành |

### Kiểm tra thực hiện và bảo toàn dữ liệu

- Tái hiện toàn registry: 24 lỗi C10; C11/C12/C13 PASS trong phạm vi đúng 24 dòng này.
- Đọc graph hiện có: mọi cạnh dùng trong evidence tìm thấy; chỉ hai tuyến trên có access=no, cùng chuỗi 13 cạnh. Tổng length evidence khớp distance_km của đủ 16 tuyến: PASS tính nhất quán số học, không phải PASS quyền tiếp cận.
- 12 candidate vẫn PENDING; 16 tuyến vẫn SUCCESS/PENDING/UNVERIFIED, duration_h rỗng. Không khảo sát, truy cập nguồn mới hoặc chạy lại routing/normalizer; không chạy test Backend/Optimizer cho tác vụ báo cáo.
- Hash trước/sau các nguồn dưới đây không đổi. Chỉ tạo báo cáo Markdown này; không sửa CSV, tọa độ, khoảng cách, trạng thái, policy, Backend hoặc Optimizer. Không commit/push.

| File được bảo toàn | SHA-256 trước = sau |
|---|---|
| `data/processed/nodes_candidates.csv` | `f3c519ab2e7530445f82e73c1b4a0c999e92e8f7114555286d4d028c74150986` |
| `data/processed/routes.csv` | `4382ed3cc7e178c969d08d3f0f39957cabdd54c9555ddd97a0ca74f220201699` |
| `data/processed/logistics_node_details.csv` | `0dd0e2b1145c6a63d540e1ea60423a63b45dd2a342767dfe43a55d9941a2d398` |
| `data/processed/waterway_research.csv` | `f671125a10a24b185a54f0dd976af5feb61a6808b35c248bf6d6d1c5500b14dc` |
| `data/collection/manual_coordinates.csv` | `aba4e668ae16fffb7eb0637fb26973d3999e79ecdff3f5d73e2a67ea47c8467f` |
| `data/collection/manual_logistics_nodes.csv` | `8075e48a6a26e97d721538c62b1fb0f8f5b822f2193f5a415f479ea1a6b9f07e` |
| `data/source_registry.csv` | `d15cd9d7e7058d154f0f666e6623e48f316e283d019cca9ac07e25a5e2e19557` |
| `data/param_catalog.csv` | `5e4cffbe08458bebf04d74d1b8bef79a9bf7be9760c1ff4b74f964f17d36e956` |

Graph đã đối chiếu có SHA-256 `63115a4f3c41e1bd25916cc789182942b2f2443ecfeef0bf1d67372ae2787c16`, khớp manifest và toàn bộ evidence. Hash là dấu vân tay kiểm toán, không phải tham số vận hành mới.

**Kết luận:** C10 chưa đóng; hồ sơ chưa đủ dùng như dữ liệu logistics đã xác minh. Cổng/bến, phạm vi KCN và quyền tiếp cận đường cần bằng chứng và quyết định thật. Toàn bộ tọa độ và khoảng cách được giữ nguyên.

