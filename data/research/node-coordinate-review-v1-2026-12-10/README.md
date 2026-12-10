# DATA-18R – Rà soát tọa độ 12 node logistics (2026-12-10)

Gói này **chỉ là hồ sơ rà soát**. Nó không sửa `data/processed/`, `identity-routing-v1-2026-11-22/`, road-access manifest, graph OSM hay Source Lock. Mọi đề xuất phải được owner TV1/TV2 duyệt rồi mới áp vào dữ liệu sản xuất. Sau khi áp, `verification_status` vẫn giữ `PENDING`.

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
| PORT001_BERTH | 915 m | **Thay** bằng điểm giữa đoạn B3–B4 của cầu cảng 1A, lấy từ 700/TB-HICT. Cả hai tọa độ cũ đều sai (xem mục 3). | OFFICIAL_SOURCE_DERIVED |

## 3. PORT001_BERTH và nguồn chính thức HICT

- **Nguồn.** Thông báo số 700/TB-HICT ngày 15/05/2025 của HICT, tại https://hict.net.vn/thong-bao/ThongBaoFile/c4d29be4-e36e-4da0-bbd0-73209f8cc678.pdf, truy cập 2026-12-09T20:40:33Z. `robots.txt` của trang cho phép truy cập.
- **Trang 3** có "Bảng tọa độ tuyến bến cảng Container" ở hệ WGS-84 và câu "Cầu cảng số 1A tiếp nhận tàu, sà lan container có trọng tải đến 3.200DWT". Đoạn B3–B4 là mép bến 1A, nằm ở đầu tây bắc.
- **Tọa độ đề xuất: 20.802075, 106.905131.** Đây là trung bình cộng của B3 (20.802419, 106.905753) và B4 (20.801731, 106.904508). Phép tính do người rà soát thực hiện, nên `source_type=derived`.
- **Tọa độ baseline 20.797835, 106.908274** nằm trong bãi container, phía đất liền, cách đường bến B1–B2 khoảng 81 m. Điểm này không nằm trên mép bến.
- **Tọa độ 22/11 20.790485, 106.912229** nằm trong relation/17013564 "Bến cảng số 3,4,5,6". Đây là một bến cảng khác, cách điểm giữa bến 1A 1 485 m.
- **Kiểm chứng.** Các điểm B1, B1', B2, B3 và B4 hệ WGS-84 khớp góc mép bến trên ảnh vệ tinh. Cột VN-2000 trong cùng bảng rơi lên đất liền nên không dùng.
- **Hạn chế.** PDF là bản scan nên phải chép tay số liệu (xem `evidence/hict_berth_coordinates_wgs84.md`). Tọa độ là của mép bến, chưa phải điểm neo sà lan thực tế, và chưa được xác minh thực địa.

## 4. Các tuyến bị ảnh hưởng

Chi tiết nằm trong `affected_routes.csv`.

- **16 tuyến đường bộ** trong `data/processed/routes.csv`. Tất cả cần tính lại nếu áp tọa độ 22/11 vào sản xuất, vì ICD001_GATE lệch 367 m và PORT001_GATE lệch 72 m. Khoảng cách tương ứng với tọa độ 22/11 đã có sẵn trong `identity-routing-v1-2026-11-22/routes.csv` (RESEARCH_APPROVED, PENDING). **Không sửa khoảng cách bằng tay.**
- **Các tuyến có điều kiện:** ROAD_KCN005_* và ROAD_KCN006_*.
- **Tuyến đường thủy** `WATERWAY_ICD001_BERTH_PORT001_BERTH` chưa có khoảng cách. Khi tính chặng thủy, cần dùng điểm đầu cuối là bến 1A.
- PORT001_BERTH không thuộc tuyến đường bộ nào.

## 5. Việc cần làm sau khi được duyệt (chưa thực hiện)

1. Owner duyệt từng node trong `coordinate_comparison.csv`. KCN005 và KCN006 cần quyết định riêng.
2. Đưa các dòng trong `source_registry.csv` và `param_catalog.csv` của gói này vào registry chính. Chuyển tọa độ PORT001_BERTH qua pipeline `data/geospatial/build_nodes.py`, không sửa tay file trong `data/processed/`.
3. Sinh lại các file sau bằng script: `nodes_candidates.csv`, `nodes.csv`, routes, road-access manifest. Bước này phải làm **cùng TV1**, vì `data_contract.py` đang neo byte của manifest hiện tại.
4. Đóng các gap `GEO_GAP_PORT001_BERTH_*` trong `data/data_gaps.csv` khi registry chính đã có nguồn.
5. Chạy lại Source Lock v2, test dữ liệu và `/check-data`.

## 6. Tệp trong gói

| Tệp | Nội dung |
|---|---|
| `coordinate_comparison.csv` | Ba phiên bản tọa độ, khoảng cách giữa chúng, snap, kết luận |
| `node_provenance.csv` | Các trường provenance cho tọa độ đề xuất |
| `osm_feature_checks.csv` | Tóm tắt kết quả đối chiếu OSM |
| `affected_routes.csv` | Tác động lên tuyến |
| `source_registry.csv`, `param_catalog.csv` | Nguồn cho các điểm HICT và tọa độ PORT001_BERTH đề xuất |
| `evidence/` | PDF 700/TB-HICT, bản chép tay, SVG sơ đồ HICT (truy cập 2026-12-09T20:34:16Z), JSON ngữ cảnh OSM, `SHA256SUMS` |
| `build_review.py`, `build_registry.py`, `osm_context_extract.py` | Script tái lập |
| `test_node_coordinate_review.py` | Test 1–10 |

Cách tái lập (chạy từ thư mục gốc của worktree):

```
python -I data/research/node-coordinate-review-v1-2026-12-10/build_review.py
python -I data/research/node-coordinate-review-v1-2026-12-10/build_registry.py
python -m pytest -q data/research/node-coordinate-review-v1-2026-12-10/test_node_coordinate_review.py
```
