# F5 Python Interoperability Verification v1

Ngày kiểm tra: 04/12/2026. Nhánh `feature/backend-f5-python-interoperability`, source baseline `a414d69`. Phạm vi chỉ cây source hiện có; không kết luận về worktree, nhánh TV1 hoặc service triển khai bên ngoài chưa được cung cấp.

**Kết luận: NOT READY cho HTTP/MILP E2E thật.** HTTP baseline vẫn `ACCEPTED_BY_TV5`, Optimizer compatibility vẫn `PENDING_INTEGRATION_VERIFICATION`. Không đổi D1–D14 hay coi research approval là HTTP approval.

## Ma trận tương thích

`SUPPORTED` phía Backend nghĩa implementation và contract tests hiện có, không phải Python đã tương thích. `MISSING` là thiếu implementation trong source; `INCOMPATIBLE` là shape/behavior không đáp ứng baseline; `UNVERIFIED` là chưa có kiểm thử runtime liên dịch vụ.

| Yêu cầu | Backend | Python hiện tại | Evidence / gate |
|---|---|---|---|
| `POST /internal/v1/f5/solve` | SUPPORTED | MISSING | Adapter gửi POST; `app.py` chỉ có `GET /health`, không router F5 |
| Request envelope/correlation | SUPPORTED | MISSING | `F5HttpRequest`, `validateRequest`, `validateResponse`; Python chưa có DTO/handler |
| `planning-optimizer-http.v1` + embedded `f5-offline.1` | SUPPORTED | MISSING | Backend boundary/mapper và schema TV2 có sẵn; chưa có Python HTTP input validation |
| SHA-256 trên RFC 8785 JCS UTF-8 | SUPPORTED | MISSING | Backend dùng `canonicalize`; Python không có canonicalization/hash gate |
| `cheapest` và MILP constraints | SUPPORTED cho input/output checks | MISSING | `milp.py:solve_plan()` ném `NotImplementedError`; không chứng minh thuật toán tối ưu phía Backend |
| Solver statuses và termination reasons | SUPPORTED | MISSING | Backend map `OPTIMAL→succeeded`, `FEASIBLE→feasible`, `INFEASIBLE→infeasible`, `TIMEOUT→timed_out` |
| Whole-shipment assignments, external IDs | SUPPORTED | MISSING | `ROAD→truck`, `MULTIMODAL→barge`, binding UUID chỉ ở Backend; Python chưa có output serializer |
| Costs, fixed-trip costs, CO₂e, risk | SUPPORTED cho đối soát exact | MISSING | Backend đối soát coefficients/totals; Python chưa trả metrics; emissions/simulation/validator cũng là stub |
| Budget/deadline/retry | SUPPORTED phía client | MISSING phía solve service | 45s mặc định, tối đa 60s, HTTP budget+15s chung cho cả retry; Python chưa có admission/deadline implementation |
| Structured error envelope | SUPPORTED, fail-closed | MISSING; framework-default shape INCOMPATIBLE | `{detail:...}`, plain text hoặc health body không có correlation/error DTO; tests mới chỉ là controlled fixtures |
| Private network/mTLS, real interoperability | UNVERIFIED end-to-end | UNVERIFIED | Không chạy cặp service thật/mTLS trong lượt này |

Evidence source:

- `services/optimizer/src/bargelink_optimizer/app.py`: chỉ `app.get('/health')`; không có `include_router`/F5 route trong package.
- `services/optimizer/src/bargelink_optimizer/milp.py`: hàm không nhận input và ném `NotImplementedError("TODO W3: milp")`.
- `services/optimizer/src/bargelink_optimizer/{validator,simulation,emissions}.py`: cũng là stub. Offline F5 implementation không hiện diện trong package này; memory về một worktree TV1 trước đây không chứng minh nó đã được merge.
- `services/optimizer/pyproject.toml`: Python `>=3.11,<3.12`, FastAPI, Uvicorn, OR-Tools, PuLP, NumPy, pandas được khai báo. Dependencies không tạo endpoint, DTO, serializer, deadline hoặc solver implementation.
- `services/optimizer/tests/test_health.py` chỉ kiểm health; `test_units.py` kiểm đơn vị, không kiểm solve.
- Backend: `apps/backend/src/integrations/f5-http.adapter.ts`, `apps/backend/src/plans/planning.worker.ts`, `planning-research-base.ts`, `planning-research-e2e.integration.spec.ts` và `docs/api/f5-http-integration-contract-v1.md`.

Ghi chú lịch sử: §1 của HTTP contract còn câu “chưa có HTTP solve client” từ thời thiết kế. Source hiện tại đã có F5 adapter; ma trận dùng implementation hiện tại để đánh giá Backend. Không sửa semantics baseline hoặc suy rằng Python endpoint đã có từ việc client được merge.

## Kiểm tra execution thực tế

Đã kiểm bằng AST các decorators Python và trực tiếp gọi stub `solve_plan()` với Python 3.11.16, không ghi bytecode: chỉ tìm thấy `/health`; hàm ném đúng `NotImplementedError: TODO W3: milp`. Đây là kiểm tra stub, **không phải MILP execution**.

Interpreter Python 3.11 hiện có không import được FastAPI (`ModuleNotFoundError: No module named 'fastapi'`). Không cài dependency hoặc dựng service chỉ để tạo một response 404: source đã chứng minh thiếu endpoint. Không thực hiện real HTTP solve, không có solver result, không đánh dấu Python runtime PASS. 404/422/500/health trong tests Backend là response fixture mô phỏng, không phải response thu từ Python.

Không cần PostgreSQL cho milestone này; không reservation, DB write hoặc worker activation. Kết quả PostgreSQL của research E2E trước đây không được tính là test đã chạy lại trong lượt này.

## Input và hash vector bàn giao TV1

Dùng đúng `data/research/research-dataset-v1-2026-11-24/runs/base-control-approved-v1-2026-11-24/`, scenario `TV1_BASE_CONTROL_APPROVED_20261124`, approval `APPROVED_RESEARCH_ONLY`. Không dùng `TV1_BASE_REVIEW_20261124`.

`prepareBaseResearchRun` giữ nguyên quy trình pin trust anchor, decision/manifests/source hashes, parameter evidence, Source Authority, F5 Boundary và Preparation. 16 shipments/2 trips chỉ là dữ liệu nghiên cứu; production vẫn bị từ chối.

Hai hash của `f5_input.json` được tính lại ở lượt kiểm tra này:

| Giá trị | SHA-256 |
|---|---|
| Raw artifact bytes (manifest integrity) | `0afcf30a84cb44aabe048ed3e40180d52b29c654d2640e6e280c0433c364a524` |
| JCS canonical payload UTF-8 (`input_sha256` HTTP) | `090ff43bc98f7feb8903035f46f37ed62e48d37d41c53414bb1350c25721c036` |

TV1 phải tính lại hash thứ hai bằng implementation RFC 8785 đúng chuẩn. Không dùng raw file hash hoặc mặc định `json.dumps(sort_keys=True)` làm bằng chứng JCS đầy đủ. Vector này kiểm một input cụ thể; không thay bộ conformance RFC 8785. Backend đã pin vector vào test gửi request hiện có.

## Checklist bàn giao TV1

1. **Đưa solver khả dụng vào package hiện tại.** Cung cấp implementation F5, tên/version solver và lệnh chạy tái lập; xác minh constraints trên approved BASE. Không coi cài OR-Tools/PuLP là đã giải bài toán. Python không truy cập PostgreSQL.
2. **Expose đúng endpoint.** `POST /internal/v1/f5/solve`, JSON request/response theo §§2–4 baseline; giữ `/health` riêng. Chỉ `cheapest`, `f5-offline.1`, synthetic research được phép; từ chối unsupported objective/provenance/schema. Metadata HTTP ở envelope, không nhét vào payload offline.
3. **Validate envelope, hash, provenance.** Kiểm JCS vector trên, bounds/required fields, scenario nhất quán. Echo chính xác versions, `request_id`, `plan_id`, `idempotency_key`, `input_sha256`; trả `solver_version` có ý nghĩa. Backend giữ evidence đầy đủ, Python không tự duyệt nguồn chỉ dựa vào digest.
4. **Serialize kết quả theo baseline.** `OPTIMAL/OPTIMALITY_PROVEN`; `FEASIBLE/TIME_LIMIT` chỉ với incumbent đầy đủ; `INFEASIBLE/NO_FEASIBLE_SOLUTION`; `TIMEOUT/TIME_LIMIT` không có incumbent. Hai status sau bắt buộc arrays rỗng/metrics null. Exception là error envelope, không giả `INFEASIBLE`.
5. **Đảm bảo assignment và numeric semantics.** Mỗi shipment đúng một assignment; ROAD trip null, MULTIMODAL đúng pair/trip external ID. Cost nguyên lô, penalty tính đúng một lần, fixed trip cost tách ở `opened_trip_costs` đúng một row/trip kể cả zero. Money là exact integer string hoặc reduced rational; CO₂e/risk dùng exact strings theo §5.4, ROAD risk null. Tổng đối soát input, không float rounding hoặc chế metrics thiếu.
6. **Admission, timeout và retry an toàn.** Budget 1..60s (Backend mặc định 45), response nằm trong HTTP deadline budget+15s. Chỉ trả `429 OPTIMIZER_BUSY` / `503 OPTIMIZER_UNAVAILABLE` với `retryable=true` khi service bảo đảm chưa accept/start solve. Đây là cam kết semantics của field trong baseline hiện tại, không tự thêm field mới. Body đúng correlation/code và Retry-After hợp lệ; không gắn true cho lỗi sau dispatch. Backend chỉ retry một lần, ID mới, cùng key/hash/seed và deadline; không retry timeout/reset/unknown outcome. Không hứa exactly-once solver.
7. **Chuẩn hóa lỗi.** Custom handler/exception mapping trả envelope §4.3 cho validation/auth/solver errors; FastAPI default 422 `{detail:...}` không tương thích. Giữ diagnostics sanitized; không lộ stacktrace/secrets. Malformed envelope trước khi đọc được correlation cần thống nhất cách phản hồi với TV5, không bịa correlation; client vẫn fail-closed/no retry.
8. **Bàn giao bằng chứng liên dịch vụ.** Chạy service thật loopback với synthetic-only hoặc private network/mTLS được cấu hình; gửi approved input qua adapter thật, lưu request/digest/solver version/terminal response và validation result. Chạy negative cases hash/version/correlation/numeric/status/ID, busy trước admission, timeout sau admission. Chỉ nâng integration gate sau khi có evidence; không bật production worker để thử.

## Bước tiếp theo và giới hạn nghiệm thu

Sau khi TV1 có endpoint/solver, tái dùng `prepareBaseResearchRun` và `F5HttpAdapter`/`NodeF5HttpTransport`; thay mock transport/server trong test-only flow bằng địa chỉ service nghiên cứu được chỉ định rõ. Chạy direct adapter trước, không DB; chỉ kiểm persistence E2E khi có domain fixture có nguồn. Không đổi luật fail-closed chỉ để nhận output Python.

Ngay cả khi HTTP trả output hợp lệ, E2E allocations của BASE vẫn cần source-backed `ChuyenSaLan.season` và domain FK projection (xem `planning-research-e2e-v1.md`). Public POST còn auth/idempotency scope, source-read/reservation consistency và deployment/security gates. Đây là các blocker riêng, không quy cho dataset BASE bị BLOCKED.

## Backend verification trong milestone

- Thêm 4 regression cases vào `f5-http.adapter.spec.ts`: default 404 JSON, default-shaped 422, plain-text 500, health-shaped 200 đều phải bị từ chối với `F5InvalidResponseError`, đúng một transmission, input không đổi. Không mở rộng production implementation/dependencies.
- Pin JCS BASE vector trong existing request-envelope test.
- Kết quả chạy relevant Jest: 7 suites / 88 tests PASS, không skip; HTTP Adapter, Worker, Research BASE, Source Authority, Preparation, F5 Boundary, F5 Mapper. Lint/typecheck/build và `git diff --check` PASS. Không chạy full Backend/PG/research E2E DB ở milestone này vì không sửa persistence; không lấy kết quả lần trước làm bằng chứng lần này.
- READY cho PR hẹp gồm tests và tài liệu bàn giao. NOT READY cho real Python interoperability hoặc public Planning POST.

Lệnh Backend từ `apps/backend`:

```sh
npm run lint
npm run typecheck
npm run build
npm test -- --runTestsByPath \
  src/integrations/f5-http.adapter.spec.ts \
  src/plans/planning.worker.spec.ts \
  src/plans/planning-research-base.spec.ts \
  src/plans/planning-source-authority.spec.ts \
  src/plans/planning-preparation.spec.ts \
  src/plans/f5-input-boundary.spec.ts \
  src/plans/f5-input-mapper.spec.ts
git diff --check
```
