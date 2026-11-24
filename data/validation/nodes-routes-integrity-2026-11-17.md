# Kiểm toán 12 node, 16 tuyến và SHA-256 — TV2 — 17/11/2026

**Kết luận: đủ cấu trúc và đường đi trong graph nghiên cứu, nhưng chưa đủ để chốt toàn vẹn byte theo mọi manifest hoặc sử dụng như lộ trình xe container đã xác minh.**

Phạm vi: kiểm tra offline dữ liệu đang có trên nhánh feat/tv2-logistics-data, HEAD d7aa326. Không truy cập website, không sửa tọa độ/khoảng cách/trạng thái, không thay hash kỳ vọng, không tính lại hoặc thay routing baseline. Working tree có sẵn các thay đổi của lượt sửa pipeline trước; đã bảo toàn. Không commit/push hoặc thao tác stash.

## 1. Đã kiểm tra những gì

| Hạng mục | Kết quả thực chạy |
|---|---|
| Số node, ID, WGS84, khung tọa độ, đối chiếu nguồn nội bộ | PASS cấu trúc: 12 node, ID duy nhất, tọa độ khớp bảng thủ công và registry |
| Độ phủ OD | PASS: 8 KCN × 2 đích đường bộ = 16 cặp, không trùng/thiếu |
| 16 proof JSON | Có đủ; byte giống nội dung Git commit 0564f3c |
| Chuỗi đường đi | PASS: đúng endpoint snap; từng cặp u→v và key nối liên tục theo chiều graph |
| Cạnh được dùng | PASS: 1.854 cạnh duy nhất có trong graph; length và OSM way ID khớp proof |
| Khoảng cách 16 tuyến | PASS: tổng length cạnh khớp distance_km trong CSV trong sai số kiểm tra 10^-8 km |
| Graph gốc | PASS SHA-256: 612.279 node, 1.424.005 cạnh có hướng, số lượng khớp manifest |
| PBF gốc | Tồn tại ngoài repo; kích thước và SHA-256 khớp manifest |
| Snap đường bộ | PASS 10/10 nearest node theo đúng EPSG:32648 của thuật toán gốc; khoảng snap khớp số đã lưu |
| Snapshot nguồn và inventory normalization | PASS các digest lịch sử được đối chiếu trong lần này |
| Toàn bộ tham chiếu hash đã kiểm | 56 lượt đối chiếu: 42 khớp, 14 không khớp trên 12 file processed |
| Xác minh cổng/bến, nguồn tọa độ | CHƯA ĐẠT: 12 điểm vẫn PENDING, thiếu URL bản đồ và accessed_at |
| Quyền tiếp cận xe container | CHƯA ĐẠT: hai tuyến có access=no; các tuyến tới HICT có tag giới hạn cần rà |

Hai node ICD001_BERTH và PORT001_BERTH là điểm bến, không phải endpoint đường bộ. Bảng 16 tuyến chỉ chứa KCN→ICD_GATE và KCN→PORT_GATE. Không cần thêm dòng đường bộ tới hai bến để làm đủ số. Tuyến thủy nghiên cứu riêng vẫn chưa có số liệu distance/duration/schedule đã xác minh.

Đã đọc trực tiếp toàn bộ GraphML bằng streaming để kiểm tra cạnh và tọa độ; không chỉ dựa vào báo cáo cũ. Không chạy lại tối ưu đường ngắn nhất, không xác minh hiện trạng hoặc quy định giao thông hiện hành.

## 2. SHA-256 còn sai ở đâu?

Graph và PBF gốc khớp digest đã lưu:

- Graph: `63115a4f3c41e1bd25916cc789182942b2f2443ecfeef0bf1d67372ae2787c16`.
- PBF: `a404a72828e014de439e3d7b2e9155ab4b89d68246fa1e1bc00abc94bee1a565`.

**Còn 11 CSV và một JSON processed không khớp một số digest cũ.** Có 14 lượt lỗi vì nodes_candidates được tham chiếu từ nhiều manifest. Cùng một file cũng có thể khớp manifest của giai đoạn này và không khớp manifest giai đoạn khác.

Nguyên nhân đã xác nhận: bản đang có dùng LF; digest cũ tương ứng với bản CRLF. Tạo bản CRLF trong bộ nhớ cho kết quả khớp chính xác SHA-256 cũ của cả 12 file. Không ghi bản chuyển đổi ra dataset và không thay hash kỳ vọng. Đây là chẩn đoán nguyên nhân, không biến kết quả FAIL byte thành PASS.

Ví dụ nodes_candidates.csv:

- SHA đang có: `99da2e71cf6e25a662afe93d4eaf90afead956801eaa13e2450c32f1eb2442cb`.
- SHA input cũ: `f3c519ab2e7530445f82e73c1b4a0c999e92e8f7114555286d4d028c74150986`.

Các số tọa độ có thể giữ nguyên trong khi hash khác, vì CRLF và LF là các byte khác nhau. SHA giống nhau chứng minh tệp khớp bản tham chiếu, không chứng minh điểm là cổng thật hoặc xe container được phép đi qua.

Lượt sửa pipeline ngày 16/11 đã bảo vệ snapshot HTTP và hai CSV đầu vào. Các CSV processed/routing baseline được giữ nguyên byte; vì vậy việc kiểm hash input processed với manifest cũ là phần thiếu vừa phát hiện trong lượt kiểm toán này. pipeline.py --check so schema/record/value; calculate_routes.py --check kiểm schema/FK/tổng chiều dài. Hai lệnh đó hiện chưa chặn các sai khác hash processed vừa nêu.

**Việc cần làm:** nhóm chọn quy tắc lưu byte cho các artifact định tuyến có manifest. Một phương án là phục hồi đúng byte lịch sử đã được digest xác nhận và bảo vệ các artifact tương ứng khỏi đổi EOL; cần review phạm vi vì đây là baseline. Nếu chọn chuẩn hóa LF cho phiên bản mới, phải tạo phiên bản dữ liệu và manifest mới có truy vết, giữ nguyên bản lịch sử. Không đơn thuần sửa expected hash rồi đánh PASS.

JSON đi kèm chỉ là biên bản quan sát ngày kiểm toán, không thay acquisition manifest hoặc tự thiết lập baseline đã được duyệt.

## 3. Tuyến nào cần bạn rà trước?

### Hai tuyến Yên Phong tới ICD

- ROAD_KCN004_ICD001_GATE, khoảng cách đang lưu 30.881634199 km.
- ROAD_KCN005_ICD001_GATE, khoảng cách đang lưu 35.814626699 km.

Cả hai dùng cùng chuỗi 13 cạnh có access=no, tổng chiều dài khoảng 670,927 m. Graph nghiên cứu được dựng bằng filter loại access=private nhưng chưa loại access=no. Do đó có đường đi trong graph vẫn chưa đủ cơ sở duyệt đường đi cho xe container.

Cần xác minh đường/cổng và điều kiện tiếp cận thực tế, sau đó nhóm duyệt policy trước khi tính phương án mới có phiên bản. Nếu có ngoại lệ tiếp cận, phải lưu bằng chứng ngoại lệ; không tự xóa tag hoặc sửa khoảng cách. Snapshot tag OSM không phải kết luận pháp lý hiện hành.

### Các tuyến tới PORT001_GATE / HICT

- Cả 8 tuyến có cạnh mang tag maxweight=20.
- KCN004, KCN005, KCN006, KCN008 tới HICT có hgv:conditional=no @ (weight>=15).
- KCN004, KCN005 tới HICT có thêm maxheight=4.75.

Cần đối chiếu tag với nguồn/biển báo thực và đặc tính tổ hợp xe dự kiến: trọng lượng toàn bộ xe+kéo+moóc+hàng, chiều cao, chiều rộng và thời gian đi. Chưa có đủ dữ liệu để kết luận xe cụ thể đi được. Không thấy tag hạn chế trên một tuyến cũng không chứng minh tuyến được phép.

GraphML hiện không giữ các trường vehicle, access:conditional, motor_vehicle:conditional. Quan hệ hạn chế rẽ cũng chưa được xử lý trong kiểm tra này. Việc thuộc tính không có trong GraphML không chứng minh thuộc tính không có trong PBF/OSM; đây là giới hạn của bộ graph đang dùng.

## 4. Mỗi node cần bổ sung thông tin gì?

Cả 12 điểm đều thiếu hồ sơ nguồn bản đồ và xác minh vai trò. Có 24 dòng registry tọa độ, mỗi điểm gồm latitude và longitude, thiếu source_url/accessed_at. Tài liệu manual hiện chỉ ghi nhận bạn đã cung cấp tọa độ, chưa phải bằng chứng độc lập của vị trí cổng/bến.

Với từng node, hãy ghi:

1. node_id và đúng tên cơ sở/phân khu; tên cổng hoặc bến cụ thể.
2. URL bản đồ/nguồn thực sự đã mở và provider; không tạo URL từ tọa độ rồi coi đó là nguồn đã dùng trước đây.
3. accessed_at UTC của lần kiểm tra thực tế; recorded_at hiện tại chỉ là lúc nhận dữ liệu.
4. Snapshot/ảnh hoặc tài liệu lưu cục bộ, có thể truy lại URL và thấy tọa độ/địa điểm; kèm quote chỉ rõ tọa độ hoặc thông tin được đối chiếu.
5. Vai trò điểm: cổng xe container, tham chiếu đường vào, vị trí bến...; bằng chứng đường tiếp cận/cầu bến tương ứng.
6. Mã người rà soát và ngày kiểm tra; giữ PENDING cho đến khi hoàn thành quy trình duyệt.

Riêng KCN004 đang là điểm tham chiếu vòng xuyến YP8, chưa phải cổng được xác minh. Các KCN khác chưa rõ vai trò cổng. PORT001 là TC-HICT/Lạch Huyện trong bộ dữ liệu này, không tự xem là terminal đại diện Đình Vũ. Tài liệu mô tả dịch vụ sà lan không đủ chứng minh đúng tọa độ bến hoặc tuyến xuất đang khai thác.

Khoảng snap từ tọa độ tới road node là một khoảng nối hình học chưa được chứng minh đi được. KCN008 khoảng 98,206 m, KCN002 khoảng 85,546 m và PORT001_GATE khoảng 85,228 m cần xem kỹ cổng, làn và đường nối. Không cộng tự động khoảng snap vào quãng đường vận tải. Kiểm theo UTM gốc khớp số snap; chênh dưới 0,443 m trong báo cáo haversine cũ là khác phương pháp tính, không tự chứng minh tọa độ bị sai.

## 5. Các phần còn thiếu khác

- Nguồn tải PBF mới chỉ là trang BBBike chung; chưa lưu URL extract cụ thể. accessed_at cũ dựa vào mtime của file, chưa phải bằng chứng thời điểm tải. Nếu còn lịch sử tải/biên nhận thì lưu lại; không đoán ngày hoặc URL cũ. PBF hiện có và khớp hash, cần bảo quản cùng hồ sơ bàn giao.
- Cả 16 duration_h vẫn rỗng, chưa có dữ liệu thời gian chạy/chờ có nguồn. Không tính thời gian từ khoảng cách rồi trình bày như số đo thật.
- nodes.csv allowlist VERIFIED vẫn rỗng; checklist nền còn thiếu raw/nodes.csv và raw/routes.csv. Không đưa PENDING thành VERIFIED hoặc tạo raw giả để làm Gate xanh.
- Nguồn giá/phí/lịch/capacity/CO2e thuộc bước hoàn thiện dữ liệu mô hình tiếp theo; không cần tự điền để chứng minh tính toàn vẹn của 16 đường đi nghiên cứu này.

## 6. Kết quả kiểm tra và việc nên làm theo thứ tự

- pipeline.py --check: PASS đối chiếu 17 đầu ra.
- calculate_routes.py --check: PASS schema/FK/tổng chiều dài.
- Unittest data/tests: 29/29 PASS trong lượt này.
- Kiểm graph/PBF/proof và nearest snap: PASS trong phạm vi đã mô tả.
- SHA-256 processed so với mọi manifest: CHƯA ĐẠT; 14 lượt lỗi trên 12 file.
- Nguồn tọa độ và khả năng khai thác xe container: CHƯA ĐẠT.

Ưu tiên 1: thống nhất và xử lý serialization/hash baseline có review, bổ sung kiểm tra để manifest drift không bị bỏ sót. Ưu tiên 2: hoàn thiện hồ sơ 12 node. Ưu tiên 3: rà hai tuyến access=no và các giới hạn tới HICT, chốt policy rồi tính bản tuyến mới nếu cần. Không cần bạn tự sửa số khoảng cách hoặc expected hash.

Biên bản máy đọc: [nodes-routes-integrity-2026-11-17.json](nodes-routes-integrity-2026-11-17.json). Các bảng bên dưới lấy trực tiếp từ dữ liệu kiểm toán; là quan sát, không phải dữ liệu vận hành mới.

## Phụ lục

### 12 nodes

| node_id | Name | lat | lon | Status | Recorded road snap (m) |
|---|---|---:|---:|---|---:|
| KCN001 | KCN Quế Võ | 21.153635 | 106.114523 | PENDING | 20.9103781916318 |
| KCN002 | KCN Quế Võ II | 21.124021 | 106.223056 | PENDING | 85.54599125045502 |
| KCN003 | KCN Quế Võ III | 21.138581 | 106.178801 | PENDING | 64.16258117364073 |
| KCN004 | KCN Yên Phong | 21.202861 | 106.000222 | PENDING | 10.564440314770309 |
| KCN005 | KCN Yên Phong II | 21.212661 | 105.958254 | PENDING | 7.845312789435116 |
| KCN006 | KCN Tiên Sơn | 21.124155 | 105.997971 | PENDING | 13.563263193938216 |
| KCN007 | KCN Đại Đồng - Hoàn Sơn | 21.101399 | 105.988489 | PENDING | 17.808833312606495 |
| KCN008 | KCN Nam Sơn - Hạp Lĩnh | 21.130999 | 106.098371 | PENDING | 98.20586592039645 |
| ICD001_GATE | ICD Tan Cang Que Vo - Truck Gate | 21.116857 | 106.260613 | PENDING | 14.904265449951838 |
| ICD001_BERTH | ICD Tan Cang Que Vo - Barge Berth | 21.116497 | 106.258879 | PENDING | - (BERTH) |
| PORT001_GATE | TC-HICT – Container Truck Gate | 20.797024 | 106.903801 | PENDING | 85.22849788338044 |
| PORT001_BERTH | TC-HICT – Barge Berth | 20.797835 | 106.908274 | PENDING | - (BERTH) |

### 16 routes: archived distance and raw graph flags

| route_id | distance_km | Path check | access=no/private edges | Relevant raw tags |
|---|---:|---|---:|---|
| ROAD_KCN001_ICD001_GATE | 16.818366758 | PASS | 0 | - (not proof of permission) |
| ROAD_KCN001_PORT001_GATE | 109.960330316 | PASS | 0 | maxweight=20 |
| ROAD_KCN002_ICD001_GATE | 5.267459709 | PASS | 0 | - (not proof of permission) |
| ROAD_KCN002_PORT001_GATE | 98.409423267 | PASS | 0 | maxweight=20 |
| ROAD_KCN003_ICD001_GATE | 10.053844640 | PASS | 0 | - (not proof of permission) |
| ROAD_KCN003_PORT001_GATE | 103.195808198 | PASS | 0 | maxweight=20 |
| ROAD_KCN004_ICD001_GATE | 30.881634199 | PASS | 13 | access=no,permissive |
| ROAD_KCN004_PORT001_GATE | 123.849436907 | PASS | 0 | maxheight=4.75; hgv:conditional=no @ (weight>=15); maxweight=20 |
| ROAD_KCN005_ICD001_GATE | 35.814626699 | PASS | 13 | access=no,permissive |
| ROAD_KCN005_PORT001_GATE | 128.562914917 | PASS | 0 | maxheight=4.75; hgv:conditional=no @ (weight>=15); maxweight=20 |
| ROAD_KCN006_ICD001_GATE | 31.206966476 | PASS | 0 | - (not proof of permission) |
| ROAD_KCN006_PORT001_GATE | 117.297899985 | PASS | 0 | hgv:conditional=no @ (weight>=15); maxweight=20 |
| ROAD_KCN007_ICD001_GATE | 31.791380873 | PASS | 0 | - (not proof of permission) |
| ROAD_KCN007_PORT001_GATE | 116.554862423 | PASS | 0 | maxweight=20 |
| ROAD_KCN008_ICD001_GATE | 19.790079979 | PASS | 0 | - (not proof of permission) |
| ROAD_KCN008_PORT001_GATE | 112.721461756 | PASS | 0 | hgv:conditional=no @ (weight>=15); maxweight=20 |

### Exact hash mismatches (14 references; 12 distinct files)

| Context | File | Old digest | Observed digest | LF-to-CRLF diagnosis matches old |
|---|---|---|---|---|
| graph_manifest.nodes | data/processed/nodes_candidates.csv | `f3c519ab2e7530445f82e73c1b4a0c999e92e8f7114555286d4d028c74150986` | `99da2e71cf6e25a662afe93d4eaf90afead956801eaa13e2450c32f1eb2442cb` | True |
| run_manifest.inputs | data/processed/nodes_candidates.csv | `f3c519ab2e7530445f82e73c1b4a0c999e92e8f7114555286d4d028c74150986` | `99da2e71cf6e25a662afe93d4eaf90afead956801eaa13e2450c32f1eb2442cb` | True |
| run_manifest.inputs | data/processed/locations.csv | `99b658c69bc93919bfdf801c2003fff3a4e2721d10744ebf1269066d795f8ad4` | `6e31301df6ef8e5a19d2f0148b189d933eaf4c406c7972294612d18f0cd0a6ed` | True |
| experiment.inputs | data/processed/icd_terminal_validation_queue.csv | `6628a111e89aada0b8f79a939532d34552353b5f2136032a78bd52182bc06652` | `7458b81e683539ffda8d2262a464b7abd871aa0473ab072cfae5c9836f3bd0d0` | True |
| experiment.inputs | data/processed/logistics_node_details.csv | `0dd0e2b1145c6a63d540e1ea60423a63b45dd2a342767dfe43a55d9941a2d398` | `3f77fb6c45b9866e3a13e67d3da4fe4587bdf3c73ed62869951361db5b63245f` | True |
| experiment.inputs | data/processed/nodes_candidates.csv | `f3c519ab2e7530445f82e73c1b4a0c999e92e8f7114555286d4d028c74150986` | `99da2e71cf6e25a662afe93d4eaf90afead956801eaa13e2450c32f1eb2442cb` | True |
| experiment.inputs | data/processed/nodes_pending.csv | `b30019317eee0cc4bae3ea97ae3937f2a65560dda6c38c794eeda3d4d38699df` | `26f565c531c198dfaf9a7672383a44713ce77c8207497250e98285bbc97de86d` | True |
| experiment.inputs | data/processed/osm_coordinate_candidates.csv | `72e4112012d9602f3c9bf64c43a2f1ab9c9508ec61b15e84ef8f56e70fa5b098` | `7fd07007708824283ae2527ed4fd41dc8b9c5416f3def250ba1e407123bf327a` | True |
| experiment.inputs | data/processed/osm_lookup_queue.csv | `e09fbf0bc0c43fa8d75016a2880138956dcb2e9f6c8eab2cfde938e85560808b` | `f51f84e702e7dd3fd7b240f72a72c4451eb8346466bb63c8787395b6b789840c` | True |
| experiment.inputs | data/processed/road_endpoint_connectivity.csv | `0489b2b68a4fc76b58ab5fc8348e661f3245ac6094a3584b8c7ae74b53aba29b` | `d14f7c3541fdb1fb850db3158648a388844797ea2d4a3b255760b1280eb22358` | True |
| experiment.inputs | data/processed/routes.csv | `4382ed3cc7e178c969d08d3f0f39957cabdd54c9555ddd97a0ca74f220201699` | `0e8c4a06c3796c9aea47b7435ba2f0f75684e67993e7a10735d52afd7316feba` | True |
| experiment.inputs | data/processed/terminal_barge_validation.csv | `210440f10edfb26bfb5693988645d0ca316f9c0a3ed8fc0498721735c9c3443f` | `73a27081dcada4857f7f06d1fccaf0832e9ae48b8b5941307095bb748a387594` | True |
| experiment.inputs | data/processed/waterway_research.csv | `f671125a10a24b185a54f0dd976af5feb61a6808b35c248bf6d6d1c5500b14dc` | `3b7c45c815fc62335075fd5c12904b42880a4ab2ce3c306bdf0f4d6f4d38e5ab` | True |
| experiment.inputs | data/processed/locations_normalization_manifest.json | `06ec17689d38c8de01c8b9121db26fb755fd7209addfc8863ef1dfead6d95127` | `e6296d61b21289d2b26ffc6691a80b9843c3db9f5ab3545e797f9378494d9c14` | True |

### Observed proof hashes, checked against Git 0564f3c

| route_id | Observed SHA-256 | Same Git bytes |
|---|---|---|
| ROAD_KCN001_ICD001_GATE | `00aa0fe323e231daf49fb39556a032dcaa8bb12c9147bc72f0f6e07868353ae9` | True |
| ROAD_KCN001_PORT001_GATE | `0142edd6607e4d6e6fbe2c1d75c834a34cbae864940e68909584fb2a50a9416a` | True |
| ROAD_KCN002_ICD001_GATE | `a7504ef8f3e856944b2d496db1121e66ec2e41b15258d10e91da6abe425030a9` | True |
| ROAD_KCN002_PORT001_GATE | `0b9af83ae0525477fa52f9306126a9b5f5ba93febfd72466c7ae1c4f0cac62d2` | True |
| ROAD_KCN003_ICD001_GATE | `8ad76d73a74b4e8320c6cc20ac737d2a4f80acb15db8189a5c71669b24b50a0e` | True |
| ROAD_KCN003_PORT001_GATE | `693781c2ee813259f867ca5e5a8a634ac2b794ef18386872868a9e365729328f` | True |
| ROAD_KCN004_ICD001_GATE | `c829d5012c007887d8acd15d96d97c5194e06506dccdec126a23ea4e41175e30` | True |
| ROAD_KCN004_PORT001_GATE | `cbbfc89eda4084a539419626b9a6f8c4e97d54cbb5af2cdd9c82546b3894fef5` | True |
| ROAD_KCN005_ICD001_GATE | `dd28322ae637761390ec1a5c95d283976bfc3a9fea569086cacd112f10d7502e` | True |
| ROAD_KCN005_PORT001_GATE | `bd3db82ba715b6a126e64e0453f5ce044d36355d5c0bdbd61138c4bb4bc18c18` | True |
| ROAD_KCN006_ICD001_GATE | `141f93298d6c80a8f7ac794b2d4eedb7cd41e1f95194a978fc16637a13d46442` | True |
| ROAD_KCN006_PORT001_GATE | `1f0e461c3eb7a0344ef6ea7b2beaee2c0a6d927a2f926f39305c20097399a788` | True |
| ROAD_KCN007_ICD001_GATE | `18cb803184a7cab0ff26aa5685bf36dbefe640a2397e745366721fe7fbc1137b` | True |
| ROAD_KCN007_PORT001_GATE | `cc9a76f500a5d11b136ae90e677a995e9b56a54c0647f1d7238a40fb94695e81` | True |
| ROAD_KCN008_ICD001_GATE | `b54bc1312710befcf76995a15169724d32f37c326486304781c563fd86bc46f2` | True |
| ROAD_KCN008_PORT001_GATE | `872b81715caebfd973f2a765eef62064da13d2f025c5fb5e32bd130fd8c2ae58` | True |
