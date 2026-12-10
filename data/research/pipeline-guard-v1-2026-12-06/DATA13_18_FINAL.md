# TV2-DATA-13/18-FINAL: tài liệu nghiệm thu

- **Ngày:** 10/12/2026
- **Nhánh:** `feature/tv2-data13-18-final`, tạo từ `origin/main` `e7c6887`
- **Phạm vi:** chỉ pipeline guard, kiểm tra evidence (C13) và kiểm tra nodes/routes/road access.
- **Không sửa:** giá trị dữ liệu, Optimizer TV1, Backend TV5, Frontend, giá trị nghiên cứu DATA-19/DATA-20, BASE synthetic.

Mọi kết quả dưới đây là kết quả chạy thật ngày 10/12/2026. Bước chưa chạy được ghi rõ là NOT_VERIFIED.

## A. Pipeline Guard hiện hoạt động thế nào

Lệnh: `python data/research/pipeline-guard-v1-2026-12-06/guard.py [--external-root DIR]`

**Các lớp kiểm tra:**

| Lớp | Đối tượng | Mức nghiêm ngặt |
|---|---|---|
| A | Manifest lịch sử | Strict |
| B | `protected_data_v2.json`: 397 file trong `data/`, gồm cả builder `data/*.py` và `data/tests/*.py` | Strict |
| B-external | `road.graphml` (629 MB, nằm ngoài Git) | Thiếu file → NOT_VERIFIED |
| C | File ngoài `data/` | Chỉ báo drift, không phải cổng |

**Mã thoát:** `0` PASS · `1` FAIL · `2` NOT_VERIFIED · `3` BLOCKED.

**Công cụ mới thêm trong nhánh** (đều chỉ dùng stdlib và chỉ đọc):

| Công cụ | Chức năng |
|---|---|
| `evidence_check.py` | Máy hóa quy tắc C13: hash mọi `evidence_file` / `evidence_sha256` / `text_sidecar` / `supporting_files`, kèm quy tắc LOCAL_ONLY (mục D) |
| `network_check.py` | Kiểm B4/B9, FK, đơn vị, độ lệch tọa độ; ánh xạ road access (mục F–H) |

## B. Những lỗi đã sửa

1. **Byte evidence lệch hash khóa trên main.** Gồm 9 HTML collection, 4 HTML road-price, `hict-price-index.html` và 3 CSV/JSON collection.
   - Đã sửa bằng cherry-pick `-x` của `56f9ded`, thành commit `ea38e04`.
   - `restore_evidence.py` chỉ ghi khi SHA-256 đúng bằng hash khóa. Không sửa hash nào trong manifest.
   - `.gitattributes` có thêm `-text` để Git không chuẩn hóa lại EOL.
2. **`data/conftest.py`**: nạp facade `F5Input`. Nhờ đó 12 ERROR trong `test_road_price` và các lỗi import liên quan đã hết.
3. **C13 không có quy tắc LOCAL_ONLY có kiểm soát.**
   - Đã cập nhật `.claude/commands/check-data.md` mục 13.
   - Đã thêm `evidence_check.py` cùng 16 kiểm thử, trong đó 10 ca LOCAL_ONLY không hợp lệ.
   - C13 vẫn bật cho toàn bộ `data/`.
4. **Không có kiểm tra máy cho nodes/routes/road access.**
   - Đã thêm `network_check.py` cùng 6 kiểm thử.
   - Công cụ chỉ báo cáo, không đổi trạng thái nào.

## C. Những lỗi chưa sửa và lý do

**8 test FAIL**, cùng một nguyên nhân gốc: `verify_protected()` (đã bị khóa hash) trong builder đọc `protected_inputs.json` lịch sử.

- **Danh sách test:**
  - `test_barge_price::test_artifacts_and_old_dataset_integrity`
  - `test_capacity::test_reproduce_outputs_and_old_inputs`
  - `test_cost_model::test_reproducible_artifacts_and_protected_source_integrity`
  - `test_handling_price::test_artifacts_reproduce_without_changing_existing_files`
  - `test_handling_price::test_registries_have_same_columns_and_unique_links`
  - `test_research_routes::test_saved_artifacts_hashes_and_every_route_proof`
  - `test_road_price::test_reproduces_and_preserves_old_datasets`
  - `test_schedule_time::test_full_reproduction_and_coverage`
- **Vì sao các file khóa không thỏa được trên checkout sạch:** chúng ghim 20 đường dẫn không có trong repo:
  - 17 file `.cache/worktrees/f5-offline/...`;
  - `apps/backend/.env`;
  - 2 file `.env.example`;
  - `road.graphml`.

  Ngoài ra chúng còn ghim các file ngoài `data/` đã thay đổi hợp lệ (20 đến 39 file mỗi gói) và các snapshot `data/` trước đó.
- **Phân loại:** đường dẫn/môi trường + chính sách snapshot lỗi thời. Không phải lỗi dữ liệu.
- **Vì sao chưa sửa:** muốn sửa phải tạo `protected_inputs` v2 / "source lock v2". Đây là quyết định của TV1+TV2+owner.
  - Không skip test, không monkeypatch, không sửa hash.
  - Kết quả mong đợi giữ nguyên.

**Bảng đếm theo gói:**

| protected_inputs.json | lệch trong data/ | lệch ngoài data/ | vắng ngoài repo |
|---|---|---|---|
| barge-price | 11 | 20 | 20 |
| capacity | 33 | 22 | 20 |
| cost-model | 15 | 20 | 20 |
| identity-routing | 0 | 20 | 20 |
| road-access | 5 (HTML superseded) | 39 | 20 |
| road-price | 8 | 20 | 20 |
| schedule-time | 19 | 20 | 20 |

**Các vấn đề khác chưa xử lý:**
- **B4:** `data/processed/nodes.csv` (allowlist VERIFIED) rỗng → BLOCKED_BY_DATA. Không có node nào đã xác minh. Không lấy candidates thay vào.
- **`road.graphml` ngoài Git:** guard báo NOT_VERIFIED khi không có `--external-root`.
- **Lint cũ:** ruff báo 11 lỗi lint cũ trong `guard.py` / `build_*.py` (sắp xếp import, `dict()`). Không sửa vì ngoài phạm vi; các file mới đều qua ruff.

## D. Quy tắc LOCAL_ONLY

Khai báo nằm trong `manifest.json → local_only_evidence.files`. Hỗ trợ cả bố cục DATA-19 và DATA-20A.

**Một file LOCAL_ONLY chỉ hợp lệ khi đủ các điều kiện sau:**
1. Đường dẫn nằm trong gói.
2. Có SHA-256 (64 hex).
3. Có lý do (riêng từng file hoặc chung).
4. Có publisher.
5. Có URL https.
6. Có ngày truy cập ISO/UTC.
7. Có evidence id tồn tại trong `evidence_register.csv`, và dòng đó tham chiếu đúng path với đúng hash.
8. Path không nằm trong `inputs_sha256`.

**Kết quả:**

| Trường hợp | Trạng thái | Ghi chú |
|---|---|---|
| Evidence thường thiếu | `FAIL_MISSING` | |
| Evidence thường lệch hash | `FAIL_HASH` | |
| LOCAL_ONLY hợp lệ, file vắng | `LOCAL_ONLY_ABSENT` | Được chấp nhận nhưng **không** đếm là PASS. Tổng = `PASS_WITH_LOCAL_ONLY_NOT_VERIFIED` |
| LOCAL_ONLY hợp lệ, file có mặt | Kiểm hash | Đúng → `LOCAL_ONLY_VERIFIED`, sai → `FAIL_LOCAL_ONLY_HASH` |
| Khai báo thiếu hoặc sai | `FAIL_LOCAL_ONLY_META` | Không miễn lỗi cho file nào |
| Dòng `REAL_VERIFIED` dựa vào LOCAL_ONLY vắng | `WARN` | |

## E. Evidence verification

| Phạm vi | Kết quả `evidence_check` |
|---|---|
| main `e7c6887` | **FAIL**: `FAIL_HASH` 4, PASS 17018 (4 HTML road-price có CRLF lỗi) |
| Nhánh này | **PASS**: PASS 17022, 0 thiếu, 0 lệch hash |
| Nhánh này + gói DATA-19 (`8d3b098`) + gói DATA-20A (`05455ef`), chép chỉ đọc vào thư mục tạm | **PASS_WITH_LOCAL_ONLY_NOT_VERIFIED**: PASS 17168, LOCAL_ONLY_ABSENT 10 (DATA-19: 8, DATA-20A: 2 World Bank), 2 WARN |

Hai WARN đều thuộc `EV19B_HICT_RECEIVING_2023`: dòng này là `REAL_VERIFIED` nhưng dựa vào evidence local-only.

Kết quả guard:

| Chế độ | Lớp A | Lớp B | Mã thoát |
|---|---|---|---|
| Không có `--external-root` | PASS | NOT_VERIFIED (chỉ `road.graphml` vắng) | 2 |
| `--external-root E:/DATTSM` | PASS | PASS | 0 |

## F. Nodes/routes validation

Kết quả `network_check.py`: **BLOCKED_BY_DATA** (mã thoát 2), 0 FAIL.

- **Node:** đủ 12 id.
  - KCN001–KCN008: Quế Võ, Quế Võ II, Quế Võ III, Yên Phong, Yên Phong II, Tiên Sơn, Đại Đồng–Hoàn Sơn, Nam Sơn–Hạp Lĩnh.
  - ICD Tân Cảng Quế Võ: `ICD001_GATE`, `ICD001_BERTH`.
  - TC-HICT: `PORT001_GATE`, `PORT001_BERTH`.
  - Có node `BERTH` cho đường thủy, nhưng không có tuyến thủy nào trong `routes.csv` (không bịa thêm).
- **Tọa độ:** cả hai tập đều nằm trong khung lat 20.6–21.4, lon 105.8–107.1:
  - `nodes_candidates` (processed);
  - điểm RESEARCH_APPROVED của `identity-routing-v1`.

  Không có tọa độ giả: các tọa độ được lấy nguyên từ file đã có.
- **FK:** `routes.csv` → `nodes_candidates.csv` khớp đủ 16/16 tuyến. Theo đúng luật, B4 với `nodes.csv` rỗng là BLOCKED.
- **Đơn vị:** `distance_km` là số dương, đơn vị km.
- **Nguồn:** 12/12 dòng `nodes_candidates` không có `source_url`/`accessed_at` (USER_PROVIDED) → WARN.
- **Trạng thái:** mọi node là `PENDING`, `logistics_ready=false`. Không node nào VERIFIED.
- **Độ lệch tọa độ (m):** `data/processed` vẫn dùng tọa độ 23/10, chưa cập nhật theo quyết định 22/11 trong AGENTS.md:

  | Node | Lệch (m) |
  |---|---|
  | KCN001 | 1645 |
  | KCN002 | 92 |
  | KCN003 | 20 |
  | KCN005 | 622 |
  | KCN006 | 561 |
  | ICD001_GATE | 367 |
  | PORT001_GATE | 72 |
  | PORT001_BERTH | 915 |

  Chỉ báo cáo, không sửa tay `data/processed`.

## G. Road access

Nguồn: `road-access-v1-2026-11-23`, gồm `route_access.csv` (đường ngắn nhất thô) và `alternative_routes.csv` (ứng viên loại cạnh blocked). Mỗi file có 16 tuyến × 2 profile (20ft/40ft); hai profile cho nhãn giống nhau.

**Ánh xạ sang contract hiện hành:**

| Nhãn báo cáo | Điều kiện |
|---|---|
| VERIFIED | Không bao giờ gán, vì `operational_status=NEEDS_VERIFICATION` ở mọi dòng |
| RESTRICTED | Thô: `OSM_RESTRICTED`, hoặc `NEEDS_VERIFICATION` có cạnh blocked/unknown. Ứng viên: `UNDETERMINED_RESTRICTIONS` |
| UNVERIFIED | `OSM_NO_RESTRICTION_FOUND` / `NO_STORED_OSM_RESTRICTION_FOUND_NOT_ACCESS_APPROVAL` |
| UNROUTABLE | `routing_status=UNROUTABLE` |

Không tuyến nào có access=no được công nhận. Không nới ràng buộc. Không dùng khoảng cách đường thẳng.

## H. Các tuyến UNVERIFIED / RESTRICTED / UNROUTABLE

| Tuyến | Thô (km, phân loại) | Nhãn thô | Ứng viên (km, admissibility) | Nhãn ứng viên |
|---|---|---|---|---|
| KCN001→ICD | 14.496, NO_RESTRICTION_FOUND | UNVERIFIED | 14.496, NO_STORED… | UNVERIFIED |
| KCN002→ICD | 3.832, NO_RESTRICTION_FOUND | UNVERIFIED | 3.832, NO_STORED… | UNVERIFIED |
| KCN003→ICD | 8.618, NO_RESTRICTION_FOUND | UNVERIFIED | 8.618, NO_STORED… | UNVERIFIED |
| KCN004→ICD | 30.410, OSM_RESTRICTED (access=no) | RESTRICTED | 30.428, NO_STORED… | UNVERIFIED |
| KCN005→ICD | 34.692, OSM_RESTRICTED (access=no) | RESTRICTED | 34.717, NO_STORED… | UNVERIFIED |
| KCN006→ICD | 30.805, NO_RESTRICTION_FOUND | UNVERIFIED | 30.805, NO_STORED… | UNVERIFIED |
| KCN007→ICD | 31.319, NO_RESTRICTION_FOUND | UNVERIFIED | 31.319, NO_STORED… | UNVERIFIED |
| KCN008→ICD | 19.318, NO_RESTRICTION_FOUND | UNVERIFIED | 19.318, NO_STORED… | UNVERIFIED |
| KCN001→PORT | 108.110, OSM_RESTRICTED | RESTRICTED | 108.186, UNDETERMINED | RESTRICTED |
| KCN002→PORT | 97.446, OSM_RESTRICTED | RESTRICTED | 97.523, UNDETERMINED | RESTRICTED |
| KCN003→PORT | 102.231, OSM_RESTRICTED | RESTRICTED | 102.308, UNDETERMINED | RESTRICTED |
| KCN004→PORT | 123.849, NEEDS_VERIFICATION | RESTRICTED | 123.849, UNDETERMINED | RESTRICTED |
| KCN005→PORT | 127.913, NEEDS_VERIFICATION | RESTRICTED | 127.913, UNDETERMINED | RESTRICTED |
| KCN006→PORT | 117.569, NEEDS_VERIFICATION | RESTRICTED | 117.569, UNDETERMINED | RESTRICTED |
| KCN007→PORT | 116.555, NEEDS_VERIFICATION | RESTRICTED | 116.555, UNDETERMINED | RESTRICTED |
| KCN008→PORT | 112.721, NEEDS_VERIFICATION | RESTRICTED | 112.721, UNDETERMINED | RESTRICTED |

Ghi chú:
- ICD = `ICD001_GATE`, PORT = `PORT001_GATE`.
- Khoảng cách lấy nguyên từ file nguồn, làm tròn 3 chữ số khi trình bày.
- Hạn chế trên tuyến PORT theo `restrictions.csv`: maxweight=20, width; KCN004–008 thêm `hgv:conditional=no@(weight>=15)`; KCN004/005 thêm maxheight=4.75.

**Tổng hợp:** VERIFIED 0 · UNROUTABLE 0. Tính trên 16 tuyến:

| Nhãn | Đường thô | Ứng viên |
|---|---|---|
| RESTRICTED | 10 | 8 (mọi tuyến PORT) |
| UNVERIFIED | 6 | 8 (mọi tuyến ICD) |

## I. Kết quả test trước và sau

**data/tests + data/collection** (venv có pyproj):

| | Passed | Failed | Errors | Skipped |
|---|---|---|---|---|
| main `e7c6887` | 116 | 14 | 12 | 3 |
| Nhánh này (gồm cả thư mục pipeline-guard) | 174 | 8 | 0 | 3 |

Phần chênh lệch ở dòng "Nhánh này":
- Số passed tăng gồm: các test trước đây ERROR/FAIL nay pass, 18 test `test_guard`, 16 test `test_evidence_check`, 6 test `test_network_check`.
- 8 FAIL còn lại là danh sách ở mục C.
- Không có test nào chuyển từ PASS sang FAIL.

**Các kiểm tra khác:**

| Kiểm tra | Kết quả |
|---|---|
| `unittest discover` thư mục pipeline-guard | OK (40 test) |
| Overlay DATA-19 + DATA-20A: test của hai gói và của pipeline-guard | 113 passed, 2 skipped (lý do "not a git checkout" vì là bản export) |
| `ruff check` file mới | All checks passed |
| `git diff --check` | sạch |

Clean checkout (clone mới của commit cuối): xem báo cáo cuối.

## J. Khả năng sử dụng dữ liệu trong hệ thống

- **Dùng được cho nghiên cứu/demo** (`logistics_ready=false`):
  - tuyến ICD ứng viên (UNVERIFIED);
  - tuyến PORT ứng viên (RESTRICTED, cần kiểm hạn chế tải/khổ).
- **Không dùng được như dữ liệu vận hành:**
  - không node nào VERIFIED;
  - không tuyến nào VERIFIED;
  - `nodes.csv` rỗng.
- DATA-19/DATA-20A tương thích với guard và C13 mới. Chưa được kích hoạt trên Backend; nhánh này không thay đổi điều đó.

## K. Điều kiện còn lại để DATA-FINAL

1. TV1+TV2+owner quyết định `protected_inputs` v2 / source lock v2, để giải 8 FAIL ở mục C.
2. Lưu `road.graphml` + PBF ở kho ngoài có `SHA256SUMS`, để guard PASS trên checkout sạch.
3. Xác minh node (cổng, quyền xe container) để điền `nodes.csv`, rồi sinh lại `data/processed` bằng script theo tọa độ 22/11.
4. Bổ sung nguồn (`source_url`/`accessed_at`) cho tọa độ node.
5. Xác minh thực địa/biển báo/pháp lý cho 16 tuyến, nhất là:
   - hạn chế maxweight 20 t và `hgv:conditional` trên tuyến PORT;
   - access=no trên đường thô KCN004/005→ICD.
6. Reviewer duyệt thay đổi quy tắc C13 trong `.claude/commands/check-data.md`.
7. DATA-19: xử lý WARN `EV19B_HICT_RECEIVING_2023`, hoặc lưu bản local-only có kiểm hash.

## Update TV2-DATA-13L (10/12/2026)

Source Lock v2 (`data/research/source-lock-v2-2026-12-10/`) resolves 6 of the 8 FAIL tests in section C.

The 2 remaining tests are `test_capacity` and `test_schedule_time`. The lock check now passes for them; they still fail on the CRLF output of the CSV builders versus the LF bytes stored in Git. A decision on the CSV line-ending policy is needed, and it is tied to the DATA-19 manifest.

See the Source Lock v2 README.

## Update TV2-DATA-13E (10/12/2026)

The owner approved the LF policy for current CSVs. `schedule_time.csv_bytes` writes LF explicitly, and the schedule-time and capacity manifests (plus capacity `input_schema_audit.csv`, hash stamps only) are regenerated and declared in Source Lock v2. `eol_normalization.csv` proves that the 24 CSVs differ from the previous manifest hashes only by line endings.

`test_capacity` and `test_schedule_time` now PASS. Test set data/tests + data/collection + pipeline-guard + source-lock: 202 passed / 0 failed / 3 skipped. This is the 200 earlier tests plus 2 new EOL tests.

Still open:
- `road_access.py --check` needs its own task;
- the TV1 suites (f5 source lock v1, owner TV1).

## Update TV2-DATA-18A (10/12/2026)

`road_access.py --check` verifies its inputs through Source Lock v2, and reads the original `road.graphml` (SHA-256 `63115a4f…7c16`, matching `SHA256SUMS.external`) from `--external-root`.

Results with `--external-root E:/DATTSM` and the road-routing Python: exit 0.
- 45 artifacts, 44 of them byte-identical.
- 16/16 OD; route classifications unchanged; 0 VERIFIED.
- The manifest is kept, because TV1 anchors it; 5 input hashes are explained.

Without the graph the run exits 2 (NOT_VERIFIED).

Test set: 214 passed / 0 failed / 3 skipped. That is the 202 earlier tests plus 12 new road-access/source-lock tests.
