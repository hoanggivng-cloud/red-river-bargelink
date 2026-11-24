# Tọa độ và định tuyến nghiên cứu phiên bản mới

12 điểm RESEARCH_APPROVED, đồng thời PENDING và logistics_ready=false. Không có tuyến nào được duyệt hợp lệ cho xe container. KCN005 chỉ đại diện Yên Phong II-C (Viglacera).

## Tọa độ cuối cùng

| Node | Điểm nghiên cứu | Latitude | Longitude | Vai trò |
|---|---|---:|---:|---|
| KCN001 | KCN Quế Võ I | 21.154216 | 106.130375 | REFERENCE_ACCESS_POINT |
| KCN002 | KCN Quế Võ II | 21.124054 | 106.222169 | REFERENCE_ACCESS_POINT |
| KCN003 | KCN Quế Võ III | 21.138441 | 106.178677 | REFERENCE_ACCESS_POINT |
| KCN004 | KCN Yên Phong | 21.202861 | 106.000222 | REFERENCE_ACCESS_POINT |
| KCN005 | KCN Yên Phong II – phân khu C (Viglacera) | 21.209353 | 105.963097 | REFERENCE_ACCESS_POINT |
| KCN006 | KCN Tiên Sơn | 21.119255 | 105.999263 | REFERENCE_ACCESS_POINT |
| KCN007 | KCN Đại Đồng - Hoàn Sơn | 21.101399 | 105.988489 | REFERENCE_ACCESS_POINT |
| KCN008 | KCN Nam Sơn - Hạp Lĩnh | 21.130999 | 106.098371 | REFERENCE_ACCESS_POINT |
| ICD001_GATE | ICD Tan Cang Que Vo - Truck Gate | 21.118366 | 106.257466 | PROPOSED_TRUCK_GATE |
| ICD001_BERTH | ICD Tan Cang Que Vo - Barge Berth | 21.116497 | 106.258879 | PROPOSED_BARGE_BERTH |
| PORT001_GATE | TC-HICT – Container Truck Gate | 20.796887 | 106.903123 | PROPOSED_TRUCK_GATE |
| PORT001_BERTH | TC-HICT – Barge Berth | 20.790485 | 106.912229 | PROPOSED_BARGE_BERTH |

## Mười sáu tuyến mới trên graph gốc

Đơn vị km; độ dài giữa hai node snap, không cộng đường nối từ tọa độ tới graph. Dấu thay đổi dùng ngưỡng số học trong schema, không phải ngưỡng ý nghĩa vận hành.

| Tuyến | Baseline | Mới | Chênh km | Cạnh no/private | Trạng thái |
|---|---:|---:|---:|---:|---|
| ROAD_KCN001_ICD001_GATE | 16.818366758 | 14.496022800 | -2.322343958 | 0 | UNVERIFIED |
| ROAD_KCN001_PORT001_GATE | 109.960330316 | 108.110007067 | -1.850323249 | 0 | UNVERIFIED |
| ROAD_KCN002_ICD001_GATE | 5.267459709 | 3.832351169 | -1.435108540 | 0 | UNVERIFIED |
| ROAD_KCN002_PORT001_GATE | 98.409423267 | 97.446335436 | -0.963087831 | 0 | UNVERIFIED |
| ROAD_KCN003_ICD001_GATE | 10.053844640 | 8.617512357 | -1.436332283 | 0 | UNVERIFIED |
| ROAD_KCN003_PORT001_GATE | 103.195808198 | 102.231496624 | -0.964311574 | 0 | UNVERIFIED |
| ROAD_KCN004_ICD001_GATE | 30.881634199 | 30.409613490 | -0.472020709 | 13 | KNOWN_PROHIBITION |
| ROAD_KCN004_PORT001_GATE | 123.849436907 | 123.849436907 | 0.000000000 | 0 | UNVERIFIED |
| ROAD_KCN005_ICD001_GATE | 35.814626699 | 34.692255566 | -1.122371133 | 13 | KNOWN_PROHIBITION |
| ROAD_KCN005_PORT001_GATE | 128.562914917 | 127.912564493 | -0.650350424 | 0 | UNVERIFIED |
| ROAD_KCN006_ICD001_GATE | 31.206966476 | 30.804727893 | -0.402238583 | 0 | UNVERIFIED |
| ROAD_KCN006_PORT001_GATE | 117.297899985 | 117.569175869 | 0.271275884 | 0 | UNVERIFIED |
| ROAD_KCN007_ICD001_GATE | 31.791380873 | 31.319360163 | -0.472020710 | 0 | UNVERIFIED |
| ROAD_KCN007_PORT001_GATE | 116.554862423 | 116.554862423 | 0.000000000 | 0 | UNVERIFIED |
| ROAD_KCN008_ICD001_GATE | 19.790079979 | 19.318059270 | -0.472020709 | 0 | UNVERIFIED |
| ROAD_KCN008_PORT001_GATE | 112.721461756 | 112.721461756 | 0.000000000 | 0 | UNVERIFIED |

Tổng hợp: 13/16 tuyến đổi khoảng cách; không đổi: ROAD_KCN004_PORT001_GATE, ROAD_KCN007_PORT001_GATE, ROAD_KCN008_PORT001_GATE.

## Đối chiếu loại cạnh cấm rõ ràng

Chính sách bảo thủ loại cạnh có bất kỳ access/vehicle/motor_vehicle/hgv=no/private, kể cả list. Không suy ngoại lệ quyền từ tag cụ thể hơn. Đây là thử độ nhạy; maxweight/maxheight và conditional vẫn phải review theo xe và thời điểm.

| Tuyến | Km sau lọc | Chênh baseline km | Trạng thái |
|---|---:|---:|---|
| ROAD_KCN001_ICD001_GATE | 14.496022800 | -2.322343958 | UNVERIFIED |
| ROAD_KCN001_PORT001_GATE | 108.110007067 | -1.850323249 | UNVERIFIED |
| ROAD_KCN002_ICD001_GATE | 3.832351169 | -1.435108540 | UNVERIFIED |
| ROAD_KCN002_PORT001_GATE | 97.446335436 | -0.963087831 | UNVERIFIED |
| ROAD_KCN003_ICD001_GATE | 8.617512357 | -1.436332283 | UNVERIFIED |
| ROAD_KCN003_PORT001_GATE | 102.231496624 | -0.964311574 | UNVERIFIED |
| ROAD_KCN004_ICD001_GATE | 30.427903141 | -0.453731058 | UNVERIFIED |
| ROAD_KCN004_PORT001_GATE | 123.849436907 | 0.000000000 | UNVERIFIED |
| ROAD_KCN005_ICD001_GATE | 34.717318116 | -1.097308583 | UNVERIFIED |
| ROAD_KCN005_PORT001_GATE | 127.912564493 | -0.650350424 | UNVERIFIED |
| ROAD_KCN006_ICD001_GATE | 30.804727893 | -0.402238583 | UNVERIFIED |
| ROAD_KCN006_PORT001_GATE | 117.569175869 | 0.271275884 | UNVERIFIED |
| ROAD_KCN007_ICD001_GATE | 31.319360163 | -0.472020710 | UNVERIFIED |
| ROAD_KCN007_PORT001_GATE | 116.554862423 | 0.000000000 | UNVERIFIED |
| ROAD_KCN008_ICD001_GATE | 19.318059270 | -0.472020709 | UNVERIFIED |
| ROAD_KCN008_PORT001_GATE | 112.721461756 | 0.000000000 | UNVERIFIED |

## Hạn chế trên từng tuyến graph gốc

Số trong ngoặc là số cạnh có hướng mang tag trên đường đi, không phải số biển báo/OSM way duy nhất.

| Tuyến | Tag và số cạnh |
|---|---|
| ROAD_KCN001_ICD001_GATE | {} |
| ROAD_KCN001_PORT001_GATE | {"maxweight=20": 1, "width=20": 1} |
| ROAD_KCN002_ICD001_GATE | {} |
| ROAD_KCN002_PORT001_GATE | {"maxweight=20": 1, "width=20": 1} |
| ROAD_KCN003_ICD001_GATE | {} |
| ROAD_KCN003_PORT001_GATE | {"maxweight=20": 1, "width=20": 1} |
| ROAD_KCN004_ICD001_GATE | {"access=no": 13, "access=permissive": 2} |
| ROAD_KCN004_PORT001_GATE | {"hgv:conditional=no @ (weight>=15)": 1, "maxheight=4.75": 1, "maxweight=20": 1, "motor_vehicle=yes": 1, "width=20": 1} |
| ROAD_KCN005_ICD001_GATE | {"access=no": 13, "access=permissive": 2} |
| ROAD_KCN005_PORT001_GATE | {"hgv:conditional=no @ (weight>=15)": 1, "maxheight=4.75": 1, "maxweight=20": 1, "motor_vehicle=yes": 1, "width=20": 1} |
| ROAD_KCN006_ICD001_GATE | {} |
| ROAD_KCN006_PORT001_GATE | {"hgv:conditional=no @ (weight>=15)": 1, "maxweight=20": 1, "motor_vehicle=yes": 1, "width=20": 1} |
| ROAD_KCN007_ICD001_GATE | {} |
| ROAD_KCN007_PORT001_GATE | {"maxweight=20": 1, "width=20": 1} |
| ROAD_KCN008_ICD001_GATE | {} |
| ROAD_KCN008_PORT001_GATE | {"hgv:conditional=no @ (weight>=15)": 1, "maxweight=20": 1, "motor_vehicle=yes": 1, "width=20": 1} |

## Snap endpoint

| Điểm | OSM node | Khoảng snap m | Trạng thái |
|---|---|---:|---|
| KCN001 | 5739250385 | 5.109138849 | SNAPPED |
| KCN002 | 5735201523 | 14.837465721 | SNAPPED |
| KCN003 | 13069276797 | 62.532402996 | SNAPPED |
| KCN004 | 5741871685 | 10.564440315 | SNAPPED |
| KCN005 | 11688125505 | 27.716062483 | SNAPPED |
| KCN006 | 8831708687 | 39.748343930 | SNAPPED |
| KCN007 | 9719665694 | 17.808833313 | SNAPPED |
| KCN008 | 13153213257 | 98.205865920 | SNAPPED |
| ICD001_GATE | 8823030205 | 28.939823301 | SNAPPED |
| PORT001_GATE | 8630371680 | 22.601539329 | SNAPPED |

Nearest node được tính lại theo EPSG:32648; ngưỡng QC 500 m kế thừa baseline. Không re-snap tới điểm xa hơn chỉ để tránh tag hạn chế. Hai điểm bến không tham gia tuyến đường bộ.

## Nguồn và tái lập

Graph gốc: 612279 node, 1424005 cạnh; SHA-256 `63115a4f3c41e1bd25916cc789182942b2f2443ecfeef0bf1d67372ae2787c16`.
Snapshot OSM ngày 23/10/2026; miền graph nằm trong bbox PBF [105.8, 20.6, 107.1, 21.4]. Tối ưu độ dài chỉ trong graph này, không chứng minh tối ưu toàn mạng hoặc phù hợp quy định hiện hành.
PORT001_GATE đổi tọa độ nhưng snap vẫn cùng OSM node như baseline; KCN004/007/008 giữ tọa độ nên ba tuyến của chúng tới PORT giữ khoảng cách. ICD001_GATE snap sang node khác nên tuyến ICD thay đổi cả khi KCN giữ nguyên. Xem endpoint_comparison.csv; các đường nối ngoài graph chưa được cộng.

Dijkstra có hướng, giữ parallel edge key và OSM way ID; chỉ cập nhật khi chi phí nhỏ hơn, heap phá hòa bằng ID node, thứ tự cạnh gắn với hash graph. Tái lập đủ 16 baseline cũ bằng snap tọa độ cũ trước khi chấp nhận bộ kết quả mới.

Manifest lưu hash nguồn/tất cả output; --check đọc lại graph và tính lại mọi tuyến, đối chiếu byte CSV/JSON/evidence/report. Không sửa manifest/expected hash cũ. Input hash processed trong manifest lịch sử có drift EOL đã ghi ở memory; phiên bản này ghi hash byte thực hiện tại, kiểm graph theo hash gốc, không tuyên bố đã sửa drift.

## Dữ liệu còn thiếu để dùng thực tế

URL/UTC nguồn tọa độ phần lớn còn thiếu; phê duyệt nghiên cứu không sửa provenance. Cần xác minh cổng/bến, đường nối điểm tới graph, ranh giới KCN005 II-C, quyền vào cảng/ICD; khối lượng toàn bộ xe, tải trục, chiều cao/rộng/dài, quyền giao nhận và giờ chạy để đánh giá tag. Cần đối chiếu hạn chế rẽ và quy định hiện hành; GraphML không lưu đủ quan hệ/tag OSM.

Tag không có trong GraphML không chứng minh không có hạn chế trong OSM gốc. Các edge key được lưu: access, bridge, est_width, geometry, hgv, hgv:conditional, highway, junction, lanes, length, maxheight, maxspeed, maxweight, maxwidth, motor_vehicle, name, oneway, osmid, ref, reversed, route, service, tunnel, width.
Các tag cần có nhưng không được lưu: access:conditional, maxaxleload, maxlength, motor_vehicle:conditional, restriction, vehicle.

Không tính thời gian/cước/CO2e hoặc hải trình. Chiều dài bến 150 m do người dùng nêu không được dùng làm dữ liệu định tuyến. Không có đường thẳng thay thế khi không tìm được đường graph.

Xem routes.csv (graph gốc), routes_exclude_explicit_no_private.csv (đối chiếu), restrictions.csv (từng cạnh/tag), evidence/ và source_registry.csv/param_catalog.csv riêng. Không nhập dữ liệu này vào baseline hoặc F4/F5.
