# ROAD-FINAL – Rà soát tuyến đường bộ và điều kiện truy cập (v1, 10/12/2026)

> **Gói nghiên cứu, không phải dữ liệu vận hành.** Không tuyến nào được xác nhận ngoài hiện trường. OSM không phải giấy phép pháp lý cho xe container. Mọi tuyến giữ `operational_status = NEEDS_VERIFICATION`, `verification_status = PENDING`, `logistics_ready = false`.

Base: `eeab7c3` (gói DATA-18C tọa độ node). Gói này chỉ đọc các dữ liệu sau, không sửa: graph, PBF, road-access-v1, identity-routing-v1, `nodes.csv`/`routes.csv` vận hành, Source Lock, neo kiểm toán TV1.

## 1. Đầu vào khóa

| Đầu vào | Giá trị |
|---|---|
| Graph | `data/road_routing/evidence/road.graphml` (ngoài Git), SHA-256 `63115a4f…7c16`, 612.279 node / 1.424.005 cạnh |
| PBF | `corridor.osm.pbf` (BBBike, OSM 2026-10-23, truy cập 2026-10-23T16:41:49Z), SHA-256 `a404a728…a565` |
| Hợp đồng | `road-access-v1-2026-11-23`: hàm `classify`, `screen_graph`, luật rẽ được dùng lại nguyên vẹn; chính sách `REMOVE_CERTAIN_OSM_PROHIBITIONS_AND_KNOWN_PBF_NODE_TURNS_ONLY` |
| Tọa độ | `node-coordinate-review-v1-2026-12-10/coordinate_decisions.csv` (12 node); snap kiểm lại khớp identity-routing |
| Phương tiện | `CONTAINER_20FT_UNKNOWN`, `CONTAINER_40FT_UNKNOWN`: chưa có thông số tải trọng, chiều cao, chiều rộng |

## 2. Nhãn và ánh xạ sang hợp đồng

Gói **không** tạo trạng thái vận hành mới. Các trường hợp đồng được sao chép nguyên giá trị:
- `osm_path_classification` ∈ {OSM_NO_RESTRICTION_FOUND, OSM_RESTRICTED, NEEDS_VERIFICATION}
- `routing_status` ∈ {CANDIDATE_FOUND, UNROUTABLE}
- `candidate_admissibility` ∈ {UNDETERMINED_RESTRICTIONS, NO_STORED_OSM_RESTRICTION_FOUND_NOT_ACCESS_APPROVAL}

Cột `review_label` là nhãn rà soát, tính bằng `pipeline-guard-v1-2026-12-06/network_check.classify`:

| Nhãn rà soát | Điều kiện | Ánh xạ hợp đồng |
|---|---|---|
| VERIFIED | **không bao giờ tự gán**; cần bằng chứng chính thức + hiện trường + duyệt của owner | — |
| UNVERIFIED | ứng viên CANDIDATE_FOUND, không còn hạn chế OSM đã lưu | NO_STORED_OSM_RESTRICTION_FOUND_NOT_ACCESS_APPROVAL |
| RESTRICTED | ứng viên còn cạnh BLOCKED hoặc UNKNOWN (giới hạn phụ thuộc xe, lượt rẽ chưa rõ) | UNDETERMINED_RESTRICTIONS / NEEDS_VERIFICATION |
| UNROUTABLE | không có đường dưới bộ lọc hợp đồng | routing_status = UNROUTABLE |
| BLOCKED_ORIGIN_CONNECTOR | nhãn nghiên cứu DATA-18C: điểm gốc snap vào giữa đường nhánh lên cao tốc | hợp đồng vẫn là CANDIDATE_FOUND; nhãn chỉ nằm trong gói nghiên cứu |

## 3. Kết quả chính

**16 tuyến** (`route_review.csv`): UNVERIFIED 7 (7 tuyến KCN→ICD trừ KCN006), RESTRICTED 7 (7 tuyến KCN→PORT trừ KCN006), BLOCKED_ORIGIN_CONNECTOR 2 (KCN006), UNROUTABLE 0, VERIFIED 0. Không tuyến gốc hay tuyến ứng viên nào đi ngược chiều cạnh một chiều (kiểm theo thứ tự node của way trong PBF).

**KCN006** (`kcn006_connector_candidates.csv`, `kcn006_trial_routes.csv`): snap gốc 8831708687 nằm trên nhánh lên cao tốc (motorway_link). Đã xét 75 node trong bán kính 400 m theo 6 tiêu chí: không chỉ có cạnh cao tốc; có cạnh mặt đất; có đường chính; trong hoặc cách polygon KCN ≤ 50 m; có lối vào và ra hợp lệ; ≥ 95 % node trong KCN tới được mà không đi qua cao tốc. Ứng viên **3328106640** (21.1201656, 105.9991253) nằm trên "Đường Trục chính KCN Tiên Sơn" (secondary, hai chiều), cách điểm khóa 101,8 m, xa hơn snap gốc (39,7 m), nên không chọn vì gần nhất. 584/586 node KCN tới được ứng viên. Tuyến thử: ICD 30,256 km (−0,549 km), PORT 116,819 km (−0,751 km). Hai profile 20ft/40ft cho cùng đường, không qua snap gốc, không đi ngược chiều. Trạng thái: **CANDIDATE, chưa xác minh hiện trường**, chưa cập nhật tuyến vận hành.

**KCN005** (`kcn005_checks.csv`): điểm khóa nằm ngoài polygon Yên Phong II-C 404 m. Trong graph, snap 11688125505 nối hai chiều với 168/172 node của KCN. Không có cạnh access=no/private, hgv=no, maxweight hay maxheight trong bán kính 1,5 km. Không có nguồn chính thức về cổng xe tải. Tuyến hợp đồng tới ICD bỏ được 13 cạnh access=no (+25 m); tuyến PORT vẫn còn 3 cạnh UNKNOWN. Giữ UNVERIFIED/RESTRICTED. Việc OSM không gắn thẻ cấm **không** chứng minh xe container được phép vào.

**KCN004** (`kcn004_checks.csv`): điểm khóa nằm trong polygon. 337/342 node KCN nối được với snap. Trong KCN có các đường service access=no (way 605359122, 805410979/458086637) nhưng không nằm trên tuyến. Tuyến gốc tới ICD đi qua "Phố Cổng Tiền" access=no (13 cạnh); tuyến hợp đồng tránh được (+18 m). Tuyến PORT còn maxheight 4,75 m, hgv ≥ 15 t và maxweight 20.

**Hạn chế** (`restrictions.csv`, phân loại A/B/C/D):

| Đoạn | Thẻ OSM | A | B | C | D | Ghi chú |
|---|---|---|---|---|---|---|
| Cầu Lạc Long / Phố Bạch Đằng (Hải Phòng) | maxweight=20 | ✓ | ✗ | ✓ | ✓ | Nằm trên cả 8 tuyến PORT. Bản tóm tắt 2017 trên logistics.gov.vn ghi Bạch Đằng chỉ cho xe tải KLCC ≤ 7,5 t và cấm xe tải trong vùng hạn chế. Đây là **rủi ro cao**, chưa có văn bản gốc còn hiệu lực năm 2026 |
| Cầu Hồ (QL38) | hgv:conditional=no @ (weight>=15) | ✓ | ✗ | ✓ | ✓ | Có lệnh cấm tạm thời ngày 11/9/2024 (bão số 3). Chưa rõ còn hiệu lực hay không |
| Hầm chui Khả Lễ (cao tốc Nội Bài – Bắc Ninh) | maxheight=4.75 | ✓ | ✗ | ✓ | ✓ | Còn phụ thuộc chiều cao xe và container |
| Phố Cổng Tiền và các đường service (Bắc Ninh) | access=no | ✓ | ✗ | ✓ | ✗ | Chỉ có trên tuyến gốc; tuyến hợp đồng đã tránh |

A = OSM khai báo · B = nguồn chính thức xác nhận · C = chưa đủ bằng chứng · D = phụ thuộc tải trọng/cấu hình xe. Không kết luận mọi xe container đều vi phạm, vì chưa có thông số xe.

## 4. Các tệp

| Mục | Tệp |
|---|---|
| A. Bảng 16 tuyến | `route_review.csv` |
| B–D. KCN006 | `kcn006_connector_candidates.csv`, `kcn006_trial_routes.csv`, `evidence/trial_routes/*.json` |
| E. KCN005 | `kcn005_checks.csv` |
| F. KCN004 | `kcn004_checks.csv` |
| G. Hạn chế | `restrictions.csv` |
| H. Tuyến thay thế | `alternative_routes.csv` (bộ lọc hợp đồng + tuyến thử KCN006) |
| I. Truy vết | `provenance.csv`, `evidence_register.csv`, `manifest.json` |
| J. Tuyến chưa xác minh | `unverified_routes.csv` (cả 16 tuyến) |
| K. Tuyến bị chặn | `blocked_routes.csv` |
| L. Danh sách thay đổi khi tích hợp | `integration_plan.csv` |
| Bằng chứng gốc | `evidence/road_final_analysis.json` (dẫn xuất từ OSM, ODbL 1.0) |
| Nguồn ngoài | `evidence/external/*.md`; trang HTML logistics.gov.vn là **LOCAL_ONLY** (bị `.gitignore`, hash ghi trong `manifest.json`) |

## 5. Tái lập

```sh
# 1) Phân tích (khoảng 6–7 phút; cần graph và PBF ngoài Git)
E:/DATTSM/.tools/road-routing/Scripts/python.exe -X utf8 -W ignore \
  data/research/road-final-review-v1-2026-12-10/road_final_review.py \
  --external-root E:/DATTSM --pbf E:/BargeLink_OSM/corridor.osm.pbf
# 2) Bảng và manifest (không cần graph)
python -X utf8 data/research/road-final-review-v1-2026-12-10/build_tables.py
# 3) Kiểm thử
python -m pytest -q data/research/road-final-review-v1-2026-12-10
python data/research/pipeline-guard-v1-2026-12-06/evidence_check.py
python data/research/source-lock-v2-2026-12-10/build_source_lock_v2.py --check
python data/research/pipeline-guard-v1-2026-12-06/guard.py --external-root E:/DATTSM
```

Script phân tích dừng ngay nếu SHA-256 của graph hoặc PBF, tọa độ hay snap lệch so với đầu vào khóa. Nó cũng dừng nếu tuyến thử dùng cạnh bị chặn hoặc đi ngược chiều.

## 6. Giới hạn

- Chưa xác minh hiện trường hay biển báo. Chưa có thông số xe, nên mọi giới hạn trọng lượng và chiều cao còn UNKNOWN.
- Connector từ cổng KCN tới đường công cộng không được mô hình hóa. Điểm khóa là điểm tham chiếu, không phải cổng.
- Nguồn Hải Phòng là bản tóm tắt năm 2017, không phải văn bản pháp lý. Nguồn Cầu Hồ chỉ là trích đoạn kết quả tìm kiếm, vì `*.bacninh.gov.vn` chặn bot và phải thu thủ công.
- Tuyến PORT kết thúc ở cổng HICT. Quy định vùng hạn chế xe tải nội đô Hải Phòng có thể buộc phải đi tuyến khác; tuyến đó chưa được tính.
