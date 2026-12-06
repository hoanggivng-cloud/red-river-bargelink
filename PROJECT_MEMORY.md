# Red River BargeLink — memory TV1 F5 offline

> Cập nhật 17/11/2026. Scope worktree này: feature/optimizer-f4, nền 0564f3c; chưa commit/push. Người dùng phụ trách TV1 + TV2.

## Vị trí làm việc và bảo toàn

- Worktree F5: `E:\DATTSM\.cache\worktrees\f5-offline`, nhánh `feature/optimizer-f4`.
- Worktree chính `E:\DATTSM` vẫn ở `feat/tv2-logistics-data`, HEAD 755a40e khi bắt đầu nhiệm vụ; nhiều thay đổi TV2 chưa commit. Không switch/reset/stash hoặc trộn code F5 vào đó.
- Stash P0.4 được giữ nguyên. Không đọc/apply/pop/drop stash trong triển khai F5; metadata P0.4 vẫn là việc tồn tại từ trước.
- Xem docs/reviews/f5-offline-verification-2026-11-17.md và docs/model/f5-offline-spec.md để tiếp tục.

## TV1 — đã hoàn thành trong phạm vi offline

- Tái sử dụng model SCIP và R1–R7 trong toy_milp.py; toy_validator.py giữ nguyên.
- milp.py không còn stub: solve_plan(F5Input) trả JSON-compatible result. validator.py kiểm độc lập plan theo ID, R1–R7 và chi phí từ components bằng Fraction.
- F5 envelope f5-offline.1 synthetic-only có cost components ROAD/MULTIMODAL/trip, kiểm sum với aggregate; không nội suy dữ liệu thiếu hoặc tự chọn biểu phí.
- CLI scripts/run_f5.py solve/export hoặc validate-plan riêng không gọi solver. Không có plan khi infeasible/timeout/error; FEASIBLE được ghi đúng tên.
- Seed 20261117, một thread, giữ mục tiêu nguyên đã scale; regression cho chênh 1/10000 VND. Tiền output là chuỗi hữu tỉ chính xác, không dùng làm tròn để chọn phương án.
- Tám fixture: all-road, all-multimodal, mixed, capacity, late-cutoff, infeasible, risk-excluded, r7-cap. Có generator --check; 752 numeric paths được đăng ký SYN_F5 ở registry/catalog, nguyên byte có trước giữ nguyên.
- Không sửa F4, HTTP app, simulation.py, emissions.py, backend/frontend hay dữ liệu/routing thực.

## Kiểm tra thực chạy 17/11/2026

| Check | Kết quả |
|---|---|
| Trước triển khai | 182 passed, 1 xfailed |
| F5 unit/regression | 64 PASS |
| F5 CLI integration | 18 PASS |
| Toàn bộ Optimizer sau triển khai | 264 passed, 1 xfailed; 0 failure/error, 21,29 s |
| Ruff check + format | PASS, 25 file format |
| Mypy | PASS, 14 source file |
| Generator --check | PASS, 8 ca/752 trường số |
| Mẫu synthetic 120 lô trộn 20/40 | OPTIMAL, validator đạt; testcase 0,069 s, kiểm solver <60 s |
| Tám ca nhỏ so vét cạn độc lập | Khớp toàn bộ chi phí tối thiểu / infeasible |

1 xfail là test_synthetic_provenance_registry của P0.4 có từ trước: 76 dòng SYN_P04 trong stash chưa tích hợp. Không coi xfail là PASS; không gỡ marker để che lỗi. Warnings Starlette/SWIG không làm test fail. Tests subprocess chạy với thư mục tạm Windows có quyền phù hợp; không sửa tests để bỏ kiểm tra vì sandbox.

## Cách chạy bằng môi trường đang có

Từ services/optimizer trong worktree F5:

```powershell
E:\DATTSM\services\optimizer\.venv\Scripts\python.exe scripts/run_f5.py --input tests/fixtures/f5/mixed.json --output .cache/f5-mixed.json
E:\DATTSM\services\optimizer\.venv\Scripts\python.exe scripts/run_f5.py --input tests/fixtures/f5/mixed.json --validate-plan .cache/f5-mixed.json
E:\DATTSM\services\optimizer\.venv\Scripts\python.exe scripts/gen_f5_fixtures.py --check
```

## Giới hạn và việc tiếp theo

- Đây là F5 offline synthetic, không phải production API đã duyệt. Chỉ objective chi phí hiện có; một ICD/một cảng, capacity chẵn, K/ε explicit theo sandbox. Chưa tự chốt D12/null/mùa/đa đích/tie-break/BALANCED/GREENEST.
- ROAD khả thi là giả định đầu vào; thời gian/rủi ro xe chưa được mô hình hóa. Xác suất và R7 là hệ số nhập sẵn; không có MC hoặc mô hình CO2e, không F7.
- Chi phí theo container từng lô, fixed cost mỗi chuyến; loại 20/40 khác đơn giá cần chuẩn bị lô riêng. Tự động catalog/all-in thật còn chờ hợp đồng.
- Metadata SYN_F5 chỉ là synthetic provenance; khi tích hợp TV2 cần review bảo toàn namespace trong normalizer, hiện workflow lạ sẽ fail closed. Các lỗi dữ liệu thật TV2 không được sửa hoặc tuyên bố đã đạt trong tác vụ này.
- Tiếp theo: người dùng review worktree F5 và quyết định Git; chưa commit/push. Xử lý riêng provenance P0.4 và quyết định nghiệp vụ với nhóm trước khi API/production.
- Mỗi phiên sau đọc AGENTS.md + memory tại đúng worktree, kiểm status/HEAD và chỉ cập nhật kết quả đã chạy thật.

## F7 baseline & benchmark - kiểm chứng 17/11/2026 (chưa commit/push)

- Code: `f7_baselines.py`, `f7_benchmark.py`, `f7_charts.py`, `scripts/run_f7.py`, `tests/test_f7.py` (57 test). Sửa F5 tối thiểu, chỉ thêm trường: `ToyResult.best_bound_scaled`, `solver.best_bound_scaled` (tính optimality gap).
- Generator đóng băng: `GENERATOR_VERSION=f7-gen.1`, `GENERATOR_CONFIG` (đơn vị VND/h/kgCO2e), `config_sha256`, digest golden từng instance trong test. Đổi bất kỳ tham số nào phải tăng version + digest.
- Hai bộ seed: hiệu chỉnh 20261117-21 (đã dùng khi chỉnh generator) và độc lập 20270101-10 (chạy lần đầu sau khi đóng băng). Báo cáo tách hai bộ.
- Phân loại thất bại baseline: PROVEN_INFEASIBLE / HEURISTIC_FAILED (có witness_cost) / UNKNOWN. ALL_MULTIMODAL được chứng minh bằng `forbid_road` (mọi truck_kgco2e = cap+1 nên R7 chặn ROAD) rồi giải bằng solver F5.
- `audit_record` tính lại mọi chi phí/savings từ kế hoạch qua validator + toán độc lập; `export` từ chối bản ghi chưa audit; `run_f7.py` trả mã 1 nếu có lỗi audit. Lần chạy đầy đủ: 68 instance, 0 lỗi.
- Provenance synthetic: `benchmarks/f7/f7_provenance.csv` + `f7_param_catalog.csv` (75 dòng SYN_F7_*, đúng cột registry/catalog, test so khớp header hiện tại). KHÔNG sửa `data/source_registry.csv` / `data/param_catalog.csv`; nếu muốn hợp nhất cần review TV2.
- Kiểm tra thực chạy: `PYTHONPATH=src pytest` 321 passed, 1 xfailed (P0.4 cũ); ruff check + format PASS; mypy PASS (17 file); `gen_f5_fixtures.py --check` PASS.
- Kết quả (synthetic): F5 OPTIMAL 60/60 instance, GREEDY khả thi 60/60. F5 tiết kiệm so với ALL_ROAD ổn định giữa hai bộ seed (khoảng 30%->50% khi 10->120 lô). So với GREEDY thay đổi theo bộ seed (10 lô: 12,8% hiệu chỉnh vs 4,0% độc lập). ALL_MULTIMODAL: 10 lô thất bại đều đã chứng minh vô nghiệm; 30-60 lô phần lớn là heuristic bỏ sót dù tồn tại nghiệm all-barge (chi phí tối ưu all-barge bằng F5 ở mọi ca bị bỏ sót). Runtime F5 120 lô: trung vị 4,2-5,2 s, tối đa 18,0 s (<60 s).
- Lưu ý môi trường: venv `E:\DATTSM\services\optimizer\.venv` trỏ editable vào worktree chính (thiếu `toy_milp`); luôn dùng `PYTHONPATH=src`.
- Giới hạn: số liệu 100% synthetic, không kết luận kinh tế thực; ALL_MULTIMODAL là heuristic nên savings so với nó chỉ tính trên instance heuristic thành công (thiên lệch chọn lọc); chưa có API/Monte Carlo/CO2e.
