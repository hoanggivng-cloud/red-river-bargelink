# TV2 DATA-INTEGRATION — bàn giao kỹ thuật

Ngày kiểm tra: 10/12/2026. Verdict: **DATA_INTEGRATION_READY_WITH_CONDITIONS**.
Đây là kết quả tích hợp nghiên cứu; không xác nhận khả thi vận hành, không kích hoạt dữ liệu, không phải E2E HTTP v2.

## 1. Phạm vi Git và phần đã có

Tiếp tục worktree `.cache/worktrees/tv2-data-integration`, nhánh `feature/tv2-data-integration`, HEAD ban đầu `5d2ec3eabfbf491969e6c8ec2a1e47c3dfc6b841`. Commit triển khai CLOSE: `f5969c49041b4cdb0f7235f7a25b45eaddba63f2`.
Không tạo nhánh/worktree trùng, không merge lại sáu gói. HEAD đã chứa `origin/main` lưu tại máy `b35907d612c7fe80f6981cc167d2a1f3ae245847` và toàn bộ sáu commit nguồn dưới đây; kiểm bằng `git merge-base --is-ancestor`.
`git ls-remote origin refs/heads/main` không kết nối được GitHub qua proxy trên máy, vì vậy **độ mới của remote là NOT_VERIFIED**. Không suy ra thông tin mới nhất trên GitHub từ cache.

| Gói | Nhánh nguồn | HEAD nguồn đã kiểm | Merge đã có |
|---|---|---|---|
| DATA-13/18 | feature/tv2-data13-18-final | 8b319a4 | bbfc793 |
| DATA-18P | docs/tv2-data18-clean-coordinate-review | eeab7c3 | b497292 |
| ROAD-FINAL | feature/tv2-road-final | 6523906 | 082e5a5 |
| ROAD-LEGAL | feature/tv2-road-legal | c99c788 | 329a00b |
| DATA-19 | feature/tv2-data19-clean-handoff | 8d3b098 | bb49149 |
| DATA-20A | feature/tv2-data20a-clean-handoff | 98435a6 | 5d2ec3e |

Các merge có sẵn là commit hai cha, giữ provenance của nhánh nguồn. Không có conflict/merge mới trong lượt hoàn thiện này; không đánh giá lại cách giải conflict của các lượt trước.
Không tích hợp lại nhánh DATA-19A thô hay DATA-18R thô: dùng các nhánh clean handoff đã chọn ở trên.

Phần bổ sung: audit/probe đọc-chỉ, kiểm thử compatibility, comparator và hồ sơ bàn giao. Không sửa `apps/`, `services/`, BASE, dữ liệu processed, registry/catalog, Source Lock lịch sử hoặc nhãn phê duyệt. Trong bước CLOSE chỉ sửa guard test DATA-18P và đúng checksum của test đó trong manifest gói; mọi checksum dữ liệu/evidence giữ nguyên. Không sửa worktree TV1/TV5 hay nhánh nguồn hoàn thành.

## 2. Kết quả kiểm tra và bằng chứng

Bằng chứng máy đọc được:

- [Audit liên gói](TV2_DATA_INTEGRATION_AUDIT.json): nguồn commit đầy đủ, ancestry, Source Lock, C13, network, hash external và app drift.
- [BASE bằng optimizer trong integration](tv2-base-v1-regression.json).
- [BASE bằng thư viện TV1 HTTP v2](tv2-base-tv1-v2-regression.json).
- [Compatibility theo trường](tv2-integration-compatibility.csv).
- [Kết quả lệnh kiểm tra](TV2_DATA_INTEGRATION_TEST_RESULTS.json): tách PASS/FAIL/SKIP/BLOCKED, không tổng hợp thành PASS chung.

| Kiểm tra thực chạy | Kết quả | Phạm vi / giới hạn |
|---|---|---|
| Ancestry sáu gói và base main | PASS | Không merge trùng |
| `git diff b35907d HEAD -- apps services` | PASS, rỗng | Không có code TV1/TV5 mới do sáu merge TV2 |
| Source Lock v2 builder `--check` | PASS | Khóa và SHA256SUMS tái lập, không cập nhật hash |
| Pipeline Guard + graph external | PASS | A/B và bảy protected snapshots; app drift là INFORMATIONAL |
| Pipeline offline `--check` | PASS | 17 outputs tái lập, tạo 0 file; giữ baseline routing |
| C13 evidence | PASS_WITH_LOCAL_ONLY_NOT_VERIFIED | 17317 tham chiếu PASS; 27 LOCAL_ONLY_ABSENT; không cộng 27 vào PASS |
| Network / B4 vận hành | BLOCKED_BY_DATA | `nodes.csv` allowlist VERIFIED rỗng trong khi có 16 routes; không thay bằng candidates |
| DATA-19 builder `--check` | PASS | 35 dòng; không có thời lượng REAL_VERIFIED |
| DATA-20A builder `--check` | PASS | 38 dòng; còn local-only và approvals pending |
| Bộ test TV2 sau commit CLOSE | 386 PASS / 0 FAIL / 4 SKIP | 58,57 s; tăng tám mutation tests, không cộng trùng các suite khác |
| Ba test từng FAIL, sau commit | PASS, 3 test | 0,49 s; test docs-clean giữ nguyên byte |
| Guard mutation regression | PASS, 8 test | Bắt dữ liệu sửa/xóa/thêm/staged/committed và code ứng dụng riêng; thiếu ref không được skip |
| Schema compatibility bổ sung | PASS, 10 test | BASE hợp lệ; chặn candidate label, thiếu provenance bắt buộc, null, số lẻ emission, timestamp sai kiểu, Mode B/factor thêm vào schema |
| Road Access `--check` | PASS về tái lập, nguồn UNRESOLVED | 45 artifact, 32 đường gốc, 16 OD, 0 tuyến VERIFIED; manifest ghi nhận BUILD_CODE_DRIFT, không bị ghi lại |
| DATA-19 ↔ TV1-10 probe | PASS, 17 test liên gói | Chạy riêng với source TV1 chỉ định; thiếu departure delay bị từ chối đúng; hash không được approve |
| Hai file test integration chạy cùng Python 3.11 | PASS, 27 test | Gồm 17 test liên gói và 10 schema compatibility; không cộng trùng vào tổng full suite |
| Optimizer trong integration | PASS, 48 test | Python 3.11.17; không phải code đa mục tiêu của nhánh TV1 riêng |
| Backend F5 compatibility | PASS, 5 suite / 65 test | Mapper, boundary, source authority, approved BASE, HTTP v1 adapter; unit/mocked transport |
| Legacy data-contract/research-dataset suites | BLOCKED_BY_DEPENDENCY | 2 collection errors do thiếu facade F5Input của TV1; không ghi PASS |
| `guard.py --export-check` | BLOCKED_BY_DEPENDENCY | Exit 3: BLOCKED_BY_TV1_MERGE; không đổi khóa F5 v1 |
| Backend HTTP v2 | BACKEND_V2_ADAPTER_NOT_IMPLEMENTED | Không tuyên bố HTTP v2 end-to-end |
| Clean checkout sau commit CLOSE | 386 PASS / 0 FAIL / 4 SKIP | 81,47 s tại detached f5969c4; checkout sạch sau test |
| Ruff check / format và whitespace | PASS | Năm file Python mới; JSON parse, 24 hàng compatibility, liên kết bàn giao và staged whitespace của cả 16 file đã kiểm |

Lần chạy test đầu trong sandbox gặp WinError 5 khi test tạo/đọc/xóa tempfile; lần chạy lại ngoài sandbox đã loại trừ lỗi môi trường đó. Python 3.11 hiện có solver nhưng thiếu một số dependency data; bộ data đầy đủ dùng Python 3.13.5 với dependency routing hiện có. Không sửa/cài lại môi trường TV1. Chưa chạy Linux/hosted CI.

## 3. Source Lock, graph, evidence và dữ liệu nền

- GraphML có hash `63115a4f3c41e1bd25916cc789182942b2f2443ecfeef0bf1d67372ae2787c16`, đúng artifact khóa, được tìm qua external root; không sao chép graph vào Git.
- PBF gốc có hash `a404a72828e014de439e3d7b2e9155ab4b89d68246fa1e1bc00abc94bee1a565`, được kiểm từ bản gốc ở kho ngoài theo `graph_manifest.json`. Đường dẫn external là đầu vào CLI, không hardcode trong công cụ.
- BASE manifest vẫn `fc3e23a7981204816446db86a5fdba9edbfab9cc157a3c24616e2ccaa5a8f15a`; payload và các sidecar được probe kiểm theo manifest đã pin, không tạo lại BASE.
- Không file LOCAL_ONLY nào được theo dõi bởi Git; file vắng được C13 phân loại riêng. Hash đúng không xác nhận quyền phân phối hoặc độ đúng vận hành.
- `acquisition.json` vẫn giữ byte Git. Guard chỉ dựng LF→CRLF trong bộ nhớ và chỉ chấp nhận khi khớp digest lịch sử; không sửa hash hay file.
- `road-access/manifest.json` vẫn khóa bởi pre-contract audit TV1. Chỉ chạy road access ở `--check`; không xuất lại manifest hay nâng nhãn tuyến.
- Pipeline và các test registry/catalog/FK vẫn kiểm theo artifact đang có; không bổ sung số liệu hay coi giá trị MISSING là 0. Gate vận hành vẫn chưa đạt do thiếu nguồn và node VERIFIED.

## 4. Hợp đồng TV1 và BASE

Trong integration/main cached, optimizer hỗ trợ `f5-offline.1` qua HTTP v1; mode `cheapest` legacy áp cap payload `3024`, nên ra **152556800 VND / 3000 kgCO2e**.
Trong worktree TV1 riêng `feature/tv1-10-http-v2`, HEAD `2197e028d7485199928ed6f056f6aba7c6c03b9e`, đã có đa mục tiêu và Monte Carlo. Probe nạp đúng code từ checkout đó trong process riêng, nhưng đọc BASE trực tiếp từ integration:

| Mode thư viện TV1 | Chính sách tường minh | VND | kgCO2e |
|---|---|---:|---:|
| cheapest | không áp legacy cap | 151915200 | 3360 |
| balanced | epsilon_kgco2e=3024 | 152556800 | 3000 |
| green | delta_vnd=500000 | 152236000 | 3180 |

Đây là kết quả solver thật, không lấy JSON evidence lịch sử thay việc chạy. Giá trị green phụ thuộc delta; không coi 500000 là default đã duyệt. Payload BASE và mọi hệ số giữ nguyên; sự khác biệt cheapest v1/v2 là ngữ nghĩa mục tiêu.
Các probe còn xác nhận từ chối emission thiếu, ID chuyến không tồn tại, emission bổ sung vào trip, data_status không synthetic và timestamp thiếu timezone. Kiểm UTC qua runtime `prepare_problem`, vì kiểm format date-time của jsonschema tùy dependency tùy chọn trên từng môi trường; không dựa riêng vào schema để kết luận UTC hợp lệ.

## 5. DATA-19 và DATA-20A

DATA-19: mapping road/ICD/barge/terminal theo `mc_component` + `mc_key` vào `mc-time-model.v1`. Chỉ lấy SYNTHETIC_ONLY và gắn `status=synthetic`, `source_ref=parameter_id`, lý do giả định. `UNSPECIFIED` bị TV1 từ chối làm nhãn mùa. Các nhãn dry/wet/all_year chỉ dùng trong probe kiểm cấu trúc, không ghi trở lại dữ liệu. Thiếu `barge_departure_delay_h` gây InsufficientDataError; không thêm phân phối 0. Thiếu lịch chuyến có ngày, cut-off ICD và phê duyệt mapping mùa. `APPROVED_TIME_MODEL_SHA256` không thay đổi; Monte Carlo HTTP v2 vẫn đóng.

DATA-20A: giữ MODE_A_DEFAULT_INTENSITY. Road/pair cần hệ số **kgCO2e nguyên cho cả lô**, khác intensity gCO2e/t-km. Công thức phải có khối lượng hàng net, khoảng cách, mode, ranh giới WTW, conversion và provenance đã duyệt; gross capacity không thay net cargo mass. Không nhân phát thải cả lô với số container lần nữa. Chưa thực hiện quy tắc rounding đang chờ duyệt. Mode B thiếu field/schema và dữ liệu nhiên liệu, không triển khai.

Cả hai giữ CANDIDATE_PENDING_REVIEW, approved=false, activated_on_backend=false, logistics_ready=false. Metadata cũ trong DATA-19/20A nói TV1 v2 “chưa push/chưa triển khai” là ảnh chụp thời điểm tạo gói; hiện v2 đã có trên nhánh TV1 riêng. Bàn giao này và fingerprint probe là đối chiếu mới, không sửa manifest lịch sử để cập nhật lời mô tả.

## 6. Backend TV5

Backend có UUID làm khóa DB, còn TV2 dùng node/route code: phải resolve code→UUID tường minh, không gửi code vào trường UUID. `DiemNut`, `Tuyen`, `ChuyenSaLan`, `PhanBo`, `KeHoach` biểu diễn được một phần cấu trúc và tổng phát thải; DataLabel chỉ có real/estimated/synthetic, không đại diện cho research approval.
Adapter hiện pin `planning-optimizer-http.v1`, `/internal/v1/f5/solve`; mapper từ chối mode chưa hỗ trợ. Enum Prisma balanced/green không phải bằng chứng adapter v2 tồn tại. Approved BASE có source package authority và trust pins; DATA-19/20A không được tự đưa vào pipeline đó.
Không có migration, API công khai mới, seed DB hoặc kích hoạt Backend. Test Backend dùng dữ liệu synthetic hiện hữu; chưa chạy DB/live HTTP liên gói trong lượt này.

## 7. Lỗi và bàn giao theo owner

| Mã / phân loại | Expected → actual / tái hiện | Ảnh hưởng và việc tiếp |
|---|---|---|
| TV1 facade thiếu, D contract dependency | `python -m pytest data/research/data-contract-v1-2026-11-24/tests data/research/research-dataset-v1-2026-11-24/tests` → collection lỗi `bargelink_optimizer.f5_models` | TV1 merge facade repo-native và dependency chain qua review; file `data/data_contract.py` giống main, không sửa trong TV2 |
| F5 Source Lock v1, A/D | `python data/research/pipeline-guard-v1-2026-12-06/guard.py --export-check` → exit 3 trước bước export | Sau facade vẫn phải thay khóa trỏ `.cache/worktrees/f5-offline` theo quyết định TV1/TV2; Source Lock v2 TV2 không tự giải quyết khóa F5 v1 |
| Acquisition EOL, A đã có cơ chế kiểm | Guard A PASS qua reconstruction đúng hash | Không sửa byte/hash; thống nhất consumer TV1 nếu còn đọc raw bytes khác cơ chế này |
| DATA-18P snapshot test, B đã đóng | Hai test cũ đòi toàn bộ apps/services không đổi từ 8b319a4; actual 26 file Backend kế thừa main | Guard sửa đúng scope và đã PASS: data vẫn khóa 8b319a4; apps/services kiểm theo merge-base HEAD–origin/main. Route/FK/distance giữ nguyên; tám negative tests kiểm bảo vệ; manifest chỉ đổi checksum test |
| DATA-20A working-tree guard, B đã đóng | Dòng 369 yêu cầu docs sạch; trước commit báo `?? docs/data/` | Test giữ nguyên. Đã PASS sau commit f5969c4 cùng toàn bộ suite; không nới assertion |
| Baseline main integrity, A | Guard trên worktree b35907d có sẵn: B FAIL, 14 evidence HTML lệch byte và lookup graph legacy chưa thỏa | Sáu gói hiện có đã khôi phục evidence / thêm lock v2; guard integration PASS. Đây là cải thiện của các gói đã merge, không phải công việc làm lại |
| LOCAL_ONLY, C | 27 tham chiếu vắng → LOCAL_ONLY_ABSENT | Khai báo hợp lệ, chưa xác minh byte ở checkout này; không phân phối lại để ép PASS |
| Backend v2, D | Expected adapter v2; actual chỉ v1 | TV5 triển khai sau khi contract và provenance được duyệt; không TV2 tự sửa |

A: có trên baseline / lịch sử; B: phát sinh khi kết hợp nhánh; C: artifact/môi trường; D: dependency/contract chưa triển khai. Không xác định hồi quy số liệu. Cả ba lỗi B đã đóng bằng kiểm tra hậu commit thực tế. Blocker A/C/D vẫn được giữ riêng.

## 8. Trạng thái phải bảo toàn và điều kiện review main

- 12 node PENDING, không xác minh thực địa; KCN005 chưa xác minh cổng; connector KCN006 nghiên cứu chưa áp vận hành; PORT001_BERTH là OFFICIAL_DOCUMENT_DERIVED.
- ROAD-FINAL: VERIFIED=0/16; UNVERIFIED=7; RESTRICTED=7; BLOCKED_ORIGIN_CONNECTOR=2. Không nhầm với các đếm nhiều profile/scenario của network checker cũ.
- Có thể dùng ngay: audit offline, provenance/compatibility, giả định nghiên cứu có nhãn và BASE synthetic đã duyệt cho demo nghiên cứu.
- Chưa được dùng vận hành: tọa độ/cổng mới, tuyến nghiên cứu, time model MC và emission factor candidates; chưa phê duyệt phân phối nguồn, GLEC version/boundary, rounding, mùa hay Mode B.
- Trước review main: cập nhật ref GitHub khi mạng hoạt động; reviewer kiểm bằng chứng sửa guard DATA-18P và checksum transition; TV1 giải dependency source lock/facade; TV5 quyết định adapter v2. Regression TV2 đã xanh; blocker runtime vẫn ghi rõ, không coi đã hoàn tất E2E.

## 9. Tái lập

Chạy từ root của worktree integration. `python` cho data cần pytest, jsonschema, bs4, requests, pyproj, networkx và các dependency hiện có của routing. Solver dùng môi trường Python 3.11 có dependencies theo `services/optimizer/pyproject.toml`; không dùng environment Python 3.13 để kết luận solver tương thích.

```powershell
python data/integration_audit.py --external-root <external-root> --pbf <original-corridor.osm.pbf>
python data/research/source-lock-v2-2026-12-10/build_source_lock_v2.py --check
python data/pipeline.py --check
python data/research/pipeline-guard-v1-2026-12-06/evidence_check.py
python data/research/pipeline-guard-v1-2026-12-06/network_check.py
python data/road_routing/road_access.py --check --external-root <external-root>
python data/research/time-parameters-v1-2026-12-08/build_time_parameters.py --check
python data/research/emission-factors-v1-2026-12-08/build_emission_parameters.py --check
python -m pytest -q -p no:cacheprovider data/tests data/collection data/research/source-lock-v2-2026-12-10 data/research/pipeline-guard-v1-2026-12-06 data/research/node-coordinate-review-v1-2026-12-10 data/research/road-final-review-v1-2026-12-10 data/research/road-legal-review-v1-2026-12-10 data/research/time-parameters-v1-2026-12-08 data/research/emission-factors-v1-2026-12-08
```

Với Python solver 3.11:

```powershell
python data/integration_optimizer_probe.py
python data/integration_optimizer_probe.py --optimizer-root <TV1-checkout>
python -m pytest -q -p no:cacheprovider services/optimizer/tests
$env:TV2_TV1_OPTIMIZER_SRC='<TV1-checkout>/services/optimizer/src'
python -m pytest -q -p no:cacheprovider data/tests/test_tv2_integration.py
```

Probe tùy chọn phải chạy process riêng, không trộn module optimizer main và TV1 trong một pytest session. Nó không sửa worktree TV1. Bỏ biến môi trường này khi chạy bộ test data mặc định; mặc định probe TV1 được SKIP.

Trong `apps/backend`:

```powershell
npm test -- --runTestsByPath src/plans/f5-input-mapper.spec.ts src/plans/f5-input-boundary.spec.ts src/plans/planning-source-authority.spec.ts src/plans/planning-research-base.spec.ts src/integrations/f5-http.adapter.spec.ts
```

`--json <file>` của hai công cụ mới chỉ ghi report được chỉ định; mặc định chỉ stdout. Thiếu external phải là NOT_VERIFIED; thiếu TV1 đa mục tiêu phải là BLOCKED_BY_DEPENDENCY. Không thay đổi registry approve để chạy thử.

## 10. Commit và bàn giao

Đã tạo commit `f5969c49041b4cdb0f7235f7a25b45eaddba63f2` sau rà soát đúng 16 file; chưa push. Bộ test hậu commit thực chạy đạt 386 PASS / 0 FAIL / 4 SKIP. Cập nhật kết quả kiểm chứng được tách vào commit tài liệu tiếp theo; sau đó phải chạy lại riêng test yêu cầu docs sạch. Không tạo PR, không merge/push main, không force-push, không thao tác stash.

Commit message theo yêu cầu: `test(data): finalize TV2 integration verification and handoff`.

## 11. Regression closure — bằng chứng trước thay đổi

[So sánh baseline](TV2_DATA_INTEGRATION_BASELINE_COMPARISON.json) dùng cùng Python 3.13.5 và nguyên mã assertion từ Git commit `eeab7c3`, trước khi sửa test:

| Checkout | Hai assertion node cũ | App drift so với 8b319a4 | Protected data drift | Docs-clean cũ |
|---|---|---:|---:|---|
| baseline main b35907d | FAIL / FAIL, projection | 26 | 25 | PASS |
| DATA-18P eeab7c3 | PASS / PASS, cũng chạy native pytest 2/2 | 0 | 0 | PASS |
| integration 5d2ec3e trước sửa | FAIL / FAIL, cũng chạy pytest | 26 | 0 | FAIL: `?? docs/data/` |

Main chưa có file suite DATA-18P: đây là áp nguyên hàm assertion cũ lên main, dùng metadata review đọc-chỉ của gói integration, không phải tuyên bố suite native trên main đã chạy. Nhánh DATA-18P gốc được kiểm native và giữ nguyên. Trên integration, toàn bộ 26 app changes kế thừa main; không có app diff từ b35907d. Lỗi xuất hiện khi tích hợp lịch sử, không phải dữ liệu bị đổi.

Assertion cũ ở `test_node_coordinate_review.py:202` so Git diff toàn repo với `8b319a4`; dòng 307 gọi lại nó. Sửa đúng hai miền bất biến: data giữ mốc review nguyên bản; app kiểm mốc chung HEAD–origin/main, vẫn bao gồm committed/staged/unstaged/untracked. Không thêm allowlist app files, không skip/xfail. Ref thiếu làm lỗi thay vì bỏ kiểm. Route IDs, FK và baseline_distance_km vẫn được kiểm nguyên vẹn.

[Revision checksum](TV2_DATA_INTEGRATION_TEST_REVISION.json) ghi hash test và manifest cũ/mới. Manifest chỉ đổi một ô `inputs_sha256[test_node_coordinate_review.py]`; không đổi số liệu hay hash evidence. `build_decisions.py` vốn tính checksum test từ file nên vẫn phản ánh đúng test mới, không cần sửa builder.

Test docs-clean ở `test_emission_parameters.py:369` giữ nguyên byte; tất cả tài liệu mới thuộc integration. JSON audit/probe/baseline là report sinh có chủ đích, không phải raw evidence hoặc LOCAL_ONLY. Không có secret, file tạm hoặc thay đổi runtime trong tập commit.

### Kiểm kê 10 file có sẵn khi bắt đầu CLOSE

Với từng dòng dưới đây: thuộc TV2, cần commit; không đổi BASE, TV1 contract, Backend hay dữ liệu khóa; không chứa bytes evidence LOCAL_ONLY.

| File | Phân loại |
|---|---|
| data/integration_audit.py | Integration audit |
| data/integration_optimizer_probe.py | Optimizer compatibility probe |
| data/tests/test_tv2_integration.py | Cross-package compatibility tests |
| data/tests/test_tv2_integration_contracts.py | F5 schema / Backend schema compatibility |
| docs/data/TV2_DATA_INTEGRATION_AUDIT.json | Generated audit report |
| docs/data/TV2_DATA_INTEGRATION_HANDOFF.md | Integration handoff |
| docs/data/TV2_DATA_INTEGRATION_TEST_RESULTS.json | Recorded test results |
| docs/data/tv2-base-tv1-v2-regression.json | Generated BASE probe report |
| docs/data/tv2-base-v1-regression.json | Generated BASE probe report |
| docs/data/tv2-integration-compatibility.csv | Field mapping table |

Bổ sung CLOSE: comparator, baseline comparison report, tám mutation tests và checksum revision report. Hai file tracked sửa trong gói node là test và manifest; chỉ checksum test thay đổi. Tổng tập review/commit: 16 file. Không có file phát sinh ngoài phạm vi.

### Kết quả chốt sau commit triển khai

- Trước CLOSE: 375 PASS / 3 FAIL / 4 SKIP.
- Trước commit, sau sửa guard và thêm tám mutation tests: 385 PASS / 1 FAIL / 4 SKIP; docs-clean vẫn lỗi vì tài liệu chưa commit.
- Sau commit f5969c4: ba test cũ 3/3 PASS; full TV2 386 PASS / 0 FAIL / 4 SKIP trong 58,57 s.
- Checkout sạch `.cache/worktrees/tv2-integration-close-check`, detached cùng f5969c4: full TV2 386 PASS / 0 FAIL / 4 SKIP trong 81,47 s; Git sạch sau test. Không cài dependency hay chép external evidence vào checkout.
- Integration 27/27, optimizer 48/48 và Backend 65/65 đã thực chạy lại trong CLOSE; đây là các suite chồng lặp một phần, không cộng thành tổng chung.

Bốn SKIP gồm ba test readiness phụ thuộc checkout TV1 lịch sử và một probe MC tùy chọn không bật trong full suite. Probe MC được chạy riêng với source TV1 chỉ định, đã nằm trong 27 test integration đạt. Các suite legacy contract còn thiếu facade vẫn BLOCKED_BY_DEPENDENCY, không nằm trong tổng full TV2 nêu trên.

Regression closure TV2 đã hoàn thành. Verdict vẫn **DATA_INTEGRATION_READY_WITH_CONDITIONS** cho phạm vi nghiên cứu: remote freshness chưa xác minh được, TV1 facade/khóa F5 v1 và Backend v2 vẫn cần owner xử lý. Không nâng dữ liệu thành operational-ready hoặc tự merge main.

## 12. DATA-FINAL — xác nhận bàn giao

[Báo cáo cuối TV2](TV2_DATA_FINAL_REPORT.md) chốt phạm vi với verdict **TV2_SCOPE_COMPLETE_WITH_EXTERNAL_BLOCKERS**. DATA-FINAL chỉ hoàn thiện tài liệu; không sửa các gói đã đạt, mở nguồn nghiên cứu mới, đổi BASE hoặc nâng nhãn dữ liệu. Hai commit CLOSE là `f5969c4` và `38b9b09`; số kiểm thử full/clean checkout vẫn dẫn từ lần chạy thực tế trong CLOSE, không tự ghi là đã chạy lại trong DATA-FINAL.

TV1 tiếp nhận mapping F5, dữ liệu thời gian/phát thải nghiên cứu, hash/lock và các blocker facade/khóa F5 v1/EOL ở mục 4–7. Road-access manifest chỉ chạy `--check` cho tới khi owner quyết định thay đổi và đồng bộ contract/manifest/Source Lock; không thay điểm hoặc connector vận hành bằng candidate.

TV5 tiếp nhận mapping schema, mã node/route→UUID, nhãn synthetic/research và approval ở mục 6. `BACKEND_V2_ADAPTER_NOT_IMPLEMENTED` vẫn còn; không đưa DATA-19/20A vào runtime hoặc coi enum objective là adapter v2. Cả hai owner có lệnh tái hiện, expected/actual và điều kiện kích hoạt ở mục 7–9.

Theo chỉ thị trực tiếp của người dùng, không tự push. Commit cuối và SHA được trả trong báo cáo hội thoại; lệnh push thông thường và cách kiểm tra remote nằm ở mục 15 của báo cáo cuối. Chưa xác nhận GitHub nhận commit cuối, không tạo PR hoặc merge main. Bàn giao không đồng nghĩa owner đã phê duyệt dữ liệu hay nghiệm thu toàn hệ thống.
