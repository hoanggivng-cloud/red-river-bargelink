# F5 MILP offline — báo cáo triển khai và kiểm chứng TV1

Ngày 17/11/2026. Chỉ synthetic; chưa production-ready. Nhánh `feature/optimizer-f4`, nền `0564f3c`; thay đổi chưa commit/push.

## Bảo toàn Git

Thư mục chính `E:\DATTSM` đang ở `feat/tv2-logistics-data`, có thay đổi chưa commit. Không switch, stash, reset hoặc sửa dữ liệu ở đó. Tạo worktree độc lập tại `E:\DATTSM\.cache\worktrees\f5-offline` cho đúng nhánh TV1. Root PROJECT_MEMORY chỉ được bổ sung vị trí tiến độ F5 để phiên sau tìm đúng worktree.

## Toy trước đây làm được gì?

Toy đã hỗ trợ nhiều lô/multiple trips, cả n20 và n40, biến y/x/z, sức chở TEU, ghép đúng cảng/thời gian, ngưỡng rủi ro, giới hạn chuyến thuê, khóa lô và R7 nhập sẵn. Solver SCIP và validator số học độc lập đã có; ví dụ tính tay ba lô/hai chuyến có chi phí 23.500.000 VND synthetic.

Chưa có luồng F5 offline đầy đủ để nhận chi tiết phí, xuất kế hoạch theo ID và kiểm lại file kết quả. milp.py/validator.py còn stub; mới có fixture tay và tests toy. Không có CLI F5.

## Nâng cấp

- Giữ nguyên toàn bộ ràng buộc toy và toy_validator; dùng lại chúng thay vì tạo mô hình thứ hai.
- milp.solve_plan → F5 orchestration; schema f5-offline.1 synthetic-only, kiểm ID/cấu phần phí/đơn vị/tổng hợp/giới hạn số.
- Tách ROAD thành cước và các khoản phí khai báo; MULTIMODAL thành xe đầu, ICD, nâng hạ, sà lan và phí; fixed trip tính một lần cho chuyến mở. Không giả định sà lan rẻ hơn.
- Validator đọc plan theo ID, kiểm cấu trúc và R1–R7 qua số học gốc, cộng components + expected penalty bằng Fraction, đối soát tổng, trả trip loads và danh sách lỗi.
- CLI solve/export JSON và validate saved plan riêng, không gọi solver khi chỉ validate. Không xuất plan khi infeasible/timeout/error/validator lỗi.
- Cố định seed và một thread; thêm kiểm nghiệm nhị phân và kiểm objective theo độ chính xác thực. Tắt objective rescaling tự động trong luồng seeded để giữ hệ số nguyên đã scale; giữ regression chênh 1/10000 VND.
- Tám fixture synthetic có seed 20261117; generator tái lập và provenance đủ 752 numeric paths. Chỉ append SYN_F5 vào registry/catalog của worktree TV1; toàn bộ byte trước đó giữ nguyên. Không lấy metadata P0.4 từ stash.

## Kết quả chạy thật

| Kiểm tra | Kết quả |
|---|---|
| Optimizer trước thay đổi | 182 passed, 1 xfailed |
| Unit/regression F5 | 64 passed |
| Integration/subprocess CLI F5 | 18 passed trong bộ chạy cuối |
| Toàn bộ Optimizer sau thay đổi | **264 passed, 1 xfailed**, 0 failure/error, 21,29 s theo pytest |
| Ruff check | PASS |
| Ruff format --check | PASS, 25 file |
| Mypy | PASS, 14 source file |
| Fixture generator --check | PASS, 8 ca / 752 trường số |
| Mẫu 120 lô, mỗi lô trộn 20/40 | OPTIMAL, independent validator đạt, thời gian solver <60 s; testcase 0,069 s theo JUnit |
| So với toy ban đầu | Nghiệm mixed và tổng 23.500.000 giữ nguyên |
| F4/API app/MC/emissions/toy_validator/tests toy cũ | So byte với HEAD: không đổi |
| Registry/catalog có trước | Prefix byte so với HEAD: giữ nguyên, chỉ thêm SYN_F5 |

Test xfail là `test_synthetic_provenance_registry` của P0.4 đã có trước: 76 dòng SYN_P04 còn trong stash. Không gỡ xfail, không báo nó PASS. Bốn warnings đến từ deprecation Starlette/SWIG; không có failure. Pytest cần quyền thư mục tạm phù hợp trên Windows; lần chạy cuối dùng thư mục test riêng trong .cache, không sửa test để bỏ kiểm tra.

JUnit/log JSON kỹ thuật nằm ở `services/optimizer/.cache/` (không commit). Một mẫu 120 lô không thay nghiệm thu hiệu năng toàn bộ bài toán thực.

## Tám ca synthetic

| Ca | Kết quả | Tổng chi phí kỳ vọng VND | Validator |
|---|---|---:|---|
| all-road | Tất cả ROAD | 37.000.000 | Đạt |
| all-multimodal | Tất cả J1 | 19.500.000 | Đạt |
| mixed | S1/S2→J1, S3→ROAD | 23.500.000 | Đạt |
| capacity | Dùng J1+J2 để không vượt tải | 24.500.000 | Đạt |
| late-cutoff | Loại các lựa chọn sà lan trễ; ROAD | 37.000.000 | Đạt |
| infeasible | Lô bị khóa vào chuyến capacity=0 | Không có plan | Không đánh valid khi không có nghiệm |
| risk-excluded | Loại lựa chọn p>β; ROAD | 37.000.000 | Đạt |
| r7-cap | Hệ số R7 nhập sẵn buộc mở hai chuyến | 24.500.000 | Đạt |

Mỗi ca nhỏ được vét cạn mọi lựa chọn lô/chuyến và mở chuyến bằng validator độc lập, đối chiếu chi phí tối thiểu với SCIP. Tests cũng cố tình phá từng R1–R7, tổng tiền, ID, capacity, cut-off, JSON và dữ liệu phí; không chỉ kiểm solver tự nói OPTIMAL.

## Chạy tại đúng worktree

```powershell
cd E:\DATTSM\.cache\worktrees\f5-offline\services\optimizer
E:\DATTSM\services\optimizer\.venv\Scripts\python.exe scripts/run_f5.py --input tests/fixtures/f5/mixed.json --output .cache/f5-mixed.json
E:\DATTSM\services\optimizer\.venv\Scripts\python.exe scripts/run_f5.py --input tests/fixtures/f5/mixed.json --validate-plan .cache/f5-mixed.json
E:\DATTSM\services\optimizer\.venv\Scripts\python.exe scripts/gen_f5_fixtures.py --check
```

Để dùng cùng interpreter hiện có khi chạy tests mà không import nhầm src ở nhánh TV2:

```powershell
E:\DATTSM\services\optimizer\.venv\Scripts\python.exe -c "import sys; sys.path.insert(0, 'src'); import pytest; raise SystemExit(pytest.main(['-q', '-p', 'no:cacheprovider']))"
```

Nếu Windows chặn thư mục temp trong môi trường thực thi, dùng thư mục basetemp riêng có quyền phù hợp. Không xóa hoặc dùng thư mục chứa dữ liệu làm basetemp. Đường dẫn helper run_f5.py tự bootstrap đúng src, không cần cài lại venv TV2.

## File tạo/sửa

- Sửa: services/optimizer/src/bargelink_optimizer/milp.py, validator.py, toy_milp.py.
- Thêm: f5_models.py, f5_offline.py, f5_cli.py trong cùng package.
- Thêm scripts/run_f5.py và scripts/gen_f5_fixtures.py.
- Thêm tests/test_f5_offline.py, tests/test_f5_cli.py và tests/fixtures/f5/ (8 JSON + provenance.txt).
- Append synthetic-only: data/source_registry.csv và data/param_catalog.csv; không thay dữ liệu logistics có trước.
- Tài liệu: docs/model/f5-offline-spec.md, ghi chú phạm vi ở milp-spec.md, README optimizer, AGENTS.md, PROJECT_MEMORY.md và báo cáo này.

## Những gì chưa làm / còn chờ

- Chưa có API NestJS/Python F5, persistence, MC, mô hình CO2e hoặc F7. F4 không thay đổi.
- Giữ sandbox một ICD/một cảng; capacity chẵn theo guard hiện tại; K/ε khai báo rõ; không tự giải quyết D12/null/season/BALANCED/GREENEST hoặc tie-break nghiệp vụ.
- Giá theo container trong từng lô; muốn giá 20/40 khác nhau cần chuẩn bị lô riêng. Chưa triển khai biểu phí thật hoặc automatic all-in applicability.
- ROAD khả thi vận hành là giả định đầu vào theo toy, chưa kiểm giờ xe đến cảng/rủi ro ROAD. p và hệ số R7 do fixture cung cấp, không phải số đo hoặc mô phỏng.
- Có provenance riêng cho F5 nhưng P0.4 xfail vẫn còn; không sửa stash. Registry/catalog mới phải được review khi tích hợp với workflow TV2, hiện normalizer của TV2 chưa quản lý namespace SYN_F5 và sẽ fail closed thay vì tự giữ/xóa namespace lạ.
- Chỉ appending metadata synthetic không có nghĩa Gate dữ liệu thật đạt. Không chạy hoặc sửa data pipeline/routing thực trong tác vụ này; các thiếu nguồn/toàn vẹn byte TV2 đã ghi ở worktree chính vẫn còn.

## MILP chọn xe hay sà lan thế nào?

Mỗi lô có một biến chọn ROAD và các biến chọn từng chuyến. Các lựa chọn sai thời gian/cảng hoặc vượt β bị loại. MILP tìm tổ hợp có tổng chi phí kỳ vọng thấp nhất nhưng vẫn giữ capacity, số chuyến thuê, khóa lô và R7.

Không chọn từng lô riêng lẻ chỉ vì thấy đơn giá sà lan thấp: mở chuyến có fixed cost tính chung, nhiều lô cùng dùng sức chở. Ví dụ mixed: S1/S2 gom lên J1 dùng 4 TEU, S3 đi xe; tổng synthetic 23,5 triệu. Ca all-road cố tình đặt sà lan đắt hơn và solver chọn xe toàn bộ. Validator sau đó kiểm lại bằng số học độc lập.
