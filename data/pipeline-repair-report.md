# Báo cáo sửa Data Pipeline — TV2 — 16/11/2026

Nhánh `feat/tv2-logistics-data`, HEAD `d7aa326`. Đầu lượt sửa working tree sạch; stash còn nguyên. Không commit/push, không chạy mạng, không sửa F4/F5 hoặc ứng dụng.

**Pipeline offline đã tái lập được; Gate nguồn dữ liệu vẫn chưa đạt.** Không tạo số liệu vận hành hoặc nâng VERIFIED.

## Ba lỗi ban đầu và nguyên nhân gốc

| Lỗi lịch sử | File không có | Vì sao lỗi |
|---|---|---|
| GeospatialTests.setUpClass | data/processed/nodes_pending.csv | Lớp test cần danh sách điểm chờ kiểm chứng để khởi tạo. Thiếu view nên các test trong lớp chưa chạy. |
| test_production_csv_nulls_ids_provenance_and_no_real_duration | data/processed/nodes_candidates.csv | Test cần 12 endpoint ứng viên để đối chiếu khóa ngoại tuyến–node. |
| test_waterway_never_fabricated | data/processed/waterway_research.csv | Test cần bảng nghiên cứu thủy, kể cả khi distance/duration/schedule chưa biết. |

CSV là sản phẩm của stage, không phải dữ liệu cần điền tay. Nhánh optimizer ignore phần lớn processed. Nhánh TV2 có các CSV từ commit d7aa326 nhưng thiếu raw, registry, evidence, code routing/checks và ba file test gốc. Chỉ mang CSV sang nhánh không đủ tái lập pipeline từ nguồn.

Nguyên nhân khác chặn tái lập: Git áp dụng `* text=auto eol=lf`, đổi CRLF trong snapshot/CSV thành LF, trong khi manifest lưu SHA-256 byte thu thập gốc. Một số HTML có CRLF và LF đồng thời; chuyển tất cả sang CRLF cũng không đúng.

Ví dụ: dòng tọa độ nhìn giống nhau trong editor, nhưng đổi ký tự kết thúc dòng làm đổi byte và hash. Cần phục hồi byte khớp hash đã lưu và ngăn Git đổi byte; không thay hash kỳ vọng.

## Đã sửa gì và vì sao

1. Khôi phục chọn lọc 48 file đang thiếu từ commit 0564f3c, không merge code TV1, không ghi đè file đã có. Bộ test gốc và acquisition manifest giữ nguyên byte từ Git.
2. Phục hồi byte của 7 geospatial snapshots và 2 CSV đầu vào; kết quả khớp SHA-256 lịch sử không đổi. Từng giá trị và schema CSV giữ nguyên. Nội dung HTML chỉ phục hồi CR tại ranh giới xuống dòng được digest xác nhận.
3. Thêm `-text` có phạm vi vào .gitattributes để bảo toàn byte. `whitespace=cr-at-eol` khai báo CRLF hợp lệ cho kiểm tra whitespace; không bỏ kiểm tra hash.
4. Thêm data/pipeline.py: kiểm hash trước, chạy stage trong workspace tạm, kiểm mọi đầu ra rồi chỉ tạo file thiếu. Nếu file hiện có khác kết quả sinh, lệnh dừng và giữ nguyên file.
5. Entry point gọi riêng waterway_audit để sinh research view mà không chạy lại routing. Hàm gốc giữ nguyên; thông số chưa biết vẫn rỗng/PENDING.
6. Thêm ba regression tests dùng đầu vào thật đã lưu: xóa/tái tạo ba view trong workspace tạm và so byte hai lần chạy; chặn evidence sai hash; chặn ghi đè CSV khác schema. Không sửa/bỏ tests gốc.

Trước/sau: thiếu nodes_candidates thì test không biết endpoint hợp lệ; nay normalize và build_nodes sinh lại view từ raw/manual evidence đã kiểm hash. Thiếu waterway_research không còn buộc tính lại 16 tuyến: chỉ audit bằng chứng cơ sở/bến, giữ giá trị chưa xác minh rỗng.

Ba CSV đã có trên nhánh TV2 nên không ghi lại. Rebuild dataset thật chỉ sinh hai báo cáo geospatial/waterway còn thiếu. Thử xóa/tái tạo ba CSV diễn ra trong workspace tạm, không xóa CSV người dùng.

## Tests trước/sau

| Kiểm tra | Kết quả |
|---|---|
| Lịch sử trên nhánh optimizer | 17 tests, 3 ERROR — FAIL |
| Nhánh TV2 trước khôi phục | Không có file test gốc; 0 tests, không coi PASS |
| Khôi phục tests và phụ thuộc | 26 tests, 1 FAIL hash evidence |
| Sau phục hồi byte evidence | 26/26 tests gốc PASS |
| Sau thêm regression tests | 29/29 PASS |
| Collection tests offline | 7/7 PASS |
| pipeline.py --check / --rebuild-missing lần lặp | PASS: 17 đầu ra; lần lặp tạo 0 file |
| normalize_locations.py --check | PASS |
| geospatial/build_nodes.py --check | PASS |
| road_routing/calculate_routes.py --check | PASS |
| Ruff format --check / kiểm lỗi cơ bản hai file Python mới | PASS |
| git diff --check | PASS |

Số tests gốc tăng từ 17 lên 26 vì lớp geospatial đã khởi tạo và chạy đầy đủ. Ba tests mới nâng tổng lên 29, không sửa test để che lỗi. Môi trường data: Python 3.13.5; chưa xác nhận Python 3.11/Linux/hosted CI. Không chạy tests các service khác trong tác vụ TV2.

## CSV và /check-data offline

| Nhóm | Kết quả | Chi tiết |
|---|---|---|
| A — schema/UTF-8/khóa | PASS | Source/catalog/gaps có khóa duy nhất; schema, thứ tự và giá trị các view khớp kết quả sinh. |
| A — checklist raw toàn dự án | FAIL | Thiếu raw/nodes.csv và raw/routes.csv, không tạo file giả. |
| B — FK/đơn vị/status/tọa độ | PASS kỹ thuật | Routes tham chiếu candidate có thật; unit khớp catalog; official→real, derived/company_web→estimated; tọa độ đúng khung, chưa xác minh cổng. |
| C — hash snapshot | PASS | 15 request trên 11 tệp khớp hash acquisition gốc; manifest không sửa. |
| C — quote/số/evidence | PASS offline | Quote khớp bằng chứng; value số có trong quote; evidence_file tồn tại. |
| C — nguồn tọa độ | FAIL | 24 dòng thiếu URL/accessed_at cho 12 điểm; giữ PENDING/không logistics_ready. |
| C — năm nguồn | WARN | Bốn dòng nguồn năm 2018/2020 không chứng minh hiện trạng. |
| D — catalog hiện có | PASS có giới hạn | 77 tham số đăng ký đều có source; chưa bao phủ mọi đầu vào vận hành. |
| D — độ phủ vận hành | CHƯA ĐỦ | Thiếu bộ giá/phí/thời gian/phân phối/lịch/capacity/CO2e; duration đường bộ và thông số đường thủy vẫn rỗng. |

PASS pipeline chứng minh tái tạo cùng dataset và phát hiện sai khác; không chứng minh đủ nguồn, đúng cổng container, quyền lưu thông hoặc tuyến sà lan đang khai thác. Gate dữ liệu vẫn chưa đạt.

## Bảo toàn và các file thay đổi

- Hash 117 file có sẵn thuộc processed/routing/apps/services không đổi, gồm routes.csv, endpoint connectivity, road.graphml, strict.graphml và access_filter.
- Graph baseline vẫn có SHA-256 `63115a4f3c41e1bd25916cc789182942b2f2443ecfeef0bf1d67372ae2787c16`.
- Mọi CSV đã có trong processed giữ nguyên byte. manual_coordinates.csv chỉ phục hồi EOL; từng ô so với HEAD giữ nguyên.
- Test gốc và acquisition manifest giống byte commit 0564f3c. locations_normalization_manifest.json không cập nhật; inventory input khớp bản lịch sử.
- Ba file đã có được sửa: .gitattributes, data/README.md, data/collection/manual_coordinates.csv (chỉ EOL).
- File mới: data/pipeline.py, data/tests/test_pipeline.py, PROJECT_MEMORY.md, báo cáo này. AGENTS.md được khôi phục và thêm quy tắc memory; hai báo cáo geospatial/waterway do script sinh.
- Danh sách 48 file khôi phục và hồ sơ hash nằm ở phụ lục. HEAD/stash không đổi; chưa commit/push.

## Việc cần làm tiếp

1. Review code/tests và bộ file khôi phục; bàn giao đủ đầu vào/evidence/scripts cùng nhánh, không chỉ mang CSV.
2. Bổ sung URL bản đồ và accessed_at cho 12 điểm, lưu quote/evidence, xác minh cổng/bến qua quy trình thủ công; không tự nâng VERIFIED.
3. Chốt tổ chức raw nodes/routes với nhóm; không coi view PENDING là raw official hoặc tạo placeholder để đóng Gate.
4. Hoàn thiện nguồn công khai cho tuyến sà lan, giá/phí, thời gian, lịch/capacity/CO2e. Policy routing cần review riêng, không thay baseline bằng experiment.

Lệnh tái lập ở data/README.md; tiến độ ở PROJECT_MEMORY.md.

## Phụ lục kiểm kê và khôi phục

### CSV row counts

| File | Rows |
|---|---:|
| `data/source_registry.csv` | 81 |
| `data/param_catalog.csv` | 77 |
| `data/data_gaps.csv` | 159 |
| `data/processed/icd_terminal_validation_queue.csv` | 4 |
| `data/processed/locations.csv` | 8 |
| `data/processed/logistics_node_details.csv` | 4 |
| `data/processed/nodes.csv` | 0 |
| `data/processed/nodes_candidates.csv` | 12 |
| `data/processed/nodes_pending.csv` | 19 |
| `data/processed/osm_coordinate_candidates.csv` | 0 |
| `data/processed/osm_lookup_queue.csv` | 12 |
| `data/processed/road_endpoint_connectivity.csv` | 10 |
| `data/processed/routes.csv` | 16 |
| `data/processed/terminal_barge_validation.csv` | 7 |
| `data/processed/waterway_research.csv` | 1 |

### Recovered bytes: unchanged historical SHA-256

| File | SHA-256 |
|---|---|
| `data/geospatial/evidence/21e64e4b036f3463.txt` | `8bf1b0813f4fb6b039752427dc2c097d0723304d4e1f92a77270a362fca4e8ee` |
| `data/geospatial/evidence/c5cceaf0450e4393.txt` | `8bf1b0813f4fb6b039752427dc2c097d0723304d4e1f92a77270a362fca4e8ee` |
| `data/geospatial/evidence/4f9371487300a871.txt` | `60271ea8c4296e135e6a5a74b9c0ebdc74e36881afabfcf2eba00cce5e157c6c` |
| `data/geospatial/evidence/bf8e02bb4ec33e79.html` | `92cb30a93a77c532116f1d3abc1dfa51abb1a6add35180e55b554647de15c33a` |
| `data/geospatial/evidence/31b7f1246ef875fc.txt` | `6284baa43d92b7c142877fbbe655a014f1213b17dfc368510b1224c2ab7e25b0` |
| `data/geospatial/evidence/26118a07d95272fe.html` | `002eb1ca314c7236b05900efc792fc84586d0f66c634b935540a51eb2f50e6e5` |
| `data/geospatial/evidence/4828ce696db5b161.html` | `4434dde71854b4b615bb680bebf3b589770021affe046a3ad7e836e82cf4934b` |
| `data/raw/kcn_bac_ninh_cu.csv` | `0843afa0238ffcb2cd102c8419c1b262ca0593c16f2e893ac75569f673f7adcb` |
| `data/collection/manual_coordinates.csv` | `aba4e668ae16fffb7eb0637fb26973d3999e79ecdff3f5d73e2a67ea47c8467f` |

Recovery recipe (zero-based LF Git blob lines, verified against unchanged digest):

- bf8e02bb4ec33e79.html: CRLF except line 633 (LF).
- 4828ce696db5b161.html: CRLF except [8,19), [87,95) (LF).
- 26118a07d95272fe.html: CRLF except [8,19), [86,94), [390,400) (LF).
- Four affected robots snapshots: CRLF.
- Raw CSV: UTF-8 BOM, CRLF record separators, preserve embedded LF.
- manual_coordinates.csv: CRLF; all parsed cells unchanged.

### 48 restored files from Git commit 0564f3c

- `AGENTS.md`
- `.claude/rules/data.md`
- `.claude/commands/check-data.md`
- `data/raw/kcn_bac_ninh_cu.csv`
- `data/collection/manual_coordinates_batch_evidence.md`
- `data/collection/manual_coordinates_evidence.md`
- `data/collection/manual_coordinates_history/2026-10-20_before_batch.csv`
- `data/collection/manual_logistics_nodes_evidence.md`
- `data/geospatial/fetch_manifest.json`
- `data/source_registry.csv`
- `data/param_catalog.csv`
- `data/data_gaps.csv`
- `data/road_routing/calculate_routes.py`
- `data/road_routing/requirements.lock.txt`
- `data/road_routing/evidence/graph_manifest.json`
- `data/road_routing/run_manifest.json`
- `data/routes_schema.md`
- `data/tests/test_geospatial.py`
- `data/tests/test_normalize_locations.py`
- `data/tests/test_road_routing.py`
- `data/validation/osm_review_template.csv`
- `data/geospatial/evidence/21e64e4b036f3463.txt`
- `data/geospatial/evidence/26118a07d95272fe.html`
- `data/geospatial/evidence/31b7f1246ef875fc.txt`
- `data/geospatial/evidence/4828ce696db5b161.html`
- `data/geospatial/evidence/4f9371487300a871.txt`
- `data/geospatial/evidence/a5cda1c34b90f275.html`
- `data/geospatial/evidence/a8f80aed4b4a95a4.html`
- `data/geospatial/evidence/b231c145c9fd7435.txt`
- `data/geospatial/evidence/bf8e02bb4ec33e79.html`
- `data/geospatial/evidence/c5cceaf0450e4393.txt`
- `data/geospatial/evidence/fd92259b6e67b8ed.txt`
- `data/road_routing/evidence/ROAD_KCN001_ICD001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN001_PORT001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN002_ICD001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN002_PORT001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN003_ICD001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN003_PORT001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN004_ICD001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN004_PORT001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN005_ICD001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN005_PORT001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN006_ICD001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN006_PORT001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN007_ICD001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN007_PORT001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN008_ICD001_GATE.json`
- `data/road_routing/evidence/ROAD_KCN008_PORT001_GATE.json`
