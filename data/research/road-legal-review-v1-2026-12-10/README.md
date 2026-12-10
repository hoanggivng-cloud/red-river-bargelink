# TV2-DATA-ROAD-LEGAL – Rà soát quy định giao thông hiện hành và tính khả thi tuyến container

- Phiên bản: `road-legal-review-v1-2026-12-10` · thời điểm đối chiếu (as-of): **10/12/2026**
- Nhánh: `feature/tv2-road-legal` tách từ `6523906` (ROAD-FINAL)
- Đầu vào khóa: `road.graphml` sha256 `63115a4f…7c16`, `corridor.osm.pbf` sha256 `a404a728…a565` (OSM 2026-10-23)
- Gói này **chỉ là hồ sơ nghiên cứu**. Không sửa `routes.csv`, `nodes.csv`, `data/processed`, graph, PBF, manifest
  road-access, Source Lock, data-contract TV1, Optimizer/Backend/Frontend, DATA-19/20A, synthetic BASE.
  Không tuyến nào được nâng lên VERIFIED; mọi tuyến/candidate giữ `verification_status=PENDING`, `logistics_ready=false`.

## Kết luận ngắn

1. Cả 8 tuyến KCN → TC-HICT (PORT001_GATE) trong hợp đồng hiện tại cùng đi chuỗi: QL5 → Hồng Bàng → Hầm chui Nam Bính →
   **Phố Bạch Đằng → Cầu Lạc Long → Nguyễn Tri Phương → Hoàng Diệu → Lê Thánh Tông → Chùa Vẽ → Đình Vũ** → Tân Vũ–Lạch Huyện.
   Các đường này là **ranh giới Khu vực 1** theo Đ3.4 QĐ 11/2026/QĐ-UBND Hải Phòng. Văn bản không công bố danh sách phố
   cụ thể bị hạn chế, nên phạm vi áp dụng là `LEGAL_SCOPE_UNRESOLVED`. **Không chứng minh được tính hợp lệ cho container.**
2. Quy định 2017 (QĐ 28/2017, Bạch Đằng KLCC ≤ 7,5 t) đã **bị thay thế** bởi QĐ 18/2020; không áp dụng.
3. Lệnh cấm Cầu Hồ ≥ 15 t (9/2024) **không còn hiệu lực theo nguồn thứ cấp**: cầu thông xe lại mọi phương tiện từ 23:00
   25/01/2025 (Báo Hải Phòng). Tag OSM `hgv:conditional=no @ (weight>=15)` có thể đã lỗi thời → chỉ ghi nhận, không sửa graph.
4. Cầu Lạc Long **không** có trong danh sách cầu hạn chế tải trọng Hải Phòng của Cục Đường bộ (05/09/2025). Biển
   `maxweight=20` trên OSM chưa có nguồn chính thức (`PENDING`). Phân biệt rõ: Cầu Lạc Long ≠ đường Bạch Đằng ≠ cầu Bạch Đằng
   (cầu Bạch Đằng nối Hải Phòng–Quảng Ninh, không nằm trên tuyến nào).
5. QĐ "356" (Hải Phòng, 3/2026): **NOT_FOUND**.
6. Phương án thay thế: S1, S2 có candidate nhưng đều **RESTRICTED**; S3 **UNROUTABLE**, có chẩn đoán nguyên nhân.

## A. Nguồn pháp lý – `legal_sources.csv`

12 nguồn, mỗi dòng có số hiệu, ngày ban hành, ngày hiệu lực, hiệu lực tại 12/2026, cơ quan ban hành, tuyến đường, phạm vi
từ–đến, loại xe, khối lượng (ghi rõ cơ sở PAYLOAD/GROSS), chiều cao, khung giờ, ngoại lệ, link, trích dẫn và evidence.

| source_id | Văn bản | Hiệu lực | Hiệu lực tại 12/2026 |
|---|---|---|---|
| HP_QD11_2026 | QĐ 11/2026/QĐ-UBND Hải Phòng (ký 10/02/2026) | 23/02/2026 | IN_FORCE_STATUS_UNCONFIRMED (đã đọc toàn văn, chưa xác nhận trên CSDL chính thức) |
| HP_QD18_2020 | QĐ 18/2020/QĐ-UBND Hải Phòng | 10/08/2020 | IN_FORCE_STATUS_UNCONFIRMED (caselaw.vn "Đang có hiệu lực"; luatvietnam ẩn ngày hết hiệu lực sau đăng nhập) |
| HP_QD28_2017_SUPERSEDED | QĐ 28/2017/QĐ-UBND | 20/12/2017 | SUPERSEDED bởi QĐ 18/2020 |
| HP_LOGISTICS_GOV_2017 | Tin logistics.gov.vn tóm tắt QĐ 28/2017 | – | SUPERSEDED |
| BN_CAU_HO_2024_BAN | Thông báo cấm Cầu Hồ ≥15 t (11/9/2024) | 11/9/2024 | NOT_IN_FORCE_SECONDARY_SOURCE |
| BN_CAU_HO_2025_REOPEN | Báo Hải Phòng 27/01/2025: thông xe lại | 23:00 25/01/2025 | IN_FORCE_STATUS_UNCONFIRMED |
| VN_TT12_2025_TT19_2026 | TT 12/2025/TT-BXD, sửa bởi TT 19/2026 (văn bản hợp nhất) | 01/07/2025; TT19 01/07/2026 | IN_FORCE_TEXT_RETRIEVED |
| VN_DRVN_HP_BRIDGES_2025 | Cục Đường bộ: danh sách cầu hạn chế tải trọng Hải Phòng | 05/09/2025 | IN_FORCE_STATUS_UNCONFIRMED |
| HP_PORTAL_2026_03_CAM_GIANG | Phụ lục cổng TTĐT HP 3/2026 (xã Cẩm Giang) | – | OUT_OF_ROUTE_SCOPE |
| HP_QD356_2026 | "QĐ 356" theo yêu cầu | – | NOT_FOUND |
| HP_QD428_2026 | QĐ 428/QĐ-UBND (30/01/2026) danh mục văn bản hết hiệu lực năm 2025 | – | NOT_RETRIEVED (cần đăng nhập) |
| VN_DRVN_2026_UPDATES | Cập nhật tải trọng/khổ giới hạn 2026 (HP 02/03, BN 20/03) | – | NOT_RETRIEVED (tệp đính kèm) |

## B. Hiệu lực – `legal_validity.csv`

Quy tắc: không mặc định văn bản 2017 còn hiệu lực; không mặc định lệnh cấm tạm thời 2024 còn áp dụng. Chỉ văn bản ở trạng thái
`IN_FORCE_*` mới được gắn vào cạnh, và vẫn ở `PENDING` cho đến khi có xác nhận chính thức.

## C. Ánh xạ cạnh OSM – `edge_legal_mapping.csv` (2.316 dòng)

Cột theo yêu cầu: `route_id, edge_id, road_name, restriction_type, restriction_value, effective_date, source_ref,
verification_status` (+ `path, legal_name, area, in_area, oneway, direction_legal, mapping`).

- Ghép tên theo chuẩn hóa NFC + casefold, **đồng thời** trung điểm cạnh phải nằm trong khung địa lý của văn bản
  (AREA_HP_CORE, AREA_HD_CORE, AREA_CAU_HO, AREA_KHA_LE). Cạnh trùng tên nhưng ngoài khung → `NAME_MATCH_OUTSIDE_SCOPE`,
  `NOT_APPLIED` (ví dụ đoạn Lê Thánh Tông ngoài khung trên tuyến KCN001–003).
- `CENTRAL_AREA_BOUNDARY_ROAD` → `LEGAL_SCOPE_UNRESOLVED` (QĐ 11/2026 Đ3.4 + Đ6.1a).
- Bạch Đằng KLCC ≤ 7,5 t (2017) → `NOT_APPLIED_SUPERSEDED_TRANSITION_UNVERIFIED`.
- `maxweight`/`maxheight` OSM → `OSM_TAG_ONLY_NO_OFFICIAL_SOURCE` / `PENDING`.
- `hgv:conditional` Cầu Hồ → `OSM_TAG_CONTRADICTED_BY_LATER_NOTICE` / `OSM_TAG_LIKELY_OUTDATED_PENDING`.
- **Không** chuyển thông tin pháp lý thành tag OSM; graph và PBF không đổi.

## D. Yêu cầu thông số xe – `vehicle_profile_requirements.csv`, `vehicle_scenarios.csv`

- MISSING: loại đầu kéo, loại sơ mi rơ moóc, khối lượng bản thân (đầu kéo, rơ moóc, vỏ container), khối lượng hàng,
  khối lượng toàn bộ thực tế, số trục, khoảng cách chốt kéo, thời điểm qua cạnh.
- Chỉ có **giới hạn pháp lý** (TT 12/2025 sửa bởi TT 19/2026): tổ hợp đầu kéo + sơ mi rơ moóc 3 trục ≤ 26 t, 4 trục ≤ 34 t,
  5 trục ≤ 38/42 t, ≥ 6 trục ≤ 40/42/44/48 t (theo khoảng cách chốt kéo); trục đơn ≤ 10 t; chiều cao xếp container ≤ 4,35 m.
- Định nghĩa được tách rõ: **KLCC** (khối lượng hàng chuyên chở theo giấy kiểm định, Đ3.8 QĐ 11/2026) ≠ **khối lượng
  toàn bộ** (gồm cả container, Đ3.1 TT 12/2025) ≠ **tải trọng trục** (Đ3.2). Biển `maxweight` OSM được hiểu là khối lượng
  toàn bộ. Không đem KLCC so với maxweight.
- Kịch bản ở mức tối đa pháp lý (48/38/26 t; 4,35 m), ghi rõ giả định: VƯỢT `maxweight=20` (Cầu Lạc Long) và
  `weight>=15` (Cầu Hồ); LỌT `maxheight=4,75` (Khả Lễ). Với xe nhẹ hơn (ví dụ container rỗng) kết quả UNDECIDED vì thiếu
  khối lượng bản thân. Kịch bản **không** dùng để kết luận tuyến hợp lệ.

## E. 8 tuyến TC-HICT – `hict_routes.csv`

| Tuyến | km | Nhãn ROAD-FINAL | Lạc Long/Bạch Đằng/NTP (m) | Cầu Hồ (m) | Khả Lễ (m) | Pháp lý |
|---|---|---|---|---|---|---|
| KCN001 | 108,186 | RESTRICTED | 2.284 | 0 | 0 | NOT_DEMONSTRATED |
| KCN002 | 97,523 | RESTRICTED | 2.284 | 0 | 0 | NOT_DEMONSTRATED |
| KCN003 | 102,308 | RESTRICTED | 2.284 | 0 | 0 | NOT_DEMONSTRATED |
| KCN004 | 123,849 | RESTRICTED | 2.284 | 802 | 548 | NOT_DEMONSTRATED |
| KCN005 | 127,913 | RESTRICTED | 2.284 | 802 | 548 | NOT_DEMONSTRATED |
| KCN006 | 117,569 | BLOCKED_ORIGIN_CONNECTOR | 2.284 | 802 | 0 | NOT_DEMONSTRATED |
| KCN007 | 116,555 | RESTRICTED | 2.284 | 0 | 0 | NOT_DEMONSTRATED |
| KCN008 | 112,721 | RESTRICTED | 2.284 | 802 | 0 | NOT_DEMONSTRATED |

Tuyến KCN004–008 còn qua trung tâm Hải Dương cũ (Khu vực 2 của QĐ 11/2026 chỉ áp dụng cho các phố có tên trong Đ3.4;
không phát hiện tên đó trong khung AREA_HD_CORE trên tuyến hợp đồng).

## F. Phương án thay thế – `hict_alternatives.csv`, `evidence/s3_diagnosis.json`

Dùng graph khóa, bộ lọc hợp đồng (BLOCKED gồm `access=no`, `hgv=no`…, cấm rẽ, `oneway`) **cộng thêm** loại trừ tên đường,
không dùng khoảng cách đường thẳng; tìm đường có tôn trọng quan hệ cấm rẽ; mọi candidate kiểm tra 0 cạnh ngược chiều,
0 cạnh BLOCKED.

- **S1** (tránh Cầu Lạc Long/Bạch Đằng/Nguyễn Tri Phương): tìm được cho 8 KCN + connector KCN006, +0,4–1,1 km.
  Tuyến KCN001–005, 008 đi qua **Ngõ 121 / Ngõ 132 Vạn Mỹ** (ngõ dân cư) → cờ `suitability_flags`, nhãn RESTRICTED; vẫn
  dùng Lê Thánh Tông/Chùa Vẽ/Đình Vũ (ranh giới Khu vực 1).
- **S2** (tránh mọi đường ranh giới Khu vực 1/2): tìm được, +1,4–5,7 km, đi cao tốc Hà Nội–Hải Phòng → cầu Lạch Tray →
  Tân Vũ–Lạch Huyện. Có `maxheight=4,5` ×2 và `4,75` ×2–5 chưa có nguồn chính thức → RESTRICTED.
- **S3** (S2 + loại mọi cạnh UNKNOWN): **UNROUTABLE** toàn bộ. Chẩn đoán (BFS ngược, bỏ qua cấm rẽ = tập trên của S3):
  chỉ loại UNKNOWN hoặc chỉ loại tên S2 thì mọi KCN vẫn tới được cổng; kết hợp thì chỉ còn 1.321 nút quanh cổng. Lát cắt
  gồm 138 cạnh: `access=permit` nội bộ cảng (98), Đường Đình Vũ (ranh giới Khu vực 1, 38) và 2 cạnh `maxheight=4.5` trên
  cao tốc/cầu Lạch Tray. Muốn có tuyến S3 cần xác minh tĩnh không cầu Lạch Tray hoặc phạm vi hạn chế Đình Vũ.
- Không thay `routes.csv`; mọi candidate là `CANDIDATE`, `PENDING`, `logistics_ready=false`.

## G. KCN004/005/006 – `kcn_checks.csv`

- KCN004: giữ bằng chứng tuyến hợp đồng tránh 13 cạnh `access=no` (Phố Cổng Tiền) – UNVERIFIED, không tự VERIFIED.
- KCN005: chưa có nguồn cổng/quyền xe container (bacninh.gov.vn chặn bot, chỉ thu thủ công) – UNVERIFIED.
- KCN006: thử connector nghiên cứu OSM 3328106640 cho tuyến ICD (30,256 km, không có tên pháp lý) và PORT (116,819 km, qua
  Cầu Hồ và ranh giới Khu vực 1). Dữ liệu vận hành giữ `BLOCKED_ORIGIN_CONNECTOR`; không sửa tọa độ, tuyến khóa.

## H. Hạn chế và điều kiện – `restrictions_conditions.csv`, `time_windows.csv`

Khung giờ QĐ 11/2026 (ICT → UTC): 06:00–08:00 (23:00–01:00), 11:30–12:30 (04:30–05:30), 16:30–18:30 (09:30–11:30),
22:00–06:00 (15:00–23:00). Áp cho xe chở hàng trên đường đô thị có biển hạn chế; chưa xác định phố nào →
`UNRESOLVED_WHICH_STREETS`; thời điểm qua cạnh của xe MISSING → không đánh giá được theo giờ.

## I. Bằng chứng và truy vết – `provenance.csv`, `evidence_register.csv`, `manifest.json`

- `evidence/external/legal_excerpts.md`: trích dẫn ngắn nguyên văn (trong repo).
- 6 bản lưu toàn trang (Firecrawl markdown) là **LOCAL_ONLY** theo C13: khai báo trong `manifest.json →
  local_only_evidence.files` (sha256, evidence_id, URL https, accessed_at, publisher, lý do), có dòng tương ứng trong
  `evidence_register.csv`, không nằm trong `inputs_sha256`, bị `.gitignore`.
- `evidence/road_legal_analysis.json`, `evidence/s3_diagnosis.json`: dẫn xuất từ OSM (ODbL 1.0), `estimated`.
- phapluat.gov.vn trả 403 cho truy cập tự động → không thu; *.bacninh.gov.vn không crawl.

## J. Nguồn chưa xác minh – `unverified_sources.csv`

QĐ 11/2026 (cần bản công báo), QĐ 18/2020 (tình trạng hiệu lực), Cầu Hồ 2025 (cần thông báo gốc Ban QLDA 3/Cục Đường bộ),
danh sách cầu DRVN (bản cập nhật 2026), QĐ 356 (không tìm thấy), QĐ 428/2026 (cần đăng nhập), tệp đính kèm DRVN 2026.

## K. Kiểm thử – `test_road_legal_review.py`

Test 1–14 theo yêu cầu (16 tuyến, cạnh, chiều, loại xe, khối lượng, chiều cao, thời gian, nguồn, phương án, C13, Source
Lock v2, Guard, hồi quy, `git diff --check`) + kiểm thử âm: áp văn bản hết hiệu lực, sai đoạn, nhầm KLCC với khối lượng toàn
bộ, dùng cạnh cấm, tự nâng VERIFIED; và kiểm tra chẩn đoán S3/cờ ngõ. Kết quả chạy thật ghi ở báo cáo bàn giao.

## L. Bàn giao tích hợp – `integration_handoff.csv`

Không thay đổi `routes.csv`/`data/processed`. Cần: thông số xe (MISSING), quyết định chủ sở hữu về lựa chọn tuyến HICT sau
khi xác nhận phạm vi pháp lý, kiểm tra hiện trường Cầu Hồ trước khi báo OSM, thêm vào `data/source_registry.csv` chỉ sau khi
được duyệt, giữ KCN006 `BLOCKED_ORIGIN_CONNECTOR`.

## Từ vựng trạng thái

Nhãn tuyến: `UNVERIFIED`, `RESTRICTED`, `BLOCKED_ORIGIN_CONNECTOR`, `UNROUTABLE` (không bao giờ `VERIFIED` trong gói này).
Hiệu lực: `IN_FORCE_TEXT_RETRIEVED`, `IN_FORCE_STATUS_UNCONFIRMED`, `SUPERSEDED`, `NOT_IN_FORCE_SECONDARY_SOURCE`,
`NOT_FOUND`, `NOT_RETRIEVED`, `OUT_OF_ROUTE_SCOPE`.

## Tái lập

```
# phân tích (≈10 phút, chỉ đọc graph/PBF khóa)
python -X utf8 road_legal_review.py --external-root E:/DATTSM --pbf E:/BargeLink_OSM/corridor.osm.pbf
python -X utf8 diagnose_s3.py --external-root E:/DATTSM --pbf E:/BargeLink_OSM/corridor.osm.pbf
python -X utf8 build_tables.py
pytest -p no:cacheprovider data/research/road-legal-review-v1-2026-12-10
```

Hạn chế: khung địa lý là hình chữ nhật xấp xỉ; ghép tên dựa trên tag `name` OSM; OSM không phải xác minh pháp lý hay hiện
trường; trích dẫn từ CSDL thương mại (thuvienphapluat, luatvietnam) và báo chí là nguồn thứ cấp.
