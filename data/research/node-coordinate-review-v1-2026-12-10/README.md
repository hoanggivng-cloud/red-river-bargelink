# DATA-18R/18C – Rà soát và khóa tọa độ ứng viên cho 12 node logistics (2026-12-10)

Gói này gồm hai phần:
- **DATA-18R (mục 1–4):** hồ sơ rà soát tọa độ.
- **DATA-18C (mục 5):** khóa bộ tọa độ ứng viên mà chủ dự án đã duyệt ngày 2026-12-10, trong `coordinate_decisions.csv`.

Gói **không** sửa các phần sau: `data/processed/`, `identity-routing-v1-2026-11-22/`, road-access manifest, graph OSM, Source Lock. **Chưa áp dụng vào dữ liệu vận hành và chưa sinh lại tuyến.** Không node nào được công nhận là đã xác minh thực địa; mọi node đều giữ `verification_status=PENDING` và `logistics_ready=false`.

## 1. Phạm vi và cách làm

Phạm vi gồm 12 node: KCN001–KCN008, ICD001_GATE, ICD001_BERTH, PORT001_GATE và PORT001_BERTH. Không thêm node nào khác. Cổng đường bộ và bến sà lan được giữ là các node riêng.

Mỗi node có hai phiên bản tọa độ:

- **baseline**: `data/processed/nodes_candidates.csv`, do người dùng cung cấp ngày 20/10/2026, chưa có URL nguồn;
- **22/11**: `data/research/identity-routing-v1-2026-11-22/nodes.csv`, trạng thái RESEARCH_APPROVED, verification PENDING.

Hai phiên bản được đối chiếu bằng ba cách:

1. **OSM cục bộ.** Đọc bản trích OSM cục bộ `corridor.osm.pbf` (sha256 `a404a728…a565`, replication 2026-10-23, nguồn BBBike) bằng `osm_context_extract.py`. Với mỗi điểm, ghi lại: điểm có nằm trong polygon KCN/cảng có tên hay không, đường gần nhất và cấp đường, `barrier=gate` gần nhất, mặt nước gần nhất. Kết quả nằm trong `evidence/osm_context_2026-10-23.json` và bảng tóm tắt `osm_feature_checks.csv`.
2. **Ảnh vệ tinh.** Xem ảnh Esri World Imagery có chồng điểm. Ảnh chỉ dùng để xem, **không lưu vào repo**. Ảnh vệ tinh không phải xác minh thực địa.
3. **Nguồn chính thức.** Tìm nguồn chính thức của đơn vị khai thác. Chỉ tìm được nguồn có tọa độ cho HICT.

Ghi công dữ liệu OSM: © OpenStreetMap contributors, ODbL 1.0.

## 2. Kết quả theo node

Số liệu chi tiết nằm trong `coordinate_comparison.csv`. Cột "Lệch" là khoảng cách giữa tọa độ baseline và tọa độ 22/11.

| Node | Lệch | Kết luận | Trạng thái đề xuất |
|---|---|---|---|
| KCN001 | 1 645 m | Giữ 22/11. Điểm nằm trong polygon "Khu công nghiệp Quế Võ", trên đường N3-1. Điểm baseline nằm ở bãi trống. | PENDING |
| KCN002 | 92 m | Giữ 22/11. Điểm nằm trong "KCN Quế Võ II". | PENDING |
| KCN003 | 20 m | Giữ 22/11. Điểm nằm trong "KCN Quế Võ III", cách gate trên OSM 6–24 m. | PENDING |
| KCN004 | 0 m | Giữ tọa độ hiện có. Chưa xác định được cổng chung. | PENDING |
| KCN005 | 622 m | Giữ 22/11, **có điều kiện**. Điểm nằm **ngoài polygon OSM "KCN Yên Phong II C" 404 m**. Trên ảnh, điểm này là nút giao giữa trục chính của KCN và đường bên ngoài. | PENDING |
| KCN006 | 561 m | Giữ 22/11, **có điều kiện**. Điểm nằm trong "Nút giao Tiên Sơn". Điểm snap rơi vào `motorway_link` một chiều (way/326189311), nên phải kiểm tra chiều đi của tuyến. | PENDING |
| KCN007 | 0 m | Giữ tọa độ hiện có. Điểm nằm trong "KCN Đại Đồng - Hoàn Sơn". | PENDING |
| KCN008 | 0 m | Giữ tọa độ hiện có. Điểm nằm trong "KCN Nam Sơn - Hạp Lĩnh". Khoảng cách snap là 98 m. | PENDING |
| ICD001_GATE | 367 m | Giữ 22/11. Điểm cách QL18 44 m và nằm ngoài polygon "Tân Cảng Quế Võ" 57 m, phù hợp với mô tả "giáp với quốc lộ 18". | PENDING |
| ICD001_BERTH | 0 m | Giữ tọa độ hiện có. Điểm nằm trong polygon ICD, cách mặt nước sông Đuống 10,6 m. | PENDING |
| PORT001_GATE | 72 m | Giữ 22/11. Điểm nằm ở cụm cổng phía đất liền của HICT, theo sơ đồ chính thức (mục 9 "Cổng vào cho xe đầu kéo") và ảnh vệ tinh. Không có tọa độ chính thức. | PENDING |
| PORT001_BERTH | 915 m | **Thay** bằng điểm giữa đoạn B3–B4 của cầu cảng 1A, lấy từ 700/TB-HICT. Cả hai tọa độ cũ đều sai (xem mục 3). | OFFICIAL_SOURCE_DERIVED (verification PENDING) |

## 3. PORT001_BERTH và nguồn chính thức HICT

- **Nguồn.** Thông báo số 700/TB-HICT ngày 15/05/2025 của HICT, tại https://hict.net.vn/thong-bao/ThongBaoFile/c4d29be4-e36e-4da0-bbd0-73209f8cc678.pdf, truy cập 2026-12-09T20:40:33Z. `robots.txt` của trang cho phép truy cập.
- **Trang 3** có "Bảng tọa độ tuyến bến cảng Container" ở hệ WGS-84 và câu "Cầu cảng số 1A tiếp nhận tàu, sà lan container có trọng tải đến 3.200DWT". Đoạn B3–B4 là mép bến 1A, nằm ở đầu tây bắc.
- **Tọa độ đề xuất: 20.802075, 106.905131.** Đây là trung bình cộng của B3 (20.802419, 106.905753) và B4 (20.801731, 106.904508). Phép tính do người rà soát thực hiện, nên `source_type=derived`.
- **Tọa độ baseline 20.797835, 106.908274** nằm trong bãi container, phía đất liền, cách đường bến B1–B2 khoảng 81 m. Điểm này không nằm trên mép bến.
- **Tọa độ 22/11 20.790485, 106.912229** nằm trong relation/17013564 "Bến cảng số 3,4,5,6". Đây là một bến cảng khác, cách điểm giữa bến 1A 1 485 m.
- **Kiểm chứng.** Các điểm B1, B1', B2, B3 và B4 hệ WGS-84 khớp góc mép bến trên ảnh vệ tinh. Cột VN-2000 trong cùng bảng rơi lên đất liền nên không dùng.
- **Hạn chế.** PDF là bản scan nên phải chép tay số liệu (xem `evidence/hict_berth_coordinates_wgs84.md`). PDF là LOCAL_ONLY. Tọa độ là của mép bến, không phải điểm cập sà lan thực tế được HICT trực tiếp xác nhận, và chưa được xác minh thực địa.

## 4. Các tuyến bị ảnh hưởng

Chi tiết nằm trong `affected_routes.csv`.

- **16 tuyến đường bộ** trong `data/processed/routes.csv`. Tất cả cần tính lại nếu áp tọa độ 22/11 vào sản xuất, vì ICD001_GATE lệch 367 m và PORT001_GATE lệch 72 m. Khoảng cách tương ứng với tọa độ 22/11 đã có sẵn trong `identity-routing-v1-2026-11-22/routes.csv` (RESEARCH_APPROVED, PENDING). **Không sửa khoảng cách bằng tay.**
- **Các tuyến có điều kiện:** ROAD_KCN005_* và ROAD_KCN006_*.
- **Tuyến đường thủy** `WATERWAY_ICD001_BERTH_PORT001_BERTH` chưa có khoảng cách. Khi tính chặng thủy, cần dùng điểm đầu cuối là bến 1A.
- PORT001_BERTH không thuộc tuyến đường bộ nào.

## 5. DATA-18C – Quyết định của chủ dự án (2026-12-10)

Bảng khóa là `coordinate_decisions.csv`, có 12 dòng. Mỗi dòng ghi: tọa độ chốt, tọa độ nguồn, phương pháp suy ra, phương pháp kiểm tra, trạng thái nguồn, trạng thái phê duyệt nghiên cứu, điều kiện sử dụng và hạn chế.

**11 node giữ tọa độ 22/11.**
- `source_status=USER_SELECTED_NO_PRIMARY_SOURCE`, `research_approval_status=RESEARCH_APPROVED`.
- KCN005 và KCN006 có thêm `condition_code`.

**PORT001_BERTH = 20.802075, 106.905131.**
- Nguồn: 700/TB-HICT ngày 15/05/2025. Đây là trung điểm đoạn B3–B4 theo WGS-84.
- `source_status=OFFICIAL_DOCUMENT_DERIVED`.
- Điểm này đại diện cho mép bến 1A. Nó **không phải** điểm cập sà lan thực tế mà HICT trực tiếp xác nhận.

### 5.1 KCN005 – `KCN005_OUTSIDE_PARK_POLYGON` (PENDING)

Kiểm tra bằng `access_check.py` trên OSM cục bộ, kết quả trong `evidence/access_check_2026-10-23.json`:
- Điểm nằm ngoài way/1257183934 "Khu Công Nghiệp Yên Phong II C" 404 m. Đó là nút giao giữa đại lộ dẫn vào KCN và ĐT.295.
- Điểm snap 11688125505 nằm trên ĐT.295 (way/180131841, primary, hai chiều). Đây cũng là điểm cuối của làn ra một chiều way/1257183911; làn vào là way/1257183912.
- 479/485 nút đường bên trong polygon đi tới được điểm snap, và cũng đến được từ điểm snap.
- Cả 2 tuyến (342 và 654 cạnh) có 0 cạnh một chiều bị đi ngược.
- Trong bán kính 500 m không có `barrier` (cổng) và không có thẻ hạn chế xe tải. Việc thiếu thẻ **không** có nghĩa là được phép.
- Không có nguồn về cổng xe hay quyền đi của xe container.

Kết luận: chỉ dùng làm điểm tham chiếu nút tiếp cận, không phải cổng. Giữ PENDING. Truck access vẫn UNVERIFIED.

### 5.2 KCN006 – `KCN006_ORIGIN_ON_ON_RAMP` (blocker cho tuyến)

- Điểm snap 8831708687 là nút thứ 2 của way/326189311. Way này là `motorway_link`, `oneway=yes`, `destination:ref=CT.03` (nhánh lên cao tốc).
- Cả 2 tuyến nghiên cứu đều xuất phát trên nhánh lên này. Chúng đi qua way/326189314 (residential), rồi nhánh xuống way/326189313 (`destination=Khu Công Nghiệp Tiên Sơn`), rồi vào "Đường KCN Tiên Sơn". Đoạn vòng này dài khoảng 310 m.
- Mọi cạnh một chiều đều được đi đúng chiều: 0 cạnh ngược trên 201 và 686 cạnh.
- Nhưng điểm xuất phát nằm giữa nhánh cao tốc là không thực tế. Đường hai chiều gần điểm 22/11 nhất là "Cầu vượt Tiên Sơn" (way/326189312, secondary, cầu layer 2, cách 7,7 m) và way/1075634569 (secondary, cách 10,9 m).
- Tọa độ **không** thay đổi.
- `ROAD_KCN006_*` có trạng thái `BLOCKED_ORIGIN_CONNECTOR` (xem `route_conditions.csv`). Bước road review phải chọn connector trên mạng đường của KCN, ví dụ loại `motorway_link` khỏi các ứng viên snap, rồi tính lại. Không được đảo chiều bất kỳ đường một chiều nào.

### 5.3 Quyền phân phối evidence (C13 LOCAL_ONLY)

**Không phân phối trong Git (LOCAL_ONLY).** Áp dụng cho `evidence/hict_700-TB-HICT_2025-05-15.pdf` và `evidence/hict_layout_map_vn.svg`.
- Lý do: hict.net.vn ghi "© Copyright 2018 – Công ty TNHH Cảng Công-ten-nơ Quốc tế Hải Phòng (HICT)" và không có giấy phép tái sử dụng. File chỉ được tác giả lưu cục bộ.
- Các thông tin sau vẫn được giữ trong `evidence_register.csv` và `manifest.json → local_only_evidence`: URL, ngày truy cập, publisher, SHA-256 và lý do.
- `.gitignore` của gói chặn đưa hai file này vào Git.
- `evidence_check.py` (C13) chấp nhận khai báo này. Khi file vắng mặt, kết quả là `LOCAL_ONLY_ABSENT`; khi file có mặt, kết quả là `LOCAL_ONLY_VERIFIED` (có kiểm hash).

**Phân phối trong Git.**
- `hict_berth_coordinates_wgs84.md/.csv`: bản chép tay các giá trị tọa độ (dữ kiện), kèm trích dẫn ngắn.
- `osm_context_2026-10-23.json`, `access_check_2026-10-23.json`: dữ liệu suy ra từ OSM, có ghi công ODbL.

**Lưu ý lịch sử Git.** Commit `0257367` (chưa push) vẫn chứa blob PDF và SVG. Nếu muốn lịch sử trên remote không chứa toàn văn, owner phải gộp lại hai commit trước khi push. Gói này không tự rewrite lịch sử.

## 6. Việc cần làm ở bước tích hợp (chưa thực hiện)

Danh sách file nằm trong `integration_plan.csv`.
1. Cập nhật `data/collection/manual_coordinates.csv` và `manual_logistics_nodes.csv`, là đầu vào của `build_nodes.py`. Không sửa tay `data/processed/`.
2. Đưa các dòng trong `source_registry.csv` và `param_catalog.csv` của gói vào registry chính. Đóng các gap `GEO_GAP_PORT001_BERTH_*`.
3. Sinh lại các file sau bằng script: `nodes_candidates.csv`, `nodes.csv`, `routes.csv`, `waterway_research.csv`.
4. Cùng TV1, sinh lại road-access manifest và cập nhật neo `tv2-pre-contract-audit`, data-contract và Source Lock (phiên bản mới).
5. Giải quyết connector KCN006 và bằng chứng cổng KCN005 trước khi đưa các tuyến đó vào road review.
6. Chạy lại test dữ liệu, Source Lock v2, Pipeline Guard, `data_contract.py --check` và `/check-data`.

## 7. Tệp trong gói

| Tệp | Nội dung |
|---|---|
| `coordinate_decisions.csv` | **Bảng khóa DATA-18C**, 12 node |
| `route_conditions.csv` | Điều kiện và blocker của tuyến KCN005/KCN006 và chặng thủy |
| `integration_plan.csv` | Danh sách file cần đổi ở bước tích hợp |
| `evidence_register.csv`, `manifest.json` | Đăng ký evidence, LOCAL_ONLY, SHA-256 của các file trong gói |
| `coordinate_comparison.csv` | Ba phiên bản tọa độ, khoảng cách, snap, kết luận rà soát |
| `node_provenance.csv` | Các trường provenance của tọa độ chốt |
| `osm_feature_checks.csv`, `affected_routes.csv` | Kết quả đối chiếu OSM, tác động lên tuyến |
| `source_registry.csv`, `param_catalog.csv` | Nguồn của các điểm HICT và PORT001_BERTH |
| `evidence/` | Bản chép tay HICT, JSON OSM. PDF và SVG là LOCAL_ONLY |
| `build_review.py`, `build_registry.py`, `build_decisions.py`, `access_check.py`, `osm_context_extract.py` | Script tái lập |
| `test_node_coordinate_review.py` | Test 1–16 |

Cách tái lập (chạy từ thư mục gốc của worktree; `access_check.py` cần môi trường road-routing có osmium):

```
python -I data/research/node-coordinate-review-v1-2026-12-10/build_review.py
python -I data/research/node-coordinate-review-v1-2026-12-10/build_registry.py
E:/DATTSM/.tools/road-routing/Scripts/python.exe -I -X utf8 -W ignore data/research/node-coordinate-review-v1-2026-12-10/access_check.py E:/BargeLink_OSM/corridor.osm.pbf data/research/node-coordinate-review-v1-2026-12-10/evidence/access_check_2026-10-23.json
python -I -X utf8 data/research/node-coordinate-review-v1-2026-12-10/build_decisions.py
python -m pytest -q data/research/node-coordinate-review-v1-2026-12-10/test_node_coordinate_review.py
```

## 6. Live-data MVP integration (main)

# TV2 coordinate candidate source used by the live-data MVP

This import uses `coordinate_decisions.csv` from `origin/docs/tv2-data18r-node-coordinates` at `d4f45922c1962b14be5aa3dc0a284d755bd42311` (the same artifact is retained in `origin/feature/tv2-data-integration`). The artifact SHA-256 is `35a0321d17cef2c372959737909d05e77c4fd283365cb042ae8f314336c8c1aa`, matching the pinned input hash in `manifest.json`.

The 12 rows are DATA-18C owner-selected research coordinates. Every row remains `verification_status=PENDING`, `field_verified=false`, and `logistics_ready=false`. `RESEARCH_APPROVED` is a research-use decision, not operational approval. No route, price, or schedule is imported from these coordinate records.

Eleven coordinates have `source_status=USER_SELECTED_NO_PRIMARY_SOURCE`. `PORT001_BERTH` is derived as the midpoint of HICT berth coordinates transcribed from notice 700/TB-HICT; it is still not a field-verified or HICT-confirmed barge mooring point. The importer preserves each record's role, source reference, derivation and verification methods, research status, conditions, and limitations in `diem_nut.tv2_provenance`.

The application labels all imported points `estimated` and inactive. The code-to-UUID mapping is deterministic for inserts; reruns upsert on the source code, preserve an existing UUID, and skip unchanged records. The importer refuses any database except a database whose name begins `bargelink_tv2_live_` on host `127.0.0.1`.

From the repository root, after provisioning an isolated PostGIS database and applying migrations, run:

```sh
DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:PORT/bargelink_tv2_live_NAME?schema=public' npm --prefix apps/backend run tv2:import-coordinates
```

The importer checks the pinned SHA-256 before parsing; it aborts rather than using a changed or truncated source artifact.
