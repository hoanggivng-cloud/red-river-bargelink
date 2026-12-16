# TV2 Hybrid migration preflight — 11/12/2026

> **HISTORICAL ? snapshot 11/12/2026.** B?o c?o v? JSON/log b?n c?nh m? t? checkout `81b3133` v? Hybrid `9e7ac326`. C?c blocker runtime b?n d??i kh?ng ??i di?n cho hi?n tr?ng 16/12. Lu?ng hi?n t?i: [t?ng quan h? th?ng](../../ba/RED-RIVER-BARGELINK-PROJECT-OVERVIEW.md). Xem [README](README.md) ?? ch?y c?ng c? t? clone c?a th?nh vi?n kh?c; kh?ng d?ng k?t qu? l?u s?n l?m PASS m?i.

**Verdict: HYBRID_MIGRATION_BLOCKED. Không xóa BASE, không chuyển runtime, không commit/push bản chuyển đổi chưa đạt.**

Bộ Hybrid hiện có và tái lập được cho nghiên cứu offline. Chưa có đường đi được chấp nhận từ Frontend qua Backend tới Optimizer cho bộ này. Đây là kết quả kiểm tra mới, không lấy kết quả solver lịch sử làm bằng chứng chạy trong phiên.

## Phạm vi Git

- Bắt đầu tại `E:/DATTSM`, `main` ở `12932aaa2c3f`, có 10 tệp scratch đã stage. Không sửa, stage lại hoặc commit các tệp đó.
- Trong phiên, thao tác bên ngoài cập nhật main thành `81b313345b3e05aa2cfae5db851a9d22537491f2` (`final`); diff chỉ gồm đúng 10 tệp scratch. Không suy đoán người thực hiện. Main sau đó sạch.
- Tạo worktree `.cache/worktrees/tv2-data-hybrid-migration`, nhánh `feature/tv2-data-hybrid-migration`, nền `81b3133`. Chỉ thêm tài liệu/công cụ audit và cập nhật memory ở worktree này; không thay main.
- Hybrid được đọc tại `.cache/worktrees/tv2-data-hybrid`, nhánh `feature/tv2-data-hybrid-research`, HEAD `9e7ac3266e90f488dd6c8d05eb65b965657fa584`, sạch trước/sau kiểm tra. Không merge toàn nhánh này: các apps/services của nó không phải runtime main mới nhất.
- Stash `WIP before switching to main` và các worktree có sẵn được giữ nguyên. Không fetch; trạng thái origin là ref local, không xác nhận remote freshness.

## Bộ Hybrid và dữ liệu còn thiếu

Gói `data/research/hybrid-scenarios-v1-2026-12-11` nằm trên nhánh Hybrid, chưa có trong main/migration. Manifest SHA-256: `a68c06f1f6bedd22f5ee7fe8d7c889e29c31bfd5b37ff38ed07382b5f45e40a3`.

Đã kiểm tra có: địa điểm, 16 tuyến/khoảng cách tham chiếu, chi phí, DATA-19, DATA-20A, nhu cầu, lịch chuyến, sức chứa, cut-off, 30 kịch bản có seed, data dictionary, provenance, assumptions và manifest. `build_hybrid.py --check` dựng lại 156 đầu ra, không sai byte; input hashes khớp. Các kiểm tra schema, FK, lô, lịch, đơn vị, tính chi phí/phát thải và nhãn nghiên cứu nằm trong suite Hybrid đạt bên dưới.

**Chỉ dùng nghiên cứu:** `data_status=synthetic`, `logistics_ready=false`; không có dữ liệu được nâng thành REAL_VERIFIED. Các trường F5 được điền theo giả định công khai của bộ sinh; chín khoảng trống nguồn sau vẫn là MISSING, không phải các ô F5 được tự đặt bằng 0:

- DATA19-T03: độ trễ khởi hành sà lan.
- DATA-20A: lớp tàu, khoảng cách ICD–HICT, net cargo mass theo lô và tác động mùa.
- Giá thuê nguyên chuyến và tỷ giá dùng trong mô hình VND.
- Giá đường bộ chính xác theo KCN–cổng và thời gian đường bộ chính xác.

Danh sách nguyên văn có trong `dependencies.json` → `hybrid_integrity.missing_parameters`. Tham số thay thế ASSUMED/SYNTHETIC đã có trong gói; phiên này không bổ sung số liệu hoặc tự phê duyệt chúng. Thiếu nguồn vận hành không đồng nghĩa mọi kịch bản nghiên cứu đều thiếu field; blocker runtime dưới đây tồn tại độc lập.

## Dependency BASE và quyết định giữ/xóa

`dependencies.json` kiểm kê mọi tệp UTF-8 tracked khớp từ khóa BASE/control, identity signoff, hai digest pin và ba known-answer cost. Có 245 tệp runtime và 253 tệp nhánh Hybrid. Mỗi tệp có SHA-256, dòng/từ khóa khớp và nhóm; một tệp có thể có nhiều nhóm. Đây là kiểm kê tham chiếu để review, không phải chứng minh mọi dòng khớp là dependency runtime (LOW/BASE/HIGH cũng khớp). Không khẳng định đã hoàn tất phân tích xóa khi các gate còn đóng.

| Nhóm | Kết luận và ví dụ đã đọc mã | Xử lý |
|---|---|---|
| A — không dùng nữa | Chưa chứng minh tệp BASE nào đủ điều kiện này | Danh sách xóa rỗng |
| B — runtime/UI | Backend `research-optimizer.service.ts` gọi `loadPinnedBase`; `F5V2OptimizerClient` chỉ nhận BASE; Python `http_v2.py` so BASE JCS/digest. Frontend `WeeklyPlanningPanel.tsx` còn gọi `getBaseControlResearchBundle`, adapter import input/output BASE; `planReport.ts` đọc provenance BASE | Giữ; cần TV5/TV1/TV6 chuyển luồng trước |
| C — unit/regression | Backend F5 v1/v2, research demo, planning fixtures; optimizer HTTP/multiobjective fixtures; frontend adapter/output regression | Giữ; chưa có kiểm thử thay thế tương đương |
| D — contract/lock | BASE manifest, source locks, protected inputs; chính manifest Hybrid cũng pin BASE `f5_input.json`, `tv1_input.approved.json`, `manifest.json` | Giữ; không sửa hash để vượt gate |
| E — TV1/TV5 | HTTP admission, source authority, mapper/worker, response reconciliation | Chỉ ghi bàn giao; không sửa code owner |
| F — TV2 research | Gói địa lý/routing, giá, thời gian/phát thải, Hybrid, provenance/evidence và nguồn gốc | Giữ toàn bộ |

Known-answer không được dùng thay solver: `f5-v2-optimizer.client.ts` còn `BASE_CONTROL_MIN_COST_VND='151915200'` để đối soát green; test/fixtures chứa 151915200, 152556800 và 152236000. Khi hỗ trợ Hybrid phải thiết kế lại cách kiểm tra reference cost; không đổi expected thành kết quả mong muốn hoặc bỏ đối soát.

BASE manifest pin runtime: `fc3e23a7981204816446db86a5fdba9edbfab9cc157a3c24616e2ccaa5a8f15a`. F5 BASE JCS pin: `090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036`. Raw-file hashes có thể khác JCS, không thay thế lẫn nhau.

**File bị xóa: không có. Dependency đã thay đổi: không có.** Tất cả BASE input/output, seed, manifest, source locks, fixtures, TV2 research và evidence được giữ. Danh sách chi tiết tệp có tham chiếu nằm trong inventory; dữ liệu không khớp regex cũng không bị xóa.

## Blocker và bàn giao owner

1. **TV5:** `research-optimizer.service.ts` pin RUN_RELATIVE/manifest/scenario/decision. Client v2 pin JCS BASE, literal provenance và green reference cost. Cần thiết kế server-owned Hybrid package admission, snapshot/provenance/precheck bindings và kiểm tra kết quả theo input được chọn. Không nhận payload tùy ý hoặc chỉ thay đường dẫn/hash.
2. **TV1:** `http_v2.py` chỉ cho BASE, dùng `service.BASE_EXTERNAL` / `BASE_LOADING`. Cần contract cho prechecks riêng từng Hybrid scenario và approval nghiên cứu có phạm vi. Registry `APPROVED_TIME_MODEL_SHA256` rỗng; MC HTTP không được kích hoạt trong phiên này.
3. **TV5:** `plans.controller.ts` chỉ có GET, không có `POST /plans`; API research solve không lưu kế hoạch. Cần owner hoàn thiện luồng tạo kế hoạch, identity/auth/idempotency/persistence theo contract trước khi tuyên bố tích hợp nghiệp vụ. Schema/UUID/mass/prechecks mapping theo `HANDOFF_TV5.md`; không tự tạo migration.
4. **TV1/TV2:** chạy lại schema và `prepare_problem` thật trên mã TV1 main: 30/30 schema PASS; 19 ADMITTED_NOT_SOLVED, 11 TV1_ADMISSION_REJECTION do conservative gross precheck. Không gọi 11 trường hợp này là solver INFEASIBLE; solver chưa được chạy trong probe. Không sửa MILP hay dữ liệu để ép qua. Owner cần quyết định cách trình bày/từ chối các scenario này; không bắt buộc mọi scenario phải có nghiệm.
5. **TV1/TV2:** legacy Data Contract trên checkout Hybrid còn phụ thuộc `.cache/worktrees/f5-offline`; export guard thiếu facade repo-native ở nhánh đó. Main có facade, nhưng không tự merge hoặc đổi khóa lịch sử. Cần tích hợp dependency chain và khóa phù hợp có review.
6. **TV6:** UI còn đường đọc kết quả BASE lưu sẵn và provenance xuất báo cáo. Sau khi API Hybrid được chấp nhận, chuyển selection/result/report sang API và kiểm thử bằng HTTP thật. Không gắn nhãn Hybrid cho output BASE.

## Kết quả thực chạy

Môi trường kiểm tra data: Python 3.13.5, NumPy 2.3.2 trên Windows. Không coi đây là kiểm chứng solver trên Python 3.11. Python 3.11 cục bộ có sẵn nhưng thiếu pytest; không cài hoặc sửa môi trường owner.

| Kiểm tra | Kết quả mới trong phiên |
|---|---|
| Hybrid seed/rebuild | PASS: 156 đầu ra, 0 mismatches |
| Hybrid validation, provenance, node/route, shipment/schedule/capacity/time/emissions | 356 PASS, 3 SKIP (test TV1 tùy chọn chưa bật) |
| Hybrid input manifest hashes | PASS, không thiếu/lệch input; 3 BASE protected input còn phụ thuộc |
| TV1 schema + prepare_problem, cả 30 scenario | PASS schema 30; admission 19/11 như trên; xem `admission.json` |
| Bật 3 test TV1 risk bằng BARGELINK_TV1_SRC | 356 PASS, 3 FAIL khi import: thiếu `rfc8785`; chưa kiểm chứng MC parity mới |
| Legacy Data Contract trên checkout Hybrid | ERROR lúc collection: không import được `bargelink_optimizer` từ checkout legacy bị khóa |
| Source Lock v2 `--check` trên Hybrid | PASS |
| Pipeline `data/pipeline.py --check` trên Hybrid | PASS: 17 đầu ra, không tạo tệp thiếu |
| Pipeline Guard mặc định trên Hybrid | NOT_VERIFIED: graph không nằm trong worktree |
| Guard với `--external-root E:/DATTSM` | PASS: A/B, 397 entries, 0 changed/missing; 7 historical snapshots và graph hash khớp; `pipeline-guard.json` |
| Guard `--export-check` trên Hybrid | BLOCKED_BY_TV1_MERGE: thiếu facade `f5_models` repo-native; không fallback |
| Backend demo + F5 v2, 3 suite | FAIL lúc nạp: thiếu package `canonicalize`, 0 tests executed; không báo regression xanh |
| Solver ba mode / POST MC / browser Hybrid E2E / toàn bộ regression | TODO, chưa chạy; chưa có runtime admission Hybrid |
| Git whitespace / audit syntax / artifact consistency | Kiểm tra cuối được ghi trong `verification.txt` |

57 lời giải OPTIMAL trong `solver_results.csv` của nhánh Hybrid là evidence lịch sử; không được tính vào test thực chạy của phiên migration. Không sửa file đó hoặc expected results. Chưa kiểm đủ quote từng nguồn theo toàn bộ `/check-data`; structural/provenance hashes không thay thế source appraisal hay operational approval.

## Tái lập audit

Chạy từ repo chính với Python có jsonschema cho probe (audit inventory chỉ cần standard library):

```powershell
python .cache/worktrees/tv2-data-hybrid-migration/docs/data/hybrid-migration/audit_dependencies.py --runtime-root . --hybrid-root .cache/worktrees/tv2-data-hybrid --output .cache/worktrees/tv2-data-hybrid-migration/docs/data/hybrid-migration/dependencies.json
python .cache/worktrees/tv2-data-hybrid-migration/docs/data/hybrid-migration/probe_admission.py --optimizer-src services/optimizer/src --package .cache/worktrees/tv2-data-hybrid/data/research/hybrid-scenarios-v1-2026-12-11 --output .cache/worktrees/tv2-data-hybrid-migration/docs/data/hybrid-migration/admission.json
```

Lệnh validation gói và handoff xem README/HANDOFF_TV1/HANDOFF_TV5 trên [nhánh Hybrid](https://github.com/hoanggivng-cloud/red-river-bargelink/tree/feature/tv2-data-hybrid-research/data/research/hybrid-scenarios-v1-2026-12-11). Runtime được đối chiếu trực tiếp với code main; mô tả lịch sử trong TV2_DATA_FINAL_REPORT/TV2_DATA_INTEGRATION_HANDOFF không được dùng để phủ nhận v2 client đang có trên main.

## Git bàn giao

Chưa tạo commit migration; HEAD nhánh migration vẫn `81b3133` (commit nền, không phải commit của tác vụ). Không push, không PR, không merge. Nhánh migration chỉ có local nên chưa có link GitHub được xác minh. Git status cuối: main sạch; Hybrid sạch; migration chỉ có memory và bộ tài liệu audit mới. Điều kiện tiếp tục là owner hoàn thiện các gate trên, chạy regression/HTTP Hybrid thật và review dependency trước khi đưa bất kỳ file nào vào danh sách xóa.
