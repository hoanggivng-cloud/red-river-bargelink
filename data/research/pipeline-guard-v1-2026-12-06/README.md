# pipeline-guard-v1-2026-12-06 (DATA-13; cập nhật TV2-DATA-18, 08/12/2026)

Tách kiểm tra bảo vệ của pipeline thành ba lớp, không sửa `export_base.py` (đã khóa hash trong manifest BASE) và không sửa `protected_inputs.json` lịch sử.

| Lớp | Nội dung | Mức |
|---|---|---|
| A | Manifest lịch sử TV1/sign-off + `provenance-recovery` `package_sha256` | Nghiêm ngặt. Riêng `acquisition.json` chấp nhận dựng lại LF→CRLF nếu hash khớp giá trị đã khóa (`.gitattributes` lồng nhau đã bị khóa và ép `eol=lf`). |
| B | `protected_data_v2.json`: 397 file `data/` | Nghiêm ngặt. Chỉ khác bản lịch sử ở 5 mục `supersedes`. Thiếu file ⇒ FAIL (`MISSING`), khác hash ⇒ FAIL. |
| B-external | Mục đã khóa nhưng **không** nằm trong Git (`road.graphml`, 629 MB) | Có file + đúng hash ⇒ PASS; có file sai hash ⇒ FAIL; **không có file ⇒ `NOT_VERIFIED`** (không bao giờ PASS, không bị bỏ qua). |
| C | Các file ngoài `data/` trong `protected_inputs.json` | Chỉ báo drift, không FAIL. Mục trỏ vào `.cache/worktrees/...` được tách riêng là "không áp dụng trên checkout sạch". |

## Chạy

```
python data/research/pipeline-guard-v1-2026-12-06/guard.py [--external-root DIR] [--json FILE]
```

Mã thoát: `0` PASS · `1` FAIL · `2` NOT_VERIFIED (thiếu artifact ngoài Git, chưa phát hiện sai lệch) · `3` BLOCKED (xem F5Input bên dưới).
`--external-root DIR` hoặc biến môi trường `BARGELINK_EXTERNAL_DATA_ROOT`: thư mục bố trí như repo root, dùng để tìm `data/road_routing/evidence/road.graphml`; file vẫn bị kiểm hash.
Báo cáo chỉ dùng thư viện chuẩn Python; không dùng đường dẫn tuyệt đối, mạng hay `.cache/worktrees`.

`build_manifest_v2.py --check` sinh lại `protected_data_v2.json` từ bản lịch sử + zip phục hồi (tái lập được; không cập nhật hash hàng loạt).
`build_app_snapshot.py` ghi ảnh chụp **tại một HEAD** (`git_head` trong file) nên chỉ mang tính tham chiếu, không tái lập ở HEAD khác; lớp C không dùng nó làm cổng.

Kiểm thử: `python -m unittest discover -s data/research/pipeline-guard-v1-2026-12-06 -p test_guard.py` (mini-repo tổng hợp: phát hiện sửa/thiếu, NOT_VERIFIED, reconstruct chỉ khi đúng hash, không phụ thuộc ngoài stdlib).

## Khôi phục byte evidence (`restore_evidence.py`)

Content-addressed, fail-closed: chỉ ghi file khi có nguồn ứng viên có `sha256` **đúng bằng** giá trị đã khóa trong `protected_data_v2.json`; không chuẩn hóa EOL để đoán byte, không sửa manifest/expected SHA. Nguồn: (1) `provenance-recovery/recovered_originals.zip` (đã bị khóa bởi lớp A), (2) `--source-dir DIR` (bản lưu trữ khác, vẫn kiểm hash), (3) với 3 file collection CSV/JSON: dựng LF→CRLF từ chính bytes đang theo dõi, chỉ nhận khi đúng hash. Mặc định là dry-run; `--apply` bắt buộc `--backup-dir` rỗng và sao lưu bytes hiện tại + `restore_manifest.json` trước khi ghi. Không có nguồn đúng hash ⇒ `BLOCKED_EVIDENCE_ORIGINAL_MISSING`, file giữ nguyên.

**Trạng thái trên main:** PR này chỉ thêm công cụ; chưa khôi phục byte nào. Trên main, 14 file HTML (5 HTML superseded + 9 HTML collection) vẫn lệch hash khóa nên lớp B báo FAIL, và 3 file collection CSV/JSON vẫn được guard xác minh nhờ dựng lại LF→CRLF.

**Việc khôi phục evidence thuộc PR-1b, đang chờ nhóm phê duyệt** (chưa merge, chưa được xác nhận là đã xác minh thực tế): PR-1b dự kiến áp dụng công cụ cho 14 file HTML và 3 file CSV/JSON, kèm thêm `-text` cho 3 file CSV/JSON trong `.gitattributes` gốc để Git không chuẩn hóa lại. 5 HTML superseded là byte được tái dựng, không có provenance độc lập.

`acquisition.json` **không** sửa được bằng Git (`.gitattributes` lồng nhau bị khóa ở `package_sha256`); lớp A đọc nó qua dựng lại LF→CRLF có kiểm hash.

## Phụ thuộc và artifact ngoài Git

- `road.graphml` (SHA-256 `63115a4f…7c16`, 629 MB) không được và không nên đưa vào Git. Đầu vào truy vết được: `corridor.osm.pbf` (42 MB, SHA-256 `a404a728…1bee`, ghi trong `graph_manifest.json`) + `data/road_routing/requirements.lock.txt` + `calculate_routes.py`. **Đề xuất (chờ quyết định)**: lưu PBF + GraphML ở kho ngoài (GitHub Release asset hoặc bucket riêng) kèm `SHA256SUMS`; guard xác minh qua `--external-root`; sinh lại từ PBF chỉ dùng khi bằng chứng tái tạo đúng hash (chưa kiểm chứng; không dùng Haversine hay graph thay thế).
- `--export-check` và các suite `data/research/**/tests` cần facade `bargelink_optimizer.f5_models.F5Input` của TV1-06J **trong repo** (`services/optimizer/src`). Chưa merge ⇒ `BLOCKED_BY_TV1_MERGE` (mã 3), không rơi về worktree của người tạo. `data/data_contract.py` bị khóa hash nên không sửa; `guard.ensure_f5input` nạp facade trước khi import. `data/conftest.py` (nạp facade cho pytest) bị loại khỏi PR này và sẽ được review riêng sau khi TV1 merge.
- Các khóa lịch sử vẫn ghim 25 file `.cache/worktrees/f5-offline/...` (kể cả 13 file trong `f5_source_lock.json` v1) và `apps/backend/.env` (file bí mật, bị `.gitignore`). Chúng không thể thỏa trên checkout sạch; cần "source lock v2"/`protected_inputs` v2 do TV1+TV2+owner quyết định. Không có "source lock v2" 11 hash nào trên main.

## Trạng thái nhánh `feature/tv2-data13-18-final` (TV2-DATA-13/18-FINAL, 10/12/2026)

Nhánh này cherry-pick `56f9ded` (commit `ea38e04`). Vì vậy, khác với mục "Trạng thái trên main" ở trên:
- 14 HTML và 3 CSV/JSON collection đã được khôi phục đúng hash khóa;
- `data/conftest.py` có mặt.

Chi tiết nghiệm thu: [DATA13_18_FINAL.md](DATA13_18_FINAL.md).

## Kiểm tra C13 evidence (`evidence_check.py`)

`python data/research/pipeline-guard-v1-2026-12-06/evidence_check.py [--root DIR] [--json FILE]`. Chỉ dùng stdlib và chỉ đọc. Mã thoát: `1` khi có FAIL, `0` trong các trường hợp còn lại.

Phạm vi: mọi `data/**/*.csv` có cột `evidence_file`.
- Với `evidence_register.csv`: kiểm `evidence_sha256`, `text_sidecar_sha256` và `supporting_files` (dạng `path#sha`).
- Với CSV khác: kiểm `evidence_sha256` hoặc `sha256`, khi dòng chỉ tham chiếu một file.

Evidence thường thiếu hoặc lệch hash → `FAIL`.

LOCAL_ONLY chỉ được chấp nhận khi khai báo trong `manifest.json → local_only_evidence.files` đủ các điều kiện sau:
- đường dẫn nằm trong gói;
- có SHA-256 (64 hex);
- có lý do, publisher, URL https và ngày truy cập ISO (lấy từ khai báo hoặc từ dòng register);
- có evidence id tồn tại trong register, và dòng đó tham chiếu đúng path với đúng hash;
- path không nằm trong `inputs_sha256`.

Kết quả với LOCAL_ONLY:
- File vắng → `LOCAL_ONLY_ABSENT`: được chấp nhận nhưng **không** tính PASS. Kết quả tổng là `PASS_WITH_LOCAL_ONLY_NOT_VERIFIED`.
- File có mặt → kiểm hash.
- Khai báo sai → `FAIL_LOCAL_ONLY_META` / `FAIL_LOCAL_ONLY_HASH`, và không miễn lỗi cho file nào.
- Dòng `REAL_VERIFIED` dựa vào LOCAL_ONLY vắng → `WARN`.

Kiểm thử: `python -m unittest discover -s data/research/pipeline-guard-v1-2026-12-06 -p test_evidence_check.py`. Có 16 ca, gồm 10 ca LOCAL_ONLY không hợp lệ.

## Kiểm tra nodes/routes và truy cập đường bộ (`network_check.py`)

`python data/research/pipeline-guard-v1-2026-12-06/network_check.py [--root DIR] [--json FILE]`. Chỉ đọc, không tính tuyến và không điền tọa độ. Mã thoát: `0` PASS · `1` FAIL · `2` BLOCKED_BY_DATA.

Nội dung kiểm:
- B4 theo `data/processed/nodes.csv`: allowlist VERIFIED rỗng → BLOCKED_BY_DATA, không thay bằng candidates;
- FK `routes.csv` → `nodes_candidates.csv`;
- 12 node id;
- khung tọa độ;
- độ lệch tọa độ giữa processed và `identity-routing-v1` (chỉ báo cáo);
- đơn vị km.

Nhãn truy cập ánh xạ từ contract `road-access-v1-2026-11-23`:
- **VERIFIED**: không bao giờ gán, vì `operational_status` luôn là `NEEDS_VERIFICATION`.
- **RESTRICTED**: `OSM_RESTRICTED`, `NEEDS_VERIFICATION` với các cạnh blocked/unknown, hoặc `UNDETERMINED_RESTRICTIONS`.
- **UNVERIFIED**: `OSM_NO_RESTRICTION_FOUND` / `NO_STORED_OSM_RESTRICTION_FOUND_NOT_ACCESS_APPROVAL`.
- **UNROUTABLE**: `routing_status=UNROUTABLE`.

Kiểm thử: `python -m unittest discover -s data/research/pipeline-guard-v1-2026-12-06 -p test_network_check.py`. Có 6 ca dùng mini-repo tổng hợp.

## Source Lock v2 (TV2-DATA-13L, 10/12/2026)

Layer B now uses `data/research/source-lock-v2-2026-12-10/source_lock_v2.json`:
- it may differ from `protected_data_v2.json` only at the rows declared in `supersedes.csv`;
- the 7 historical `protected_inputs.json` snapshots are verified through `data/source_lock.py`.

Layer C never reads `.env`. `--external-root` is repeatable.

`protected_data_v2.json` and the historical snapshots are kept for traceability. Details are in the package README.
