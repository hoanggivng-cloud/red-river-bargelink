# P0.1D – Kiểm toán bằng chứng vị trí và nhóm C – 24/10/2026

Báo cáo chỉ đọc. Không sửa tọa độ, không đổi trạng thái, không tạo enum mới, không tính lại tuyến. Mọi giá trị trạng thái dưới đây lấy nguyên từ dữ liệu hiện có (`nodes_candidates.csv`, `locations.csv`, `logistics_node_details.csv`, `manual_coordinates.csv`, `terminal_barge_validation.csv`, `routes.csv`).

Bằng chứng bản đồ: đối chiếu offline với `E:\BargeLink_OSM\corridor.osm.pbf` (BBBike, dữ liệu OSM 2026-10-23T00:00Z, SHA256 `a404a728…a565`). Mã `way/…`, `relation/…`, `node/…` là đối tượng OSM có thể mở tại `https://www.openstreetmap.org/<mã>`. OSM do cộng đồng vẽ (ODbL): đủ để kiểm tra **tính hợp lý hình học**, không phải nguồn chính thức về ranh giới hay cổng. Diện tích polygon OSM là số đo hình học tham khảo, không đưa vào registry.

## 1. Nhóm C – nguyên nhân FAIL

Quy tắc: `.claude/commands/check-data.md` mục C10–C15. Không sửa test.

| Test | Điều kiện FAIL | Dòng registry | Node | Thiếu | Hành động |
|---|---|---|---|---|---|
| C10 | Có số nhưng thiếu `source_url`, `accessed_at` | 36–51 `MANUAL_KCN00x_latitude/longitude` | KCN001–KCN008 | URL bản đồ gốc + thời điểm truy cập; chỉ có bảng Google Sheets người dùng dán, không URL | Người chọn tọa độ cung cấp link bản đồ/OSM object thật và accessed_at, hoặc chọn lại điểm từ đối tượng OSM rồi ghi URL + accessed_at thật |
| C10 | như trên | 52–53 `GEO_MANUAL_ICD001_GATE_*` | ICD001_GATE | như trên | như trên |
| C10 | như trên | 54–55 `GEO_MANUAL_ICD001_BERTH_*` | ICD001_BERTH | như trên | như trên |
| C10 | như trên | 56–57 `GEO_MANUAL_PORT001_GATE_*` | PORT001_GATE | như trên | như trên |
| C10 | như trên | 58–59 `GEO_MANUAL_PORT001_BERTH_*` | PORT001_BERTH | như trên | như trên |

24/24 dòng FAIL là cùng một lỗi: **tọa độ do người dùng chọn, không có nguồn truy cập được**. C11, C12, C13, C15 PASS. C14 WARN 4 dòng (nguồn 2018/2020: GEO_SRC_BERTH001, TER003, TER004, TER005). Các gap đã mở sẵn trong `data_gaps.csv` (`MANUAL_GAP_*`). 16 khoảng cách ROAD_* PASS nhóm C nhưng kế thừa điểm đầu/cuối chưa có nguồn.

Cách đóng C10 hợp lệ: thêm `source_url` (link OSM object/bản đồ thực sự đã dùng) và `accessed_at` thật vào `collection/manual_coordinates.csv` / `manual_logistics_nodes.csv` rồi chạy lại normalizer. Không điền URL dựng từ cặp tọa độ, không lấy mtime/recorded_at làm accessed_at.

## 2. Trạng thái bằng chứng 12 node

Ba tầng dưới đây là **tầng kiểm toán của báo cáo**, không phải enum dữ liệu. Trong repo chỉ có `SOURCE_DOCUMENTED` (identity/barge_status); `GEOSPATIAL_VERIFIED`, `OPERATIONALLY_VERIFIED` chưa tồn tại nên không ghi vào CSV. Giá trị trong ô là trạng thái hiện có.

| node_id | Tầng SOURCE_DOCUMENTED (danh tính) | Tầng GEOSPATIAL_VERIFIED (tọa độ) | Tầng OPERATIONALLY_VERIFIED (cổng/bến, xe tải) |
|---|---|---|---|
| KCN001–KCN008 | Có: trang BQL các KCN Bắc Ninh (official, `real`/`medium`); locations `PARTIALLY_VERIFIED` | Chưa: `PENDING_COORDINATE_VERIFICATION`, `USER_PROVIDED` | Chưa: `representative_gate` MISSING, `logistics_ready=false`, `truck_access_status=UNVERIFIED` |
| ICD001_GATE / ICD001_BERTH | ICD001 có nguồn saigonnewport (`SOURCE_DOCUMENTED`); điểm gate/berth không có nguồn riêng | Chưa: `PENDING`, `USER_PROVIDED` | Chưa: `barge_status=PENDING`, `route_status=PENDING`, `logistics_ready=false` |
| PORT001_GATE / PORT001_BERTH | TC-HICT có nguồn hict.net.vn (TER001 `SOURCE_DOCUMENTED`; TER004 2018); điểm gate/berth không có nguồn riêng | Chưa: `PENDING`, `USER_PROVIDED` | Chưa: như trên |

Không node nào đạt tầng 2 hoặc 3. Không node nào được đánh VERIFIED.

## 3. Bảng gap bằng chứng

| node_id | location_name | coordinates (giữ nguyên) | existing_source | evidence_status | Đối chiếu OSM (PBF 2026-10-23) | missing_evidence | required_action |
|---|---|---|---|---|---|---|---|
| KCN001 | KCN Quế Võ | 21.153635, 106.114523 | BQL KCN (official) cho tên/chủ đầu tư/mô tả; tọa độ: Google Sheets người dùng | PENDING_COORDINATE_VERIFICATION, role UNKNOWN | Nằm trong `way/597872887` landuse=industrial "Khu công nghiệp Quế Võ" (619 ha). Điểm bên trong KCN, không phải cổng | URL + accessed_at tọa độ; cổng đại diện; địa chỉ, diện tích (MISSING) | Ghi nguồn tọa độ; chọn cổng/đường vào KCN có bằng chứng; kiểm tra xe container |
| KCN002 | KCN Quế Võ II | 21.124021, 106.223056 | như trên | như trên | Trong `way/597920929` "Khu công nghiệp Quế Võ II" (127 ha; nguồn ghi 270/569,4 ha AREA_AMBIGUOUS); nhãn `node/12487768221` "KCN Quế Võ 2" cách 85 m | như trên; diện tích còn mâu thuẫn | như trên; snap 85,5 m → nên chọn điểm sát đường |
| KCN003 | KCN Quế Võ III | 21.138581, 106.178801 | như trên | như trên | Trong `way/1184113104` "Khu công nghiệp Quế Võ III" (139 ha; nguồn 300 ha → polygon OSM chỉ một phần); `barrier=gate` `node/12803450927` cách 7 m (chưa rõ cổng KCN hay nhà máy) | như trên | Xác định gate 7 m là cổng gì; ghi nguồn |
| KCN004 | KCN Yên Phong | 21.202861, 106.000222 | như trên + mô tả người dùng "Vòng xuyến đường YP8, giai đoạn 1" | PENDING_COORDINATE_VERIFICATION, ROAD_ACCESS_REFERENCE | Trong `way/598146230` "Khu công nghiệp Yên Phong - Giai đoạn 1" (302 ha) — khớp mô tả giai đoạn 1; vòng xuyến YP8 chưa đối chiếu riêng | URL + accessed_at; xác nhận vòng xuyến YP8 | Ghi nguồn; xác nhận là điểm tiếp cận đường, không phải cổng |
| KCN005 | KCN Yên Phong II | 21.212661, 105.958254 | như trên | PENDING_COORDINATE_VERIFICATION, role UNKNOWN | Trong `way/1257183934` "Khu Công Nghiệp Yên Phong II C" (174 ha); KCN Yên Phong II nguồn 1.000 ha gồm nhiều khu → điểm thuộc **phân khu C** | Phân khu nào đại diện cho node; URL + accessed_at | Nhóm chốt phân khu đại diện (A/B/C) trước khi dùng khoảng cách |
| KCN006 | KCN Tiên Sơn | 21.124155, 105.997971 | như trên | như trên | Trong `way/28473576` "Khu công nghiệp Tiên Sơn" (379 ha); sát ngân hàng/bưu cục KCN | URL + accessed_at; cổng | Ghi nguồn; chọn cổng |
| KCN007 | KCN Đại Đồng - Hoàn Sơn | 21.101399, 105.988489 | như trên | như trên | Trong `way/642268651` "Khu công nghiệp Đại Đồng - Hoàn Sơn" (363 ha); `barrier=gate` cách 81 m | URL + accessed_at; cổng | Ghi nguồn; chọn cổng |
| KCN008 | KCN Nam Sơn - Hạp Lĩnh | 21.130999, 106.098371 | như trên | như trên | Trong `way/1265422032` "Khu công nghiệp Nam Sơn - Hạp Lĩnh" (166 ha; nguồn 800 ha) | URL + accessed_at; cổng. Lưu ý: AGENTS.md đề xuất 7 cụm (Thuận Thành, Gia Bình, VSIP…) không gồm Nam Sơn - Hạp Lĩnh; phạm vi KCN còn "chờ chốt" | Nhóm chốt phạm vi KCN; snap 98,2 m → chọn điểm sát đường |
| ICD001_GATE | ICD Tân Cảng Quế Võ – Truck Gate | 21.116857, 106.260613 | ICD001 saigonnewport: "đóng chân tại xã Châu Phong… trên hạ lưu sông Đuống, giáp với quốc lộ 18"; tọa độ người dùng | PENDING, USER_PROVIDED, logistics_ready=false | Cách 0,4 m ranh `way/973597471` industrial=port "Công ty cổ phần Tân Cảng Quế Võ" (7,1 ha) → **nằm trên chu vi ICD**, hợp lý cho cổng; cạnh "Cụm công nghiệp Châu Phong" (khớp địa danh nguồn). Không có `barrier=gate` OSM trong 500 m | URL + accessed_at; bằng chứng đây là cổng xe container (ảnh/trang ICD/biển cổng) | Ghi nguồn; xác minh cổng bằng tài liệu công khai của ICD |
| ICD001_BERTH | ICD Tân Cảng Quế Võ – Barge Berth | 21.116497, 106.258879 | ICD001 nguồn dịch vụ; chuyến sà lan 31/08/2020 (BERTH001, lịch sử) | PENDING, barge_status PENDING | Trong polygon ICD trên, cách mặt nước Sông Đuống (`relation/11926088`) 10,6 m → **vị trí bờ sông hợp lý**; không có quay/pier OSM | URL + accessed_at; bằng chứng cầu bến sà lan hiện hành tại điểm này | Ghi nguồn; tìm công bố hiện hành về bến thủy ICD; không đồng nhất với BERTH001 2020 |
| PORT001_GATE | TC-HICT – Container Truck Gate | 20.797024, 106.903801 | TER001 hict.net.vn (dịch vụ sà lan); TER004 (2018) "44.9 hectares of total area" | PENDING, USER_PROVIDED | Trong `relation/12582730` landuse=industrial "Cảng Lạch Huyện" (44,6 ha ≈ 44,9 ha HICT công bố) → khớp terminal HICT; cách bờ biển 360 m; không có cổng OSM; snap 85,2 m | URL + accessed_at; vị trí cổng xe thực; tên OSM là "Cảng Lạch Huyện", không ghi HICT | Ghi nguồn; xác minh cổng từ tài liệu HICT; chọn điểm trên đường vào cổng |
| PORT001_BERTH | TC-HICT – Barge Berth | 20.797835, 106.908274 | TER001 (dịch vụ sà lan, không nêu vị trí bến) | PENDING, barge_status PENDING | Trong cùng polygon; cách đường bờ biển (`way/901412947`) 82 m; quay/pier OSM gần nhất 742 m | URL + accessed_at; vị trí bến sà lan HICT có nguồn | Tìm sơ đồ bến HICT công khai; không suy luận từ bờ biển |

Kết luận tầng 2: OSM **ủng hộ** cả 12 điểm nằm đúng khu (KCN/ICD/terminal), nhưng chỉ là đối chiếu hợp lý, không thay nguồn gốc tọa độ (C10) và không chứng minh cổng/bến.

## 4. Chất lượng tuyến đường bộ (16 tuyến, không tính lại)

Provenance: graph từ PBF trên (SHA256 graph `63115a4f…7c16`), 612.279 node / 1.424.005 cạnh; 16/16 evidence JSON khớp graph. Cả 10 endpoint snap ≤ 98,2 m và nằm trong SCC lớn nhất (604.921 node).

| route_id | km | snap đầu/cuối (m) | residential km | service km | motorway km | Tag hạn chế xe tải trên tuyến |
|---|---:|---|---:|---:|---:|---|
| KCN001→ICD | 16.818 | 20.9 / 14.9 | 4.82 | 1.12 | 0 | — |
| KCN001→PORT | 109.960 | 20.9 / 85.2 | 13.10 | 2.36 | 0 | maxweight=20 (primary) |
| KCN002→ICD | 5.267 | 85.5 / 14.9 | 0 | 0.78 | 0 | — |
| KCN002→PORT | 98.409 | 85.5 / 85.2 | 8.28 | 2.03 | 0 | maxweight=20 |
| KCN003→ICD | 10.054 | 64.2 / 14.9 | 0 | 0.53 | 0 | — |
| KCN003→PORT | 103.196 | 64.2 / 85.2 | 8.28 | 1.77 | 0 | maxweight=20 |
| KCN004→ICD | 30.882 | 10.6 / 14.9 | 2.83 | 1.38 | 0 | **access=no** (way 318673561, 318673563) |
| KCN004→PORT | 123.849 | 10.6 / 85.2 | 5.46 | 0.05 | 6.5 | maxheight=4.75; **hgv:conditional=no @ (weight>=15)**; maxweight=20 |
| KCN005→ICD | 35.815 | 7.8 / 14.9 | 3.30 | 1.15 | 0 | **access=no** (như KCN004) |
| KCN005→PORT | 128.563 | 7.8 / 85.2 | 6.71 | 0.55 | 9.1 | như KCN004→PORT |
| KCN006→ICD | 31.207 | 13.6 / 14.9 | 2.06 | 0.55 | 0 | — |
| KCN006→PORT | 117.298 | 13.6 / 85.2 | 5.35 | 0.08 | 0 | hgv:conditional=no @ (weight>=15); maxweight=20 |
| KCN007→ICD | 31.791 | 17.8 / 14.9 | 2.27 | 0.73 | 0 | — |
| KCN007→PORT | 116.555 | 17.8 / 85.2 | 4.42 | 0.90 | 0 | maxweight=20 |
| KCN008→ICD | 19.790 | 98.2 / 14.9 | 5.11 | 0.79 | 0 | — |
| KCN008→PORT | 112.721 | 98.2 / 85.2 | 4.25 | 0.76 | 0 | hgv:conditional=no @ (weight>=15); maxweight=20 |

Phát hiện:

1. **Lỗi phương pháp – access=no.** Filter `drive_service` của OSMnx chỉ loại `access=private`, không loại `access=no` (graph còn 1.101 cạnh `access=no`). Chỉ 2/16 tuyến bị ảnh hưởng; chi tiết và what-if ở mục 4a. Chưa loại cạnh nào: chờ nhóm duyệt chính sách routing.
2. **Hạn chế xe tải chưa được mô hình.** Tuyến tối ưu theo chiều dài bỏ qua `hgv:conditional=no @ (weight>=15)` (container có hàng vượt 15 t), `maxweight=20`, `maxheight=4.75`. 10/16 tuyến chứa ít nhất một tag hạn chế (gồm 2 tuyến access=no). Độ phủ tag trong graph thấp (hgv 5.017 / maxweight 1.615 trên 1,42 triệu cạnh) → không có tag ≠ được phép.
3. **Đường nhỏ.** Tất cả 16 tuyến dùng service; 14/16 dùng residential. Tỷ lệ residential+service+unclassified cao nhất ở KCN001→ICD (35 %) và KCN008→ICD (31 %).
4. **Cao tốc.** Chỉ KCN004/005→PORT đi đoạn motorway (6,5/9,1 km); các tuyến PORT khác chủ yếu trunk (QL5/QL18) do tối ưu chiều dài, không phản ánh tuyến xe container thường dùng.
5. **Snap.** Snap tới node giao lộ gần nhất, không cộng vào km. KCN002, KCN008, PORT001_GATE snap 85–98 m: điểm đặt sâu trong khu, nên chọn lại sát đường khi xác minh cổng.
6. **Thời gian chạy** vẫn NULL; không có nguồn.

## 4a. Tuyến đi qua cạnh access=no (bổ sung 24/10/2026)

`ROAD_KCN004_ICD001_GATE` và `ROAD_KCN005_ICD001_GATE` cùng đi qua một chuỗi 13 cạnh, tổng 670,8 m, gần 21.1835, 106.0593:

| OSM way | highway | Tag hạn chế | Ghi chú |
|---|---|---|---|
| [318673561](https://www.openstreetmap.org/way/318673561) | service | access=no | 4 cạnh, 218,6 m |
| [318673563](https://www.openstreetmap.org/way/318673563) | service | access=no, oneway=yes | 2 cạnh, 39,8 m |
| [1333491829](https://www.openstreetmap.org/way/1333491829) | service | access=no | 21,9 m |
| [318673566](https://www.openstreetmap.org/way/318673566) | residential "Phố Cổng Tiền" | access=no | 171,8 m |
| [318673994](https://www.openstreetmap.org/way/318673994), [1531572494](https://www.openstreetmap.org/way/1531572494), [1558031741](https://www.openstreetmap.org/way/1558031741) | service | access=no | 82,6 m |
| [318674000](https://www.openstreetmap.org/way/318674000) + [318674004](https://www.openstreetmap.org/way/318674004) + [1567280997](https://www.openstreetmap.org/way/1567280997) | residential "Phố Cổng Tiền" (cạnh đã simplify) | access=no | 136,1 m |

Cặp node graph (u→v) của từng cạnh có trong evidence route JSON. What-if chỉ để đánh giá (không ghi vào routes.csv/registry), bỏ toàn bộ 1.101 cạnh `access=no`:

| route_id | distance_km hiện tại | what-if km | chênh lệch | Đường thay thế chính |
|---|---:|---:|---:|---|
| ROAD_KCN004_ICD001_GATE | 30.882 | 30.900 | +0.018 | trunk 19,3 km, primary 5,3 km, residential 2,5 km |
| ROAD_KCN005_ICD001_GATE | 35.815 | 35.840 | +0.025 | trunk 19,3 km, primary 8,5 km, tertiary 4,5 km |

14 tuyến còn lại không có cạnh `access=no`, không đổi. Ảnh hưởng tới khoảng cách nhỏ (< 0,1 %), nhưng hai tuyến hiện tại đi qua đường bị cấm theo OSM nên không được dùng như tuyến hợp lệ cho đến khi chính sách được duyệt và chạy lại.

## 4b. validation/osm_reviews.csv

Chưa tồn tại; chỉ có `validation/osm_review_template.csv` (header, 0 dòng). Không có review nào → không node nào có cổng đã duyệt. `normalize_locations.validate_osm` yêu cầu: `coordinate_role=logistics_gate`, `review_status=APPROVED`, `truck_access_verified=true`, reviewer + gate_name, OSM type/id/url khớp, source_url hợp lệ, accessed_at/reviewed_at UTC, evidence HTML trong `data/` chứa quote có cả lat/lon. **Hạn chế:** intake chỉ chấp nhận node_id có trong `processed/locations.csv` (8 KCN). Review cho ICD001_GATE/BERTH, PORT001_GATE/BERTH sẽ bị từ chối "Unknown node ID" → cần TV2/nhóm quyết định luồng duyệt cho node logistics (không tự sửa trong bước này).

## 4c. Checklist bằng chứng theo node

`source_status`: nguồn tọa độ trong registry (MANUAL_* / GEO_MANUAL_*: `derived`/`estimated`/`low`, source_url & accessed_at trống). `verification_status`: giá trị hiện có trong `nodes_candidates.csv` / file manual.

| node_id | location_name | latitude | longitude | existing_source | source_status | missing_evidence | required_manual_action | verification_status |
|---|---|---|---|---|---|---|---|---|
| KCN001 | KCN Quế Võ | 21.153635 | 106.114523 | Google Sheets người dùng (manual_coordinates_batch_evidence.md); danh tính: trang BQL KCN | derived/estimated/low; URL, accessed_at trống | URL bản đồ, accessed_at; cổng đại diện | Ghi link bản đồ/OSM gốc + thời điểm; đề xuất cổng qua osm_reviews | PENDING / PENDING_COORDINATE_VERIFICATION |
| KCN002 | KCN Quế Võ II | 21.124021 | 106.223056 | như trên | như trên | như trên; diện tích mâu thuẫn | như trên; chọn điểm sát đường (snap 85,5 m) | như trên |
| KCN003 | KCN Quế Võ III | 21.138581 | 106.178801 | như trên | như trên | như trên | như trên; xác định barrier=gate cách 7 m | như trên |
| KCN004 | KCN Yên Phong | 21.202861 | 106.000222 | manual_coordinates_evidence.md (mô tả vòng xuyến YP8) | như trên | URL, accessed_at; xác nhận YP8 | Ghi nguồn; xác nhận ROAD_ACCESS_REFERENCE | như trên |
| KCN005 | KCN Yên Phong II | 21.212661 | 105.958254 | manual_coordinates_batch_evidence.md | như trên | URL, accessed_at; phân khu đại diện | Ghi nguồn; nhóm chốt phân khu (điểm ở khu C) | như trên |
| KCN006 | KCN Tiên Sơn | 21.124155 | 105.997971 | như trên | như trên | URL, accessed_at; cổng | Ghi nguồn; đề xuất cổng | như trên |
| KCN007 | KCN Đại Đồng - Hoàn Sơn | 21.101399 | 105.988489 | như trên | như trên | URL, accessed_at; cổng | Ghi nguồn; đề xuất cổng | như trên |
| KCN008 | KCN Nam Sơn - Hạp Lĩnh | 21.130999 | 106.098371 | như trên | như trên | URL, accessed_at; phạm vi KCN chưa chốt | Nhóm chốt phạm vi; ghi nguồn; chọn điểm sát đường (snap 98,2 m) | như trên |
| ICD001_GATE | ICD Tan Cang Que Vo - Truck Gate | 21.116857 | 106.260613 | manual_logistics_nodes_evidence.md; danh tính: saigonnewport (SOURCE_DOCUMENTED) | như trên | URL, accessed_at; bằng chứng cổng xe container | Ghi nguồn; tài liệu công khai của ICD về cổng; cần luồng review cho node logistics | PENDING |
| ICD001_BERTH | ICD Tan Cang Que Vo - Barge Berth | 21.116497 | 106.258879 | như trên | như trên | URL, accessed_at; bằng chứng cầu bến sà lan hiện hành | Ghi nguồn; công bố hiện hành về bến thủy | PENDING |
| PORT001_GATE | TC-HICT – Container Truck Gate | 20.797024 | 106.903801 | manual_logistics_nodes_evidence.md; danh tính: hict.net.vn (TER001/TER004) | như trên | URL, accessed_at; vị trí cổng xe | Ghi nguồn; sơ đồ cổng HICT | PENDING |
| PORT001_BERTH | TC-HICT – Barge Berth | 20.797835 | 106.908274 | như trên | như trên | URL, accessed_at; vị trí bến sà lan | Ghi nguồn; sơ đồ bến sà lan HICT | PENDING |

## 5. Checklist xác minh

- [ ] (C10) Người chọn 12 tọa độ cung cấp URL bản đồ/OSM object và accessed_at thật → cập nhật `collection/manual_*.csv`, chạy normalizer, chạy lại `/check-data`.
- [ ] Ghi URL extract BBBike chính xác và thời điểm tải thật cho PBF (hiện dùng mtime).
- [ ] Chốt phạm vi KCN (AGENTS.md mục 8 "chờ chốt"): KCN008 Nam Sơn - Hạp Lĩnh có trong danh sách hay thay bằng Thuận Thành/Gia Bình/VSIP.
- [ ] Chốt phân khu đại diện của KCN005 Yên Phong II (điểm hiện ở khu C).
- [ ] Với mỗi KCN: chọn cổng/đường vào đại diện có bằng chứng (OSM `barrier=gate`/`entrance` kèm nguồn công khai), điền `representative_gate` qua `validation/osm_reviews.csv`, không tự APPROVED.
- [ ] ICD001_GATE: tài liệu công khai của ICD xác nhận cổng xe; ICD001_BERTH: công bố hiện hành về cầu bến sà lan.
- [ ] PORT001_GATE/BERTH: sơ đồ cổng và bến sà lan HICT có nguồn; xác nhận polygon OSM "Cảng Lạch Huyện" là HICT.
- [ ] Nhóm duyệt loại `access=no` trong filter rồi tính lại 16 tuyến; cân nhắc loại cạnh `hgv=no`/`hgv:conditional` theo tải trọng container.
- [ ] Kiểm tra quy định cấm/giới hạn xe container (QL18, QL5, cầu, nội thị) từ văn bản chính thức trước khi đổi `truck_access_status`.
- [x] `road.graphml` (629 MB) đã được ignore (`.gitignore:37`); giữ file cục bộ, tái tạo được từ PBF + script.
- [ ] Quyết định luồng review cổng/bến cho node ICD/PORT (intake hiện chỉ nhận 8 KCN).

## 6. Gate W1

**Chưa đạt.** Nhóm C còn 24 FAIL (C10), tọa độ chưa có nguồn, chưa có cổng/bến xác minh, truck access UNVERIFIED, 2 tuyến đi qua way `access=no`.
